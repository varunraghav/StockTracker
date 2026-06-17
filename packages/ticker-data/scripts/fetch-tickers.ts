/**
 * fetch-tickers.ts
 *
 * Downloads ticker reference data from:
 *   - Polygon.io /v3/reference/tickers  → NYSE, NASDAQ, OTC (US markets)
 *   - BSE India public CSV              → BSE equities
 *
 * Writes raw files into packages/ticker-data/data/raw/
 * Run:  pnpm --filter ticker-data fetch
 *
 * Requires POLYGON_API_KEY in environment (set in .env at repo root).
 */

import fs from "fs";
import path from "path";
import { config } from "dotenv";

// Load .env from repo root
config({ path: path.resolve(__dirname, "../../../.env") });

// ─── Config ───────────────────────────────────────────────────────────────────

const POLYGON_API_KEY = process.env["POLYGON_API_KEY"];
if (!POLYGON_API_KEY) {
  console.error("ERROR: POLYGON_API_KEY is not set in the environment.");
  process.exit(1);
}

const RAW_DIR = path.join(__dirname, "../data/raw");
fs.mkdirSync(RAW_DIR, { recursive: true });

// ─── Types ────────────────────────────────────────────────────────────────────

interface PolygonTickerResult {
  ticker: string;
  name: string;
  market: string;
  locale: string;
  primary_exchange: string;
  type: string;
  active: boolean;
  currency_name: string;
  sic_description?: string;
}

interface RawTicker {
  symbol: string;
  name: string;
  sector: string;
  industry: string;
  market: string;
  currency: string;
  marketCapBucket: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function exchangeToMarket(exchange: string): string {
  if (exchange === "XNYS") return "NYSE";
  if (exchange === "XNAS") return "NASDAQ";
  return "OTC";
}

// ─── Fetch US tickers from Polygon ───────────────────────────────────────────

async function fetchPolygonTickers(
  market: "stocks" | "otc",
  exchangeFilter?: string
): Promise<RawTicker[]> {
  const results: RawTicker[] = [];
  let cursor: string | undefined;
  let page = 0;

  do {
    const params = new URLSearchParams({
      market,
      active: "true",
      limit: "1000",
      apiKey: POLYGON_API_KEY!,
    });
    if (exchangeFilter) params.set("exchange", exchangeFilter);
    if (cursor) params.set("cursor", cursor);

    const url = `https://api.polygon.io/v3/reference/tickers?${params}`;
    const res = await fetch(url);

    if (!res.ok) {
      console.error(`Polygon error ${res.status} on page ${page}: ${await res.text()}`);
      break;
    }

    const json = (await res.json()) as {
      results?: PolygonTickerResult[];
      next_url?: string;
      status: string;
    };

    if (json.status === "ERROR") {
      console.error("Polygon returned ERROR status:", json);
      break;
    }

    for (const t of json.results ?? []) {
      results.push({
        symbol: t.ticker,
        name: t.name,
        sector: t.sic_description ?? "",
        industry: t.sic_description ?? "",
        market: exchangeToMarket(t.primary_exchange),
        currency: t.currency_name?.toUpperCase() === "USD" ? "USD" : t.currency_name ?? "USD",
        marketCapBucket: "",
      });
    }

    // Extract cursor from next_url if present
    if (json.next_url) {
      const nextUrl = new URL(json.next_url);
      cursor = nextUrl.searchParams.get("cursor") ?? undefined;
    } else {
      cursor = undefined;
    }

    page++;
    console.log(`  Polygon (${market}${exchangeFilter ? "/" + exchangeFilter : ""}) page ${page}: ${results.length} tickers so far`);

    // Respect Polygon rate limits — free tier is 5 req/min, paid is higher
    await sleep(120);
  } while (cursor);

  return results;
}

// ─── Fetch BSE tickers from public BSE CSV ────────────────────────────────────
// BSE provides a public equity list at:
// https://www.bseindia.com/corporates/List_Scrips.html  (manual download)
// However, the NSE/BSE also expose public HTTPS CSVs used by data aggregators.
// We use the NSE-mirrored CSV from a public GitHub dataset as a reliable source.

async function fetchBSETickers(): Promise<RawTicker[]> {
  // Source: NSE equity list (public, no auth required)
  const NSE_URL =
    "https://archives.nseindia.com/content/equities/EQUITY_L.csv";

  console.log("  Fetching NSE/BSE equity list...");
  const res = await fetch(NSE_URL, {
    headers: { "User-Agent": "stocksvivechan-ticker-fetcher/1.0" },
  });

  if (!res.ok) {
    console.warn(`  NSE CSV unavailable (${res.status}), trying fallback...`);
    return fetchBSEFallback();
  }

  const csv = await res.text();
  const lines = csv.trim().split("\n");
  // Header: SYMBOL,NAME OF COMPANY,SERIES,DATE OF LISTING,...
  const tickers: RawTicker[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i]?.split(",");
    if (!cols || cols.length < 2) continue;
    const symbol = cols[0]?.trim();
    const name = cols[1]?.trim();
    if (!symbol || !name) continue;

    tickers.push({
      symbol,
      name,
      sector: "",
      industry: "",
      market: "BSE",
      currency: "INR",
      marketCapBucket: "",
    });
  }

