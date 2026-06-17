/**
 * GET /api/polygon/previous-close?symbols=AAPL,MSFT
 *
 * Returns the previous day's closing price for each symbol.
 * Cached for 1 hour.
 */

import type { NextApiRequest, NextApiResponse } from "next";
import { polygonCache, TTL } from "@/lib/polygon-cache";

const POLYGON_BASE = "https://api.polygon.io";

async function fetchPrevClose(symbol: string): Promise<number | null> {
  const cacheKey = `prev-close:${symbol}`;
  const cached = polygonCache.get<number>(cacheKey);
  if (cached !== null) return cached;

  const url = `${POLYGON_BASE}/v2/aggs/ticker/${symbol}/prev?adjusted=true&apiKey=${process.env["POLYGON_API_KEY"]}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) return null;

  const json = (await res.json()) as { results?: { c: number }[] };
  const close = json.results?.[0]?.c ?? null;
  if (close !== null) polygonCache.set(cacheKey, close, TTL.PREVIOUS_CLOSE);
  return close;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<Record<string, number> | { error: string }>
) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  const raw = req.query["symbols"];
  if (!raw || typeof raw !== "string") return res.status(400).json({ error: "symbols param required" });

  const symbols = raw.split(",").map((s) => s.trim().toUpperCase()).filter(Boolean).slice(0, 50);

  try {
    const results = await Promise.allSettled(symbols.map((s) => fetchPrevClose(s)));
    const output: Record<string, number> = {};
    results.forEach((r, i) => {
      if (r.status === "fulfilled" && r.value !== null) output[symbols[i]!] = r.value;
    });
    return res.status(200).json(output);
  } catch {
    return res.status(500).json({ error: "polygon_error" });
  }
}
