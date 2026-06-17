/**
 * ticker-db.ts
 *
 * Loads tickers.json from packages/ticker-data at build time and exposes
 * an in-memory Map for O(1) symbol lookups. This module is client-safe —
 * it is imported only in client components that do the column-mapping UI.
 *
 * The JSON is bundled into the client chunk by Next.js (webpack resolveJsonModule).
 * For 20k tickers this adds ~1.5MB uncompressed / ~300KB gzipped to the bundle,
 * which is acceptable for the /upload route.
 */

import type { Ticker } from "@sv/types";

// This import is resolved at build time via the paths alias in next.config.ts
// Falls back to an empty array if tickers.json hasn't been generated yet.
let rawTickers: Ticker[] = [];
try {
  rawTickers = require("../../packages/ticker-data/data/tickers.json");
} catch {
  console.warn("[ticker-db] tickers.json not found. Run `pnpm fetch-tickers && pnpm merge-tickers`.");
}

const tickerMap = new Map<string, Ticker>(
  rawTickers.map((t) => [t.symbol.toUpperCase(), t])
);

export function lookupTicker(symbol: string): Ticker | undefined {
  return tickerMap.get(symbol.toUpperCase().trim());
}

export function lookupMany(symbols: string[]): Map<string, Ticker | undefined> {
  return new Map(symbols.map((s) => [s, lookupTicker(s)]));
}

export function tickerCount(): number {
  return tickerMap.size;
}
