# Software Requirements Specification (SRS)

## StocksVivechan

**Version:** 1.0
**Date:** March 16, 2026
**Status:** Draft
**Based on PRD:** v3.0

---

## Table of Contents

1. [Introduction](#1-introduction)
2. [System Overview](#2-system-overview)
3. [Tech Stack and Monorepo Structure](#3-tech-stack-and-monorepo-structure)
4. [Functional Requirements](#4-functional-requirements)
5. [Non-Functional Requirements](#5-non-functional-requirements)
6. [Data Requirements](#6-data-requirements)
7. [External Interfaces](#7-external-interfaces)
8. [API Specification](#8-api-specification)
9. [Frontend Architecture](#9-frontend-architecture)
10. [Analytics and Tag Management](#10-analytics-and-tag-management)
11. [Security Requirements](#11-security-requirements)
12. [Error Handling](#12-error-handling)
13. [Constraints and Assumptions](#13-constraints-and-assumptions)

---

## 1. Introduction

### 1.1 Purpose

This document specifies the software requirements for StocksVivechan — a web application that lets retail investors upload their own stock data, receive AI-powered analysis, and track whether their actual trades align with their stated investing strategy. It is the authoritative reference for implementation decisions during MVP development.

### 1.2 Scope

This SRS covers the MVP (v1.0) only. v2.0 features (AWS migration, user accounts, real-time WebSockets) are noted where they affect current architecture decisions but are not specified in detail.

### 1.3 Definitions

| Term | Definition |
|------|-----------|
| Ticker | A stock symbol (e.g., AAPL, RELIANCE) |
| Column mapping | The user's explicit assignment of a spreadsheet column to a known field type |
| Ticker database | The static JSON file of ~20,000 tickers shipped with the build |
| Enrichment | Augmenting a matched ticker with metadata from the ticker database and/or Polygon.io |
| Greed/Fear score | A composite behavioral indicator (0–100) derived from the user's trade patterns |
| Strategy | A user-defined set of investing rules stored in localStorage |
| Analysis entry | A single analysis result stored in localStorage, identified by a timestamp |
| dataLayer | The GTM data layer object (`window.dataLayer`) used to fire analytics events |

---

## 2. System Overview

### 2.1 Architecture summary

StocksVivechan is a single-deployment Next.js 14 (App Router) application. All API logic lives in Next.js API routes. There is no separate backend server for MVP.

```
Browser (Next.js frontend)
    │
    ├── Client-side: SheetJS file parsing, localStorage R/W, ticker lookup, dataLayer pushes
    │
    └── Server-side (Next.js API routes):
            ├── /api/analyze       → OpenAI GPT-4o
            ├── /api/polygon/*     → Polygon.io (cached)
            └── /api/column-hint   → OpenAI GPT-4o (lightweight, for ambiguous column headers)

Vercel Edge Middleware
    └── Rate limiting on /api/analyze and /api/column-hint
```

### 2.2 Data flow

```
User uploads file
    → SheetJS parses client-side (raw file never leaves browser)
    → Column mapping UI (user-driven + lightweight AI hint for ambiguous headers)
    → Ticker column matched against static JSON ticker database
    → Matched tickers enriched with Polygon.io data (server-side, cached)
    → Structured payload sent to /api/analyze
    → OpenAI GPT-4o returns JSON analysis
    → Result stored in localStorage
    → Dashboard renders from localStorage
```

### 2.3 Persistence model (MVP)

All user data is stored exclusively in `localStorage` under the key namespace `sv_*`. No user data is stored server-side. The server is stateless.

---

## 3. Tech Stack and Monorepo Structure

### 3.1 Tech stack

| Layer | Technology | Version | Notes |
|-------|-----------|---------|-------|
| Frontend framework | Next.js (App Router) | 14.x | TypeScript strict mode |
| Styling | Tailwind CSS | 3.x | |
| Charts | Recharts | 2.x | |
| File parsing | SheetJS (xlsx) | Latest | Client-side only |
| AI API | OpenAI SDK | Latest | GPT-4o for analysis and column hints |
| Market data | Polygon.io REST API | v2/v3 | Server-side only |
| Rate limiting | Vercel Edge Middleware | — | In-memory per deployment |
| Analytics | GTM + GA4 | — | GTM injected via `_document`, no hardcoded scripts |
| CRM | HubSpot | — | Loaded via GTM |
| Package manager | pnpm | 8.x | Workspaces for monorepo |
| Linting | ESLint + Prettier | — | Enforced in CI |
| TypeScript | TypeScript | 5.x | Strict mode on all packages |

### 3.2 Monorepo structure

```
stocksvivechan/                  ← repo root
├── apps/
│   └── web/                     ← Next.js 14 App Router application
│       ├── app/                 ← App Router pages and layouts
│       │   ├── layout.tsx       ← Root layout (GTM script tag here)
│       │   ├── page.tsx         ← Landing page (/)
│       │   ├── upload/
│       │   │   └── page.tsx     ← Upload + column mapping (/upload)
│       │   └── dashboard/
│       │       └── page.tsx     ← Analysis dashboard (/dashboard)
│       ├── components/          ← Shared UI components
│       ├── lib/                 ← Client-side utilities
│       │   ├── ticker-db.ts     ← Ticker lookup logic (loads JSON, exposes Map)
│       │   ├── localStorage.ts  ← Typed localStorage read/write helpers
│       │   ├── analytics.ts     ← dataLayer push helpers
│       │   └── greed-fear.ts    ← Greed/fear score calculation
│       ├── middleware.ts        ← Vercel Edge Middleware (rate limiting)
│       └── pages/api/           ← Next.js API routes
│           ├── analyze.ts
│           ├── column-hint.ts
│           └── polygon/
│               ├── ticker-details.ts
│               ├── previous-close.ts
│               ├── aggregates.ts
│               └── grouped-daily.ts
├── packages/
│   ├── ticker-data/             ← Static ticker JSON files + build scripts
│   │   ├── data/
│   │   │   ├── nyse.json
│   │   │   ├── nasdaq.json
│   │   │   ├── otc.json
│   │   │   └── bse.json
│   │   └── scripts/
│   │       └── merge.ts         ← Merges exchange JSONs into a single tickers.json
│   └── types/                   ← Shared TypeScript types (used by web and any future service)
│       └── index.ts
├── pnpm-workspace.yaml
├── turbo.json                   ← Turborepo pipeline config
└── package.json
```

### 3.3 Turborepo pipeline

```json
{
  "pipeline": {
    "build": { "dependsOn": ["^build"], "outputs": [".next/**"] },
    "lint": {},
    "type-check": {}
  }
}
```

---

## 4. Functional Requirements

### 4.1 File upload and parsing (P0)

| ID | Requirement |
|----|------------|
| FR-01 | The system SHALL accept `.xlsx` and `.csv` files via drag-and-drop or a file picker input. |
| FR-02 | Files SHALL be parsed entirely client-side using SheetJS. The raw file binary SHALL NOT be transmitted to any server. |
| FR-03 | The system SHALL reject files larger than 5 MB with a user-visible error message. |
| FR-04 | The system SHALL reject files with more than 10,000 data rows (excluding the header row) with a user-visible error message. |
| FR-05 | If a file contains multiple sheets, a sheet selector SHALL appear and the user SHALL choose which sheet to parse. |
| FR-06 | After parsing, the system SHALL display a preview table of the first 20 rows. |
| FR-07 | A user SHALL NOT be able to submit both a file and a text input in the same analysis session. The UI SHALL enforce mutual exclusivity. |

### 4.2 Column mapping (P0)

| ID | Requirement |
|----|------------|
| FR-10 | After parsing, each detected column header SHALL be presented with a dropdown for the user to assign a field type. |
| FR-11 | Supported field types SHALL be: `Ticker`, `Date`, `Purchase Price`, `Current Price`, `Quantity / Shares`, `% Daily Change`, `P/E Ratio`, `Notes`, `Custom`. |
| FR-12 | The system SHALL auto-suggest a field type for each column based on deterministic header name matching (e.g., "Symbol" → Ticker, "Qty" → Quantity). |
| FR-13 | For column headers that do not match any deterministic rule, the system SHALL optionally call `/api/column-hint` with the column header and up to 5 sample values to get a lightweight AI suggestion. This call SHALL be debounced and made only once per column per session. |
| FR-14 | Auto-suggestions SHALL be visually distinguished from user-confirmed mappings (e.g., italic or dashed border). |
| FR-15 | The "Send to AI" button SHALL remain disabled until at least one column has a confirmed mapping. |
| FR-16 | A user MAY mark a column as `Custom` with a freeform label. Custom columns SHALL be included in the AI payload. |

### 4.3 Ticker matching and enrichment (P0)

| ID | Requirement |
|----|------------|
| FR-20 | When a column is mapped as `Ticker`, each value in that column SHALL be looked up against the in-memory ticker database (loaded from `packages/ticker-data/tickers.json`). |
| FR-21 | Matched tickers SHALL be enriched with: company name, sector, industry, market, currency, and market cap bucket. |
| FR-22 | Unmatched ticker values SHALL be highlighted in amber in the column mapping UI. A tooltip SHALL explain that the ticker may be delisted, misspelled, or from an unsupported market. |
| FR-23 | Ticker database lookups SHALL complete in under 50ms for a column of 1,000 values. (Enforced via in-memory Map; no async calls.) |
| FR-24 | When the user clicks "Send to AI", the system SHALL call `/api/polygon/ticker-details` for each matched ticker to fetch live metadata (market cap, description, SIC code). These calls SHALL be batched, not sequential. |
| FR-25 | When the user clicks "Send to AI", the system SHALL call `/api/polygon/previous-close` for all matched tickers to fetch the last closing price. |

### 4.4 Text input (P0)

| ID | Requirement |
|----|------------|
| FR-30 | The system SHALL provide a textarea for free-form text input (notes, observations, earnings call summaries). |
| FR-31 | The textarea SHALL enforce a maximum of 20,000 characters with a live character counter. |
| FR-32 | The "Send to AI" button SHALL be disabled if the text input contains fewer than 20 characters. |

### 4.5 AI-powered analysis (P0)

| ID | Requirement |
|----|------------|
| FR-40 | The system SHALL call `/api/analyze` with the structured payload (mapped + enriched data, or text input). |
| FR-41 | The API route SHALL call OpenAI GPT-4o with a structured system prompt. The prompt SHALL explicitly enumerate what data has already been enriched to prevent the model from wasting tokens on lookups. |
| FR-42 | The OpenAI response SHALL be returned as a structured JSON object conforming to the `AnalysisResult` type (see §6.2). |
| FR-43 | The system SHALL display the analysis result in a card-based layout: summary, key metrics, observations, risks, and chart suggestions. |
| FR-44 | Charts SHALL be rendered by Recharts from the `chartSuggestions` array in the AI response. |
| FR-45 | A user SHALL be able to submit a follow-up reformatting request (e.g., "make it shorter", "focus on valuation") from the dashboard. This SHALL call `/api/analyze` again with the original data plus the reformatting instruction. |
| FR-46 | The system SHALL display a loading state while the API call is in progress. |
| FR-47 | All AI-generated content SHALL be labeled with an "AI-generated" badge. |

### 4.6 Strategy tracker (P1)

| ID | Requirement |
|----|------------|
| FR-50 | The system SHALL provide a strategy definition form with the following fields: strategy name (text), maximum P/E ratio (number), minimum dividend yield % (number), maximum sector allocation % (number), maximum single-position allocation % (number), intended holding period in months (number), buy criteria (textarea), sell criteria (textarea). |
| FR-51 | A saved strategy SHALL be persisted to localStorage under the key `sv_strategy`. |
| FR-52 | Only one strategy MAY be active at a time for MVP. |
| FR-53 | When a user runs an analysis from a spreadsheet that includes a `Date` and `Ticker` column AND a strategy is saved, the system SHALL automatically run a compliance check. |
| FR-54 | Deterministic compliance checks (no AI): (a) did any single position exceed max allocation? (b) is the average P/E in the dataset above the stated max? (c) are any holding periods shorter than the stated minimum? |
| FR-55 | AI-assisted compliance checks: (a) do actual buy/sell patterns match the buy/sell criteria text? (b) are there signs of emotional deviation? These SHALL be sent as part of the main `/api/analyze` payload, not as a separate API call. |
| FR-56 | The compliance report SHALL display a scorecard: rules followed (green), rules broken (red), and an overall compliance percentage. |
| FR-57 | Each broken rule SHALL be linked to the specific row(s) in the original dataset that triggered the violation. |

### 4.7 Greed/Fear behavioral score (P1)

| ID | Requirement |
|----|------------|
| FR-60 | The system SHALL calculate a Greed/Fear score as a number from 0 to 100. The score SHALL be calculated client-side in `lib/greed-fear.ts`. |
| FR-61 | The score SHALL be composite, derived from the six signals defined in PRD §5.5, with weights as defined in the current implementation (documented inline in `greed-fear.ts` as provisional). |
| FR-62 | Signals that require historical price context (buying after run-ups, selling after declines, hot sector concentration) SHALL use data returned from Polygon `/api/polygon/aggregates` and `/api/polygon/grouped-daily`. These calls are made server-side before the AI call and their results are passed back to the client as part of the enriched payload. |
| FR-63 | The score SHALL be displayed as a gauge visualization (speedometer style) with five labeled zones: 0–20 Extreme Fear, 20–40 Fear, 40–60 Neutral, 60–80 Greed, 80–100 Extreme Greed. |
| FR-64 | Below the gauge, the system SHALL display 2–3 sentences of AI-generated narrative explaining the score. This narrative SHALL be part of the `AnalysisResult` JSON returned by `/api/analyze`. |
| FR-65 | The score SHALL be labeled "Experimental" in the UI. |
| FR-66 | If the user has multiple analysis entries in localStorage, the system SHALL display a trend line of the score over time. |

### 4.8 Dashboard with persistence (P0)

| ID | Requirement |
|----|------------|
| FR-70 | On load, the `/dashboard` route SHALL read from localStorage before making any API calls. If a current analysis exists, it SHALL render immediately. |
| FR-71 | Analysis results SHALL be stored in localStorage as an array of `AnalysisEntry` objects (see §6.3), capped at 10 entries. When the cap is reached, the oldest entry SHALL be deleted automatically. |
| FR-72 | A "History" UI element (sidebar or dropdown) SHALL allow the user to switch between stored analysis entries. |
| FR-73 | A "Clear all data" button SHALL wipe all `sv_*` localStorage keys after a confirmation dialog. |
| FR-74 | A "New analysis" button SHALL navigate to `/upload` without clearing history. |
| FR-75 | If a user navigates to `/dashboard` with no data in localStorage, they SHALL be redirected to `/upload`. |
| FR-76 | Key metrics SHALL be displayed as stat cards in a responsive CSS grid. |
| FR-77 | The dashboard SHALL load and render from localStorage in under 200ms (measured from `DOMContentLoaded` to first meaningful paint of the analysis content). |

### 4.9 Landing page (P1)

| ID | Requirement |
|----|------------|
| FR-80 | The landing page SHALL include: headline, value proposition, three-step flow (Upload → Analyze → Act), feature highlights, and a primary CTA to `/upload`. |
| FR-81 | The footer SHALL include an email capture form that submits to HubSpot. |
| FR-82 | Every page that handles user data SHALL display a privacy notice: "Your files are parsed in your browser and never uploaded to our servers. Only structured data is sent to our AI for analysis." |
| FR-83 | Every page SHALL display the disclaimer: "StocksVivechan is not financial advice. All analysis is AI-generated and should be independently verified." |

---

## 5. Non-Functional Requirements

### 5.1 Performance

| ID | Requirement |
|----|------------|
| NFR-01 | Dashboard render from localStorage SHALL complete in under 200ms. |
| NFR-02 | Ticker database lookup for 1,000 tickers SHALL complete in under 50ms (in-memory Map, synchronous). |
| NFR-03 | File parsing for a 5MB xlsx file SHALL complete in under 3 seconds on a mid-range device. |
| NFR-04 | Polygon API responses SHALL be cached: Ticker Details for 7 days, Previous Close for 1 hour, Aggregates for 24 hours, Grouped Daily for 24 hours. Caching SHALL use Vercel's `revalidate` or an in-memory cache on the API route. |
| NFR-05 | Total JavaScript bundle for the `/upload` route SHALL not exceed 400KB gzipped. |

### 5.2 Reliability

| ID | Requirement |
|----|------------|
| NFR-10 | If the Polygon API is unavailable or returns an error, analysis SHALL proceed with only the static ticker database data. The user SHALL be notified via a non-blocking warning: "Live market data unavailable — analysis based on static ticker data only." |
| NFR-11 | If the OpenAI API returns an error, the system SHALL display a specific error message based on the error type (rate limit, timeout, server error) and SHALL NOT retry automatically. |
| NFR-12 | If localStorage is full or unavailable, the system SHALL degrade gracefully: analysis results SHALL still be displayed in-session but not persisted. The user SHALL be notified. |

### 5.3 Scalability (MVP constraints)

| ID | Requirement |
|----|------------|
| NFR-20 | The system is designed for personal/hobbyist scale on Vercel's free tier. No horizontal scaling is required for MVP. |
| NFR-21 | The API routes SHALL be stateless to remain compatible with serverless deployment and the planned v2 AWS Lambda migration. |

### 5.4 Accessibility

| ID | Requirement |
|----|------------|
| NFR-30 | All interactive elements SHALL have accessible labels (aria-label or visible label). |
| NFR-31 | Color SHALL NOT be the sole means of conveying status (e.g., unmatched tickers use amber color AND a tooltip). |
| NFR-32 | The application SHALL be keyboard-navigable for core flows (upload, column mapping, submit). |

### 5.5 Browser support

| ID | Requirement |
|----|------------|
| NFR-40 | The application SHALL support the last 2 versions of Chrome, Firefox, Safari, and Edge. |
| NFR-41 | The application SHALL NOT support IE11. |

---

## 6. Data Requirements

### 6.1 Ticker database schema

File: `packages/ticker-data/data/tickers.json`

The file is a flat JSON array. At startup, `lib/ticker-db.ts` loads this array and constructs a `Map<string, Ticker>` keyed by uppercase symbol for O(1) lookup.

```typescript
// packages/types/index.ts

interface Ticker {
  symbol: string;          // e.g. "AAPL" — always uppercase
  name: string;            // e.g. "Apple Inc."
  sector: string;          // e.g. "Technology"
  industry: string;        // e.g. "Consumer Electronics"
  market: "NYSE" | "NASDAQ" | "OTC" | "BSE";
  currency: "USD" | "INR";
  marketCapBucket: "Large Cap" | "Mid Cap" | "Small Cap" | "Micro Cap" | "";
}
```

### 6.2 AnalysisResult type

The structured JSON object that `/api/analyze` returns to the client.

```typescript
interface AnalysisResult {
  summary: string;                     // 2–4 sentence narrative summary
  keyMetrics: KeyMetric[];             // Array of labeled metric values
  observations: string[];              // Bullet-point observations (3–7 items)
  risks: string[];                     // Identified risk factors (1–5 items)
  chartSuggestions: ChartSuggestion[]; // Data for Recharts rendering
  complianceReport?: ComplianceReport; // Present only if strategy check ran
  greedFearNarrative?: string;         // 2–3 sentence AI explanation of score
}

interface KeyMetric {
  label: string;    // e.g. "Average P/E"
  value: string;    // e.g. "18.4"
  delta?: string;   // e.g. "+2.1 vs S&P 500 average" (optional)
}

interface ChartSuggestion {
  type: "bar" | "line" | "pie" | "scatter";
  title: string;
  xKey: string;
  yKey: string;
  data: Record<string, string | number>[];
}

interface ComplianceReport {
  overallScore: number;               // 0–100
  rulesFollowed: ComplianceRule[];
  rulesBroken: ComplianceRule[];
}

interface ComplianceRule {
  ruleId: string;
  description: string;
  violated: boolean;
  violatingRows?: number[];           // 0-indexed row numbers from original data
}
```

### 6.3 localStorage schema

All keys are prefixed with `sv_` to avoid collisions.

| Key | Type | Description |
|-----|------|-------------|
| `sv_analyses` | `AnalysisEntry[]` | Array of up to 10 analysis entries, newest first |
| `sv_strategy` | `Strategy` | The user's currently saved strategy (one at a time) |

```typescript
interface AnalysisEntry {
  id: string;                  // UUID v4
  createdAt: string;           // ISO 8601 timestamp
  inputType: "file" | "text";
  fileName?: string;           // Original filename for file inputs
  result: AnalysisResult;
  greedFearScore?: number;     // 0–100, calculated client-side
}

interface Strategy {
  name: string;
  maxPE: number | null;
  minDividendYield: number | null;   // percentage
  maxSectorAllocation: number | null; // percentage
  maxPositionAllocation: number | null; // percentage
  holdingPeriodMonths: number | null;
  buyCriteria: string;
  sellCriteria: string;
  createdAt: string;
  updatedAt: string;
}
```

---

## 7. External Interfaces

### 7.1 OpenAI API

| Attribute | Value |
|-----------|-------|
| Model | `gpt-4o` |
| Called from | Server-side (`/api/analyze`, `/api/column-hint`) |
| Auth | `OPENAI_API_KEY` environment variable (never exposed to client) |
| Response format | `response_format: { type: "json_object" }` — all calls use structured JSON output |
| Max tokens | 2,000 for `/api/analyze`; 100 for `/api/column-hint` |
| Temperature | 0.3 for analysis (lower = more deterministic); 0.0 for column hints |
| Timeout | 30 seconds; fail fast and return error to client |

**System prompt contract for `/api/analyze`:**

The system prompt SHALL begin with a preamble that enumerates the data that has already been resolved, for example:

> "The following data has already been enriched before reaching you. Do NOT re-explain or re-derive this information — it is provided as ground truth: ticker symbols have been matched to company names, sectors, and industries from an authoritative database; current prices were fetched from Polygon.io at [timestamp]; historical prices for greed/fear scoring were fetched from Polygon.io. Your job is to interpret this data, not to look things up."

### 7.2 Polygon.io API

| Endpoint | Route | Cache TTL | Purpose |
|----------|-------|-----------|---------|
| `GET /v3/reference/tickers/{ticker}` | `/api/polygon/ticker-details` | 7 days | Live metadata: market cap, description, SIC code |
| `GET /v2/aggs/ticker/{ticker}/prev` | `/api/polygon/previous-close` | 1 hour | Last closing price |
| `GET /v2/aggs/ticker/{ticker}/range/1/day/{from}/{to}` | `/api/polygon/aggregates` | 24 hours | Historical daily OHLCV for greed/fear scoring |
| `GET /v2/aggs/grouped/locale/us/market/stocks/{date}` | `/api/polygon/grouped-daily` | 24 hours | All US tickers' close for sector analysis |

- Auth: `POLYGON_API_KEY` environment variable (never exposed to client).
- All Polygon calls are server-side only.
- Caching strategy: In-memory `Map` on the API route for MVP (resets on cold start). Cache keys include the ticker symbol and date. This is acceptable for MVP on Vercel; a Redis layer (Upstash) is the v2 upgrade path.
- On Polygon error or timeout (5s), the API route SHALL return a partial response with a `polygonUnavailable: true` flag. The analysis SHALL proceed with static data only.

### 7.3 HubSpot

| Attribute | Value |
|-----------|-------|
| Integration method | HubSpot tracking script loaded via GTM tag |
| Form submission | HubSpot Forms API (`/api/email-capture` proxy route, or direct HubSpot embed) |
| Data sent | Email address only from the landing page footer form |
| Auth | HubSpot portal ID and form GUID (injected as GTM variables, not hardcoded) |

### 7.4 GTM / GA4

| Attribute | Value |
|-----------|-------|
| GTM injection point | `apps/web/app/layout.tsx` — `<Script>` tag with `strategy="afterInteractive"` |
| dataLayer push | `lib/analytics.ts` exposes a typed `pushEvent(name, params)` helper |
| No hardcoded analytics scripts | All GA4, HubSpot, and future tags are loaded exclusively via GTM |

---

## 8. API Specification

### 8.1 Rate limiting

Vercel Edge Middleware (`apps/web/middleware.ts`) applies rate limiting to the following routes:

| Route | Limit | Window |
|-------|-------|--------|
| `/api/analyze` | 10 requests | per IP per hour |
| `/api/column-hint` | 30 requests | per IP per hour |

Implementation: use the `@vercel/kv` or an in-memory sliding window counter in the Edge Middleware. Since Edge Middleware is stateless across instances, the MVP implementation uses a simple in-memory counter per edge instance (acceptable for personal-scale traffic). The v2 upgrade path is Upstash Redis for distributed rate limiting.

On rate limit exceeded: return HTTP 429 with body `{ "error": "rate_limit_exceeded", "retryAfter": 3600 }`.

### 8.2 POST /api/analyze

**Request:**

```typescript
interface AnalyzeRequest {
  inputType: "file" | "text";
  // For file input:
  mappedData?: {
    columns: MappedColumn[];
    rows: Record<string, string | number>[];   // keyed by column header
    enrichedTickers: Record<string, EnrichedTicker>; // keyed by symbol
    polygonData?: PolygonEnrichment;
  };
  // For text input:
  textContent?: string;
  // For reformat requests:
  reformatInstruction?: string;
  previousResult?: AnalysisResult;
  // Strategy context (if saved):
  strategy?: Strategy;
}

interface MappedColumn {
  originalHeader: string;
  fieldType: FieldType;
  customLabel?: string;
}

interface EnrichedTicker extends Ticker {
  // From Polygon ticker-details:
  marketCap?: number;
  description?: string;
  sicCode?: string;
  // From Polygon previous-close:
  previousClose?: number;
}

interface PolygonEnrichment {
  aggregates: Record<string, AggBar[]>;  // keyed by ticker symbol
  groupedDaily: Record<string, number>;  // keyed by ticker symbol → close price on date
  fetchedAt: string;                     // ISO timestamp
  polygonUnavailable?: boolean;
}
```

**Response:** `AnalysisResult` (see §6.2) with HTTP 200.

**Errors:**

| HTTP Status | Error body | Condition |
|-------------|------------|-----------|
| 400 | `{ "error": "invalid_payload" }` | Malformed request body |
| 429 | `{ "error": "rate_limit_exceeded", "retryAfter": 3600 }` | Rate limit hit |
| 500 | `{ "error": "openai_error", "detail": "..." }` | OpenAI call failed |
| 504 | `{ "error": "timeout" }` | OpenAI call exceeded 30s |

### 8.3 POST /api/column-hint

**Request:**

```typescript
interface ColumnHintRequest {
  columnHeader: string;
  sampleValues: string[];   // up to 5 values
}
```

**Response:**

```typescript
interface ColumnHintResponse {
  suggestedFieldType: FieldType;
  confidence: "high" | "medium" | "low";
}
```

**Notes:**
- This call uses GPT-4o with `max_tokens: 100` and `temperature: 0.0`.
- The prompt is a simple classification prompt; no financial data is sent.
- Called only for headers that did not match any deterministic rule.

### 8.4 GET /api/polygon/ticker-details?symbols=AAPL,MSFT

**Response:** `Record<string, EnrichedTicker>` keyed by symbol. Symbols that failed Polygon lookup are omitted (static data only for those).

### 8.5 GET /api/polygon/previous-close?symbols=AAPL,MSFT

**Response:** `Record<string, number>` — symbol → closing price.

### 8.6 GET /api/polygon/aggregates?symbol=AAPL&from=2026-01-01&to=2026-03-01

**Response:** `AggBar[]`

```typescript
interface AggBar {
  date: string;   // YYYY-MM-DD
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}
```

### 8.7 GET /api/polygon/grouped-daily?date=2026-03-01

**Response:** `Record<string, number>` — symbol → close price for that date.

---

## 9. Frontend Architecture

### 9.1 Route map

| Route | Component | Description |
|-------|-----------|-------------|
| `/` | `app/page.tsx` | Landing page |
| `/upload` | `app/upload/page.tsx` | File upload + text input + column mapping |
| `/dashboard` | `app/dashboard/page.tsx` | Analysis dashboard (redirects to `/upload` if no localStorage data) |

### 9.2 State management

No external state library for MVP. State flows are:

- **Upload page:** local `useState` for file parse state, column mappings, and ticker match results.
- **Dashboard page:** reads from localStorage on mount; local `useState` for the selected history entry and reformat input.
- **Strategy form:** reads/writes directly to localStorage via `lib/localStorage.ts`.

### 9.3 Ticker database loading

`lib/ticker-db.ts` exports a singleton `tickerDb` object:

```typescript
// Loaded once at module import time (client-side bundle)
// tickers.json is imported statically — bundled with the app
import tickersRaw from "../../packages/ticker-data/data/tickers.json";

const tickerMap = new Map<string, Ticker>(
  tickersRaw.map((t: Ticker) => [t.symbol.toUpperCase(), t])
);

export function lookupTicker(symbol: string): Ticker | undefined {
  return tickerMap.get(symbol.toUpperCase().trim());
}

export function lookupMany(symbols: string[]): Map<string, Ticker | undefined> {
  return new Map(symbols.map(s => [s, lookupTicker(s)]));
}
```

### 9.4 Greed/Fear score calculation

`lib/greed-fear.ts` calculates the score client-side from the enriched payload. The six signals are implemented as pure functions. The composite score is computed as a weighted sum, normalized to 0–100. All weights are documented as provisional in the source file.

### 9.5 analytics.ts interface

```typescript
type EventName =
  | "cta_click" | "file_upload" | "column_mapped" | "ticker_matched"
  | "text_submit" | "analysis_start" | "analysis_complete" | "analysis_error"
  | "chart_interaction" | "strategy_created" | "compliance_check"
  | "greed_fear_viewed" | "reformat_request" | "dashboard_return" | "email_capture";

export function pushEvent(name: EventName, params: Record<string, string | number | boolean>): void {
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ event: name, ...params });
}
```

All analytics events defined in PRD §8.2 SHALL be wired to `pushEvent` calls at the appropriate user interactions.

---

## 10. Analytics and Tag Management

### 10.1 GTM setup

- A single GTM container tag is injected in `app/layout.tsx` using Next.js `<Script strategy="afterInteractive">`.
- The `<noscript>` iframe fallback is injected in the layout body.
- No third-party scripts (GA4, HubSpot) are imported directly. They are configured exclusively as GTM tags.

### 10.2 dataLayer contract

All custom events SHALL use the `pushEvent` helper from `lib/analytics.ts`. The full event schema (event names and required parameters) is defined in PRD §8.2 and reproduced in a comment block at the top of `lib/analytics.ts`.

### 10.3 GTM variable naming conventions

| Variable type | Naming convention | Example |
|--------------|-------------------|---------|
| dataLayer variable | Camel case, prefixed with `dlv_` | `dlv_analysisType` |
| GA4 event tag | Match event name exactly | `analysis_complete` |
| Trigger | `{page_or_feature}_{action}` | `upload_file_upload` |

---

## 11. Security Requirements

| ID | Requirement |
|----|------------|
| SEC-01 | `OPENAI_API_KEY` and `POLYGON_API_KEY` SHALL be stored as Vercel environment variables and NEVER included in client-side bundles. They are accessed only in API routes. |
| SEC-02 | All API routes SHALL validate the shape of incoming request bodies. Payloads that exceed size limits (body > 1MB for `/api/analyze`) SHALL be rejected with HTTP 413. |
| SEC-03 | The application SHALL set the following HTTP headers via `next.config.ts`: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`. |
| SEC-04 | Rate limiting (§8.1) mitigates API key abuse via prompt injection or traffic amplification. |
| SEC-05 | User-uploaded file content is never transmitted to the server; only the mapped, structured data extracted from the file is sent. |
| SEC-06 | All Polygon and OpenAI calls use HTTPS. No HTTP fallback. |
| SEC-07 | The `/api/analyze` route SHALL sanitize all string values in `mappedData.rows` to strip any control characters before including them in the OpenAI prompt. |

---

## 12. Error Handling

### 12.1 Error categories and user-facing messages

| Category | User-facing message | Recovery action |
|----------|--------------------|----|
| File too large | "This file exceeds the 5MB limit. Please reduce its size and try again." | Re-upload |
| Too many rows | "This file has more than 10,000 rows. Please trim it to 10,000 rows or fewer." | Re-upload |
| Unsupported file type | "Only .xlsx and .csv files are supported." | Re-upload |
| No columns mapped | "Map at least one column before sending to AI." | Continue mapping |
| Polygon unavailable | "Live market data is unavailable. Analysis will use static ticker data only." | Non-blocking warning; analysis continues |
| OpenAI rate limit | "Our AI service is temporarily busy. Please wait a minute and try again." | Manual retry |
| OpenAI timeout | "The AI analysis took too long. Please try again with a smaller dataset." | Manual retry |
| OpenAI server error | "An error occurred during AI analysis. Please try again." | Manual retry |
| localStorage full | "Unable to save this analysis — your browser storage is full. Clear old analyses to continue saving." | Show "Clear all data" button |
| Rate limit (user) | "You have reached the analysis limit for this hour (10 per hour). Please try again later." | Show countdown timer |

### 12.2 Error boundaries

- A React error boundary wraps the entire `/dashboard` page to prevent a corrupt localStorage entry from crashing the app.
- If parsing a stored `AnalysisEntry` from localStorage fails, that entry SHALL be silently discarded and removed from localStorage.

---

## 13. Constraints and Assumptions

### 13.1 Constraints

| ID | Constraint |
|----|-----------|
| CON-01 | No database. All user data is in localStorage for MVP. |
| CON-02 | No authentication. The application is open to anyone with the URL. |
| CON-03 | Hosting on Vercel free tier — serverless function execution limit of 10s on hobby plan. The OpenAI timeout (§7.1) is set to 30s, which may require a Vercel Pro plan or use of streaming responses. This SHALL be tested early. |
| CON-04 | Polygon.io rate limits depend on the subscribed plan tier. All Polygon calls are cached to minimize requests. |
| CON-05 | The ticker database is a static snapshot; delisted or newly listed tickers may not be present. This is accepted and communicated to the user via the amber-highlight UX. |
| CON-06 | AI analysis quality depends on the quality and completeness of the user's column mapping. The system cannot compensate for unmapped or poorly labeled data. |

### 13.2 Assumptions

| ID | Assumption |
|----|-----------|
| ASM-01 | The tickers.json file will be manually refreshed quarterly. The initial dataset will be sourced from public SEC/exchange and BSE data. |
| ASM-02 | The OpenAI budget of $5–20/month is sufficient for personal-scale usage given the 10 req/IP/hour rate limit. |
| ASM-03 | Users are on modern browsers with localStorage available and not disabled. |
| ASM-04 | Cross-device sync, multi-user collaboration, and PDF export are explicitly out of scope for v1.0. |
| ASM-05 | The Greed/Fear score weights and thresholds are provisional and will be adjusted iteratively without a formal change process for MVP. |

---

## Appendix A — Environment Variables

| Variable | Used by | Description |
|----------|---------|-------------|
| `OPENAI_API_KEY` | `/api/analyze`, `/api/column-hint` | OpenAI secret key |
| `POLYGON_API_KEY` | `/api/polygon/*` | Polygon.io API key |
| `NEXT_PUBLIC_GTM_ID` | `app/layout.tsx` | GTM container ID (e.g., `GTM-XXXXXXX`) — safe to expose to client |
| `RATE_LIMIT_WINDOW_MS` | `middleware.ts` | Rate limit window in ms (default: 3600000) |
| `RATE_LIMIT_MAX_REQUESTS` | `middleware.ts` | Max requests per window (default: 10) |

---

## Appendix B — Out of Scope for v1.0

The following items from the PRD v2.0+ section are explicitly not covered by this SRS:

- User accounts and server-side persistence
- AWS backend migration (Lambda, DynamoDB/RDS, Cognito, S3, ElastiCache)
- PDF/DOCX export
- Side-by-side comparison mode
- Shareable read-only links
- Community strategy templates
- Backtesting engine
- Greed/Fear calibration against market-wide sentiment (VIX, put/call ratios)
- Polygon WebSocket real-time price updates
- Hotjar, Meta Pixel, LinkedIn Insight tags
