/**
 * GET /api/polygon/ticker-details?symbols=AAPL,MSFT
 *
 * Returns enriched metadata for a list of ticker symbols from Polygon v3.
 * Cached for 7 days per symbol.
 */

import type { NextApiRequest, NextApiResponse } from "next";
import type { EnrichedTicker } from "@sv/types";
import { polygonCache, TTL } from "@/lib/polygon-cache";

const POLYGON_BASE = "https://api.polygon.io";

async function fetchTickerDetails(symbol: string): Promise<Partial<EnrichedTicker>> {
  const cacheKey = `ticker-details:${symbol}`;
  const cached = polygonCache.get<Partial<EnrichedTicker>>(cacheKey);
  if (cached) return cached;

  const url = `${POLYGON_BASE}/v3/reference/tickers/${symbol}?apiKey=${process.env["POLYGON_API_KEY"]}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) return {};

  const json = (await res.json()) as {
    results?: {
      market_cap?: number;
      description?: string;
      sic_code?: string;
    };
  };

  const result: Partial<EnrichedTicker> = {};
  if (json.results?.market_cap !== undefined) result.marketCap = json.results.market_cap;
  if (json.results?.description !== undefined) result.description = json.results.description;
  if (json.results?.sic_code !== undefined) result.sicCode = json.results.sic_code;

  polygonCache.set(cacheKey, result, TTL.TICKER_DETAILS);
  return result;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<Record<string, Partial<EnrichedTicker>> | { error: string }>
) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  const raw = req.query["symbols"];
  if (!raw || typeof raw !== "string") return res.status(400).json({ error: "symbols param required" });

  const symbols = raw.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean).slice(0, 50);

  try {
    const results = await Promise.allSettled(symbols.map((s) => fetchTickerDetails(s)));
    const output: Record<string, Partial<EnrichedTicker>> = {};
    results.forEach((r, i) => {
      if (r.status === "fulfilled") output[symbols[i]!] = r.value;
    });
    return res.status(200).json(output);
  } catch {
    return res.status(500).json({ error: "polygon_error" });
  }
}
