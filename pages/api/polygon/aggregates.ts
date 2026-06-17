/**
 * GET /api/polygon/aggregates?symbol=AAPL&from=2026-01-01&to=2026-03-01
 *
 * Returns daily OHLCV bars for a ticker over a date range.
 * Used for greed/fear scoring (did user buy after a run-up?).
 * Cached for 24 hours.
 */

import type { NextApiRequest, NextApiResponse } from "next";
import type { AggBar } from "@sv/types";
import { polygonCache, TTL } from "@/lib/polygon-cache";

const POLYGON_BASE = "https://api.polygon.io";

async function fetchAggregates(symbol: string, from: string, to: string): Promise<AggBar[]> {
  const cacheKey = `aggs:${symbol}:${from}:${to}`;
  const cached = polygonCache.get<AggBar[]>(cacheKey);
  if (cached) return cached;

  const url =
    `${POLYGON_BASE}/v2/aggs/ticker/${symbol}/range/1/day/${from}/${to}` +
    `?adjusted=true&sort=asc&limit=500&apiKey=${process.env["POLYGON_API_KEY"]}`;

  const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) return [];

  const json = (await res.json()) as {
    results?: { t: number; o: number; h: number; l: number; c: number; v: number }[];
  };

  const bars: AggBar[] = (json.results ?? []).map((r) => ({
    date: new Date(r.t).toISOString().split("T")[0]!,
    open: r.o,
    high: r.h,
    low: r.l,
    close: r.c,
    volume: r.v,
  }));

  polygonCache.set(cacheKey, bars, TTL.AGGREGATES);
  return bars;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<AggBar[] | { error: string }>
) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  const { symbol, from, to } = req.query;
  if (
    typeof symbol !== "string" ||
    typeof from !== "string" ||
    typeof to !== "string"
  ) {
    return res.status(400).json({ error: "symbol, from, and to params required" });
  }

  try {
    const bars = await fetchAggregates(symbol.toUpperCase(), from, to);
    return res.status(200).json(bars);
  } catch {
    return res.status(500).json({ error: "polygon_error" });
  }
}
