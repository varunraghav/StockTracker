/**
 * greed-fear.ts
 *
 * Client-side Greed/Fear score calculation.
 * Score range: 0 (Extreme Fear) → 100 (Extreme Greed), centered at 50 (Neutral).
 *
 * The six signals and their weights are PROVISIONAL (documented in PRD §5.5).
 * Adjust SIGNAL_WEIGHTS as the model is calibrated.
 */

import type { AggBar, GreedFearResult, GreedFearSignal, GreedFearZone } from "@sv/types";

// ─── Configuration (provisional weights) ─────────────────────────────────────

const SIGNAL_WEIGHTS = {
  buyAfterRunUp: 0.2,       // Greed: bought after >10% gain in prior 5 days
  sellAfterDecline: 0.2,    // Fear:  sold after >10% drop in prior 5 days
  increasingPositions: 0.15, // Greed: average position size trending up
  decreasingPositions: 0.15, // Fear:  average position size trending down
  strategyDeviation: 0.15,  // Either: higher deviation = more emotional
  hotSectorConcentration: 0.15, // Greed: overweight in top-performing sectors
} as const;

const RUN_UP_THRESHOLD = 0.1;   // 10% price change threshold
const DECLINE_THRESHOLD = -0.1; // -10% price change threshold
const LOOKBACK_DAYS = 5;

// ─── Types ────────────────────────────────────────────────────────────────────

interface TradeRow {
  ticker: string;
  date: string;        // YYYY-MM-DD
  action: "buy" | "sell" | "hold";
  quantity: number;
  price: number;
}

interface SignalInput {
  trades: TradeRow[];
  aggregates: Record<string, AggBar[]>;  // ticker → daily bars
  groupedDaily: Record<string, number>;  // ticker → close on a given date
  complianceScore?: number;              // 0–100 from strategy check
}

// ─── Signal calculations ──────────────────────────────────────────────────────

/**
 * Returns a value from -1 (full fear) to +1 (full greed) for each signal.
 * The composite score is then mapped to 0–100.
 */

function signalBuyAfterRunUp(input: SignalInput): number {
  const buys = input.trades.filter((t) => t.action === "buy");
  if (buys.length === 0) return 0;

  let greedyBuys = 0;
  for (const trade of buys) {
    const bars = input.aggregates[trade.ticker] ?? [];
    const tradeIdx = bars.findIndex((b) => b.date === trade.date);
    if (tradeIdx < LOOKBACK_DAYS) continue;
    const priceNow = bars[tradeIdx]?.close ?? 0;
    const priceBefore = bars[tradeIdx - LOOKBACK_DAYS]?.close ?? 0;
    if (priceBefore === 0) continue;
    const change = (priceNow - priceBefore) / priceBefore;
    if (change > RUN_UP_THRESHOLD) greedyBuys++;
  }
  return greedyBuys / buys.length; // 0–1, higher = more greedy
}

function signalSellAfterDecline(input: SignalInput): number {
  const sells = input.trades.filter((t) => t.action === "sell");
  if (sells.length === 0) return 0;

  let fearfulSells = 0;
  for (const trade of sells) {
    const bars = input.aggregates[trade.ticker] ?? [];
    const tradeIdx = bars.findIndex((b) => b.date === trade.date);
    if (tradeIdx < LOOKBACK_DAYS) continue;
    const priceNow = bars[tradeIdx]?.close ?? 0;
    const priceBefore = bars[tradeIdx - LOOKBACK_DAYS]?.close ?? 0;
    if (priceBefore === 0) continue;
    const change = (priceNow - priceBefore) / priceBefore;
    if (change < DECLINE_THRESHOLD) fearfulSells++;
  }
  // Returns negative (fear direction)
  return -(fearfulSells / sells.length);
}

