/**
 * POST /api/analyze
 *
 * Main AI analysis endpoint. Sends enriched structured data to GPT-4o
 * and returns a typed AnalysisResult JSON.
 *
 * Rate limited to 10 req/IP/hour by Edge Middleware.
 * Request body limit: 1MB.
 */

import type { NextApiRequest, NextApiResponse } from "next";
import type { AnalyzeRequest, AnalysisResult, ApiError, EnrichedTicker, MappedColumn } from "@sv/types";
import OpenAI from "openai";

const openai = new OpenAI({ apiKey: process.env["OPENAI_API_KEY"] });

// 1 MB body limit
export const config = { api: { bodyParser: { sizeLimit: "1mb" } } };

// ─── System prompt ────────────────────────────────────────────────────────────

function buildSystemPrompt(): string {
  return `You are a financial data analyst assistant for StocksVivechan, a personal stock analysis tool.

IMPORTANT — the following has ALREADY been resolved before this request. Do NOT re-explain or re-derive it:
- Ticker symbols have been matched to company names, sectors, and industries from an authoritative database.
- Current/previous closing prices were fetched from Polygon.io market data.
- Historical price bars for behavioral scoring were fetched from Polygon.io.
Your job is to INTERPRET this data, not to perform lookups.

You must respond with a valid JSON object matching this exact structure:
{
  "summary": "string (2-4 sentences, narrative overview)",
  "keyMetrics": [{ "label": "string", "value": "string", "delta": "string (optional)" }],
  "observations": ["string", ...],  // 3-7 bullet observations
  "risks": ["string", ...],         // 1-5 risk factors
  "chartSuggestions": [{
    "type": "bar" | "line" | "pie" | "scatter",
    "title": "string",
    "xKey": "string",
    "yKey": "string",
    "data": [{ "key": "value" }]
  }],
  "complianceReport": { ... } | null,   // Include only if strategy check data provided
  "greedFearNarrative": "string (2-3 sentences)" | null  // Include only if greed/fear data provided
}

Tone: analytical, concise, non-judgmental. Never give direct buy/sell advice.
Always acknowledge data limitations (e.g., missing prices, limited history).`;
}

// ─── User prompt builder ──────────────────────────────────────────────────────

function buildUserPrompt(body: AnalyzeRequest): string {
  if (body.reformatInstruction && body.previousResult) {
    return `The user wants to reformat the following analysis:
${JSON.stringify(body.previousResult, null, 2)}

Reformatting instruction: "${body.reformatInstruction}"

Apply the instruction and return a new AnalysisResult JSON.`;
  }

  if (body.inputType === "text" && body.textContent) {
    const sanitized = sanitizeString(body.textContent);
    return `Analyze the following stock notes and observations:

${sanitized}

Return a structured AnalysisResult JSON.`;
  }

  if (body.inputType === "file" && body.mappedData) {
    const { columns, rows, enrichedTickers, polygonData } = body.mappedData;

    const colDesc = (columns as MappedColumn[])
      .filter((c) => c.fieldType !== "Unmapped")
      .map((c) => `  - "${c.originalHeader}" → ${c.fieldType}${c.customLabel ? ` (${c.customLabel})` : ""}`)
      .join("\n");

    const tickerSummary = (Object.entries(enrichedTickers) as [string, EnrichedTicker][])
      .slice(0, 20)
      .map(([sym, t]) =>
        `  ${sym}: ${t.name}, ${t.sector}, ${t.market}` +
        (t.previousClose ? `, prev close $${t.previousClose}` : "") +
        (t.marketCap ? `, market cap $${(t.marketCap / 1e9).toFixed(1)}B` : "")
      )
      .join("\n");

    const rowSample = rows
      .slice(0, 50)
      .map((r) => sanitizeRow(r));

    const polygonNote = polygonData?.polygonUnavailable
      ? "NOTE: Live Polygon market data was unavailable. Analysis is based on static ticker data only."
      : polygonData
      ? `Live market data fetched at ${polygonData.fetchedAt}.`
      : "";

    const strategyNote = body.strategy
      ? `\nUser's stated strategy: ${JSON.stringify(body.strategy)}`
      : "";

    return `Column mappings:
${colDesc}

Enriched tickers (from authoritative database + Polygon):
${tickerSummary}

${polygonNote}${strategyNote}

Data rows (first ${rowSample.length} of ${rows.length}):
${JSON.stringify(rowSample, null, 2)}

Analyze this portfolio/trade data and return a structured AnalysisResult JSON.
${body.strategy ? "Include a complianceReport based on the user's strategy rules." : ""}`;
  }

  return "No data provided.";
}

// ─── Security helpers ─────────────────────────────────────────────────────────

function sanitizeString(s: string): string {
  // Strip control characters (except newlines/tabs)
  return s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "");
}

function sanitizeRow(row: Record<string, string | number>): Record<string, string | number> {
  const clean: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(row)) {
    clean[sanitizeString(k)] = typeof v === "string" ? sanitizeString(v) : v;
  }
  return clean;
}

// ─── Handler ──────────────────────────────────────────────────────────────────

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<AnalysisResult | ApiError>
) {
  if (req.method !== "POST") return res.status(405).json({ error: "invalid_payload" });

  const body = req.body as AnalyzeRequest;
  if (!body?.inputType) return res.status(400).json({ error: "invalid_payload" });

  const userPrompt = buildUserPrompt(body);

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);

    const completion = await openai.chat.completions.create(
      {
        model: "gpt-4o",
        messages: [
          { role: "system", content: buildSystemPrompt() },
          { role: "user", content: userPrompt },
        ],
        response_format: { type: "json_object" },
        max_tokens: 2000,
        temperature: 0.3,
      },
      { signal: controller.signal }
    );

    clearTimeout(timeout);

    const raw = completion.choices[0]?.message?.content ?? "{}";
    const result = JSON.parse(raw) as AnalysisResult;
    return res.status(200).json(result);
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return res.status(504).json({ error: "timeout" });
    }
    if (err instanceof OpenAI.APIError) {
      if (err.status === 429) return res.status(429).json({ error: "rate_limit_exceeded" });
      return res.status(500).json({ error: "openai_error", detail: err.message });
    }
    console.error("[analyze] Unexpected error:", err);
    return res.status(500).json({ error: "openai_error" });
  }
}