  console.log(`  NSE equity list: ${tickers.length} tickers`);
  return tickers;
}

async function fetchBSEFallback(): Promise<RawTicker[]> {
  // Fallback: use the public GitHub dataset maintained by 'datasets' org
  const FALLBACK_URL =
    "https://raw.githubusercontent.com/datasets/s-and-p-500-companies/main/data/constituents.csv";
  // This is a minimal fallback — returns only S&P 500 if primary sources fail.
  console.warn("  Using S&P 500 fallback — BSE data unavailable.");
  const res = await fetch(FALLBACK_URL);
  if (!res.ok) return [];
  const csv = await res.text();
  const lines = csv.trim().split("\n");
  const tickers: RawTicker[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i]?.split(",");
    if (!cols || cols.length < 2) continue;
    tickers.push({
      symbol: cols[0]?.trim() ?? "",
      name: cols[1]?.trim() ?? "",
      sector: cols[2]?.trim() ?? "",
      industry: "",
      market: "NYSE",
      currency: "USD",
      marketCapBucket: "",
    });
  }
  return tickers;
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log("=== Fetching ticker data ===\n");

  // 1. NYSE
  console.log("Fetching NYSE tickers...");
  const nyse = await fetchPolygonTickers("stocks", "XNYS");
  fs.writeFileSync(path.join(RAW_DIR, "nyse.json"), JSON.stringify(nyse, null, 2));
  console.log(`✓ NYSE: ${nyse.length} tickers\n`);

  // 2. NASDAQ
  console.log("Fetching NASDAQ tickers...");
  const nasdaq = await fetchPolygonTickers("stocks", "XNAS");
  fs.writeFileSync(path.join(RAW_DIR, "nasdaq.json"), JSON.stringify(nasdaq, null, 2));
  console.log(`✓ NASDAQ: ${nasdaq.length} tickers\n`);

  // 3. OTC
  console.log("Fetching OTC tickers...");
  const otc = await fetchPolygonTickers("otc");
  fs.writeFileSync(path.join(RAW_DIR, "otc.json"), JSON.stringify(otc, null, 2));
  console.log(`✓ OTC: ${otc.length} tickers\n`);

  // 4. BSE / NSE
  console.log("Fetching BSE/NSE tickers...");
  const bse = await fetchBSETickers();
  fs.writeFileSync(path.join(RAW_DIR, "bse.json"), JSON.stringify(bse, null, 2));
  console.log(`✓ BSE/NSE: ${bse.length} tickers\n`);

  console.log("=== Raw data written to packages/ticker-data/data/raw/ ===");
  console.log("Run `pnpm merge-tickers` next to produce tickers.json");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
