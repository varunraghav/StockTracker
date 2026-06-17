/**
 * GET /api/polygon/grouped-daily?date=2026-03-01
 *
 * Returns all US stocks' closing prices for a given date.
 * Used to identify "hot sectors" for greed/fear scoring.
 * Cached for 24 hours.
 */

import type { NextApiRequest, NextApiResponse } from "next";
import { polygonCache, TTL } from "@/lib/polygon-cache";

const POLYGON_BASE = "https://api.polygon.io";

async function fetchGroupedDaily(date: string): Promise<Record<string, number>> {
  const cacheKey = `grouped-daily:${date}`;
  const cached = polygonCache.get<Record<string, number>>(cacheKey);
  if (cached) return cached;

  const url =
    `${POLYGON_BASE}/v2/aggs/grouped/locale/us/market/stocks/${date}` +
    `?adjusted=true&apiKey=${process.env["POLYGON_API_KEY"]}`;

  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) return {};

  const json = (await res.json()) as {
    results?: { T: string; c: number }[];
  };

  const output: Record<string, number> = {};
  for (const r of json.results ?? []) {
    if (r.T && r.c) output[r.T] = r.c;
  }

  polygonCache.set(cacheKey, output, TTL.GROUPED_DAILY);
  return output;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<Record<string, number> | { error: string }>
) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  const { date } = req.query;
  if (typeof date !== "string") return res.status(400).json({ error: "date param required (YYYY-MM-DD)" });

  try {
    const data = await fetchGroupedDaily(date);
    return res.status(200).json(data);
  } catch {
    return res.status(500).json({ error: "polygon_error" });
  }
}
