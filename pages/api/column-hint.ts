/**
 * POST /api/column-hint
 *
 * Lightweight AI classification of an ambiguous spreadsheet column header.
 * Only called when deterministic rules in lib/column-hints.ts return null.
 *
 * Rate limited to 30 req/IP/hour by Edge Middleware.
 */

import type { NextApiRequest, NextApiResponse } from "next";
import type { ColumnHintRequest, ColumnHintResponse, FieldType, ApiError } from "@sv/types";
import OpenAI from "openai";

const openai = new OpenAI({ apiKey: process.env["OPENAI_API_KEY"] });

const VALID_FIELD_TYPES: FieldType[] = [
  "Ticker",
  "Date",
  "Purchase Price",
  "Current Price",
  "Quantity / Shares",
  "% Daily Change",
  "P/E Ratio",
  "Notes",
  "Custom",
  "Unmapped",
];

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ColumnHintResponse | ApiError>
) {
  if (req.method !== "POST") return res.status(405).json({ error: "invalid_payload" });

  const body = req.body as ColumnHintRequest;
  if (!body?.columnHeader || typeof body.columnHeader !== "string") {
    return res.status(400).json({ error: "invalid_payload" });
  }

  const header = body.columnHeader.slice(0, 100);
  const samples = ((body.sampleValues ?? []) as unknown[]).slice(0, 5).map((s) => String(s).slice(0, 50));

  const prompt = `You are classifying a spreadsheet column for a stock analysis tool.

Column header: "${header}"
Sample values: ${samples.length > 0 ? samples.map((s) => `"${s}"`).join(", ") : "(none)"}

Classify this column as exactly one of these field types:
${VALID_FIELD_TYPES.join(", ")}

Respond with JSON only: { "fieldType": "<type>", "confidence": "high" | "medium" | "low" }`;

  try {
    const completion = await openai.chat.completions.create({
      model: "gpt-4o",
      messages: [{ role: "user", content: prompt }],
      response_format: { type: "json_object" },
      max_tokens: 100,
      temperature: 0,
    });

    const raw = completion.choices[0]?.message?.content ?? "{}";
    const parsed = JSON.parse(raw) as { fieldType?: string; confidence?: string };

    const fieldType = (VALID_FIELD_TYPES as string[]).includes(parsed.fieldType ?? "")
      ? (parsed.fieldType as FieldType)
      : "Unmapped";

    const confidence =
      parsed.confidence === "high" || parsed.confidence === "medium" || parsed.confidence === "low"
        ? parsed.confidence
        : "low";

    return res.status(200).json({ suggestedFieldType: fieldType, confidence });
  } catch (err) {
    console.error("[column-hint] OpenAI error:", err);
    return res.status(500).json({ error: "openai_error" });
  }
}
