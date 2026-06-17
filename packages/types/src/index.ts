// ─── Ticker Database ─────────────────────────────────────────────────────────

export type Market = "NYSE" | "NASDAQ" | "OTC" | "BSE";
export type Currency = "USD" | "INR";
export type MarketCapBucket = "Large Cap" | "Mid Cap" | "Small Cap" | "Micro Cap" | "";

export interface Ticker {
  symbol: string;
  name: string;
  sector: string;
  industry: string;
  market: Market;
  currency: Currency;
  marketCapBucket: MarketCapBucket;
}

// ─── Column Mapping ───────────────────────────────────────────────────────────

export type FieldType =
  | "Ticker"
  | "Date"
  | "Purchase Price"
  | "Current Price"
  | "Quantity / Shares"
  | "% Daily Change"
  | "P/E Ratio"
  | "Notes"
  | "Custom"
  | "Unmapped";

export interface MappedColumn {
  originalHeader: string;
  fieldType: FieldType;
  customLabel?: string;
  /** true = auto-suggested, not yet confirmed by user */
  isSuggested: boolean;
}

// ─── Polygon Enrichment ───────────────────────────────────────────────────────

export interface EnrichedTicker extends Ticker {
  marketCap?: number;
  description?: string;
  sicCode?: string;
  previousClose?: number;
}

export interface AggBar {
  date: string; // YYYY-MM-DD
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface PolygonEnrichment {
  /** keyed by ticker symbol → array of daily bars */
  aggregates: Record<string, AggBar[]>;
  /** keyed by ticker symbol → closing price on a given date */
  groupedDaily: Record<string, number>;
  fetchedAt: string;
  polygonUnavailable?: boolean;
}

// ─── Analysis ─────────────────────────────────────────────────────────────────

export interface KeyMetric {
  label: string;
  value: string;
  delta?: string;
}

export type ChartType = "bar" | "line" | "pie" | "scatter";

export interface ChartSuggestion {
  type: ChartType;
  title: string;
  xKey: string;
  yKey: string;
  data: Record<string, string | number>[];
}

export interface ComplianceRule {
  ruleId: string;
  description: string;
  violated: boolean;
  violatingRows?: number[];
}

export interface ComplianceReport {
  overallScore: number; // 0–100
  rulesFollowed: ComplianceRule[];
  rulesBroken: ComplianceRule[];
}

export interface AnalysisResult {
  summary: string;
  keyMetrics: KeyMetric[];
  observations: string[];
  risks: string[];
  chartSuggestions: ChartSuggestion[];
  complianceReport?: ComplianceReport;
  greedFearNarrative?: string;
}

// ─── Strategy ─────────────────────────────────────────────────────────────────

export interface Strategy {
  name: string;
  maxPE: number | null;
  minDividendYield: number | null;
  maxSectorAllocation: number | null;
  maxPositionAllocation: number | null;
  holdingPeriodMonths: number | null;
  buyCriteria: string;
  sellCriteria: string;
  createdAt: string;
  updatedAt: string;
}

// ─── localStorage ─────────────────────────────────────────────────────────────

export type InputType = "file" | "text";

export interface AnalysisEntry {
  id: string;
  createdAt: string;
  inputType: InputType;
  fileName?: string;
  result: AnalysisResult;
  greedFearScore?: number;
}

// ─── API Request / Response shapes ───────────────────────────────────────────

export interface AnalyzeRequest {
  inputType: InputType;
  mappedData?: {
    columns: MappedColumn[];
    rows: Record<string, string | number>[];
    enrichedTickers: Record<string, EnrichedTicker>;
    polygonData?: PolygonEnrichment;
  };
  textContent?: string;
  reformatInstruction?: string;
  previousResult?: AnalysisResult;
  strategy?: Strategy;
}

export interface ColumnHintRequest {
  columnHeader: string;
  sampleValues: string[];
}

export interface ColumnHintResponse {
  suggestedFieldType: FieldType;
  confidence: "high" | "medium" | "low";
}

export interface ApiError {
  error:
    | "invalid_payload"
    | "rate_limit_exceeded"
    | "openai_error"
    | "timeout"
    | "polygon_error";
  detail?: string;
  retryAfter?: number;
}

// ─── Greed/Fear ───────────────────────────────────────────────────────────────

export type GreedFearZone =
  | "Extreme Fear"
  | "Fear"
  | "Neutral"
  | "Greed"
  | "Extreme Greed";

export interface GreedFearResult {
  score: number; // 0–100
  zone: GreedFearZone;
  signals: GreedFearSignal[];
}

export interface GreedFearSignal {
  name: string;
  contribution: number; // positive = greed, negative = fear
  weight: number;
}
