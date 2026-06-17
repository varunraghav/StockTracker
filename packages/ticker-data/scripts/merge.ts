/**
 * merge.ts
 *
 * Reads the four raw JSON files from data/raw/ and merges them into a single
 * data/tickers.json array used by the web app.
 *
 * Deduplication: if the same symbol appears in multiple markets, the NYSE/NASDAQ
 * entry takes precedence over OTC, and OTC takes precedence over BSE.
 *
 * Run:  pnpm --filter ticker-data merge
 */

import fs from "fs";
import path from "path";

interface RawTicker {
  symbol: string;
  name: string;
  sector: string;
  industry: string;
  market: string;
  currency: string;
  marketCapBucket: string;
}

const RAW_DIR = path.join(__dirname, "../data/raw");
const OUT_PATH = path.join(__dirname, "../data/tickers.json");

// Priority order for deduplication (lower index = higher priority)
const MARKET_PRIORITY: Record<string, number> = {
  NYSE: 0,
  NASDAQ: 1,
  OTC: 2,
  BSE: 3,
};

function loadRaw(filename: string): RawTicker[] {
  const filePath = path.join(RAW_DIR, filename);
  if (!fs.existsSync(filePath)) {
    console.warn(`  Warning: ${filename} not found, skipping.`);
    return [];
  }
  return JSON.parse(fs.readFileSync(filePath, "utf-8")) as RawTicker[];
}

function cleanSymbol(s: string): string {
  return s.trim().toUpperCase();
}

function main() {
  console.log("=== Merging ticker data ===\n");

  const nyse = loadRaw("nyse.json");
  const nasdaq = loadRaw("nasdaq.json");
  const otc = loadRaw("otc.json");
  const bse = loadRaw("bse.json");

  console.log(`  NYSE:   ${nyse.length}`);
  console.log(`  NASDAQ: ${nasdaq.length}`);
  console.log(`  OTC:    ${otc.length}`);
  console.log(`  BSE:    ${bse.length}`);

  // Merge with priority-based deduplication
  const merged = new Map<string, RawTicker>();

  for (const ticker of [...nyse, ...nasdaq, ...otc, ...bse]) {
    const sym = cleanSymbol(ticker.symbol);
    if (!sym) continue;

    const existing = merged.get(sym);
    if (!existing) {
      merged.set(sym, { ...ticker, symbol: sym });
    } else {
      const existingPriority = MARKET_PRIORITY[existing.market] ?? 99;
      const newPriority = MARKET_PRIORITY[ticker.market] ?? 99;
      if (newPriority < existingPriority) {
        merged.set(sym, { ...ticker, symbol: sym });
      }
    }
  }

  // Sort alphabetically for deterministic output and git diff readability
  const output = Array.from(merged.values()).sort((a, b) =>
    a.symbol.localeCompare(b.symbol)
  );

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(output, null, 2));

  console.log(`\n✓ Merged ${output.length} unique tickers → data/tickers.json`);
}

main();