function signalPositionSizeTrend(input: SignalInput): number {
  const buys = input.trades
    .filter((t) => t.action === "buy")
    .sort((a, b) => a.date.localeCompare(b.date));
  if (buys.length < 4) return 0;

  const half = Math.floor(buys.length / 2);
  const older = buys.slice(0, half);
  const newer = buys.slice(half);

  const avgOlder = older.reduce((s, t) => s + t.quantity * t.price, 0) / older.length;
  const avgNewer = newer.reduce((s, t) => s + t.quantity * t.price, 0) / newer.length;

  if (avgOlder === 0) return 0;
  const ratio = (avgNewer - avgOlder) / avgOlder;
  // Clamp to [-1, 1]
  return Math.max(-1, Math.min(1, ratio));
}

function signalStrategyDeviation(complianceScore?: number): number {
  if (complianceScore === undefined) return 0;
  // 100% compliance = 0 deviation; 0% compliance = max deviation
  // Direction: deviation on buy side = greed, sell side = fear
  // For MVP, treat all deviation as mildly greedy (overconfidence)
  const deviation = (100 - complianceScore) / 100;
  return deviation * 0.5; // max contribution is 0.5
}

function signalHotSectorConcentration(input: SignalInput): number {
  if (Object.keys(input.groupedDaily).length === 0) return 0;

  // Identify top-performing tickers in groupedDaily
  const entries = Object.entries(input.groupedDaily);
  if (entries.length === 0) return 0;
  const sorted = [...entries].sort((a, b) => b[1] - a[1]);
  const topQuartile = new Set(sorted.slice(0, Math.ceil(sorted.length * 0.25)).map(([s]) => s));

  const buys = input.trades.filter((t) => t.action === "buy");
  if (buys.length === 0) return 0;

  const hotBuys = buys.filter((t) => topQuartile.has(t.ticker)).length;
  return hotBuys / buys.length;
}

// ─── Composite score ──────────────────────────────────────────────────────────

export function calculateGreedFear(input: SignalInput): GreedFearResult {
  const s1 = signalBuyAfterRunUp(input);
  const s2 = signalSellAfterDecline(input);
  const s3 = signalPositionSizeTrend(input);
  const s4 = signalStrategyDeviation(input.complianceScore);
  const s5 = signalHotSectorConcentration(input);

  // s3 is a single trend signal; split its weight between increasing/decreasing
  const signals: GreedFearSignal[] = [
    { name: "Buying after price run-ups", contribution: s1, weight: SIGNAL_WEIGHTS.buyAfterRunUp },
    { name: "Selling after sharp declines", contribution: s2, weight: SIGNAL_WEIGHTS.sellAfterDecline },
    { name: "Position size trend", contribution: s3, weight: s3 >= 0 ? SIGNAL_WEIGHTS.increasingPositions : SIGNAL_WEIGHTS.decreasingPositions },
    { name: "Strategy deviation", contribution: s4, weight: SIGNAL_WEIGHTS.strategyDeviation },
    { name: "Hot sector concentration", contribution: s5, weight: SIGNAL_WEIGHTS.hotSectorConcentration },
  ];

  const raw = signals.reduce((sum, sig) => sum + sig.contribution * sig.weight, 0);
  // raw is in [-1, 1]; map to [0, 100] centered at 50
  const score = Math.round(Math.max(0, Math.min(100, (raw + 1) * 50)));

  return { score, zone: scoreToZone(score), signals };
}

export function scoreToZone(score: number): GreedFearZone {
  if (score <= 20) return "Extreme Fear";
  if (score <= 40) return "Fear";
  if (score <= 60) return "Neutral";
  if (score <= 80) return "Greed";
  return "Extreme Greed";
}

export function zoneColor(zone: GreedFearZone): string {
  const map: Record<GreedFearZone, string> = {
    "Extreme Fear": "#dc2626",
    "Fear": "#f97316",
    "Neutral": "#ca8a04",
    "Greed": "#84cc16",
    "Extreme Greed": "#16a34a",
  };
  return map[zone] ?? "#64748b";
}
