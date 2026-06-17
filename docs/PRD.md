# Product Requirements Document (PRD)

## StocksVivechan — Stock Analysis That Bends to You

*Vivechan (विवेचन) — Sanskrit for analysis, critical examination*

**Version:** 3.0
**Author:** [Your Name]
**Date:** March 16, 2026
**Status:** Draft — awaiting sign-off
**Domain:** stocksvivechan.com

---

## 1. Overview

### 1.1 Problem statement

Retail investors and hobbyist analysts are forced to consume stock analysis in whatever format the platform dictates — a YouTube video's layout, a newsletter's structure, a brokerage's preset dashboard. Meanwhile, every "AI stock tool" wants to run AI on everything, burning tokens on things a lookup table could handle in milliseconds.

There is no tool that lets a person bring their own data (spreadsheets, notes, strategies) and reshape it into a format that makes sense to *them* — using AI only where AI actually adds value, and using good old-fashioned data engineering everywhere else.

### 1.2 Proposed solution

StocksVivechan is a web application with three core capabilities:

1. **Smart data ingestion** — upload Excel/CSV files and map columns to known financial fields using pre-loaded ticker databases (NYSE, OTC, SENSEX). AI is used for interpretation and analysis, not for recognizing that "AAPL" is Apple.
2. **AI-powered analysis** — once the data is structured, AI generates summaries, observations, and risk assessments tailored to the user's preferences.
3. **Strategy accountability** — users upload their investing strategy (rules, criteria, allocation targets) and the system measures whether their actual trades align with their stated strategy, including a behavioral score that flags emotional trading patterns (buying in greed, selling in fear).

### 1.3 Project goals

This is a personal/learning project with two parallel objectives:

1. **Build a real, functional product** that solves a genuine pain point for stock analysis enthusiasts.
2. **Create a live website** to practice digital marketing tooling — GA4, Google Tag Manager, HubSpot, and related analytics/CRM platforms — with real user interactions rather than dummy data.

This is explicitly **not** a commercial product. There are no monetization plans, no investor decks, no scale targets.

---

## 2. Target users

### 2.1 Primary persona — "The spreadsheet analyst"

A retail investor who tracks stocks in Excel or Google Sheets. They have columns of data — tickers, prices, P/E ratios, personal notes — but no good way to turn that into a readable summary or visual dashboard without manual effort. They know their data better than any AI does and want control over how it is interpreted.

### 2.2 Secondary persona — "The notes taker"

Someone who jots down stock analysis in plain text — bullet points from earnings calls, observations from articles, comparisons between companies. They want AI to structure and enrich those notes into something more useful.

### 2.3 Tertiary persona — "The strategy drifter"

An investor who *has* a strategy (value investing, momentum, dividend growth, etc.) but suspects they abandon it when emotions run high. They want a system that holds them accountable by comparing what they said they would do against what they actually did.

---

## 3. Core design decisions

These are not suggestions — they are constraints that shape every feature.

### 3.1 AI is the exception, not the default

AI (OpenAI GPT-4o) is used **only** for tasks that require interpretation, pattern recognition, or natural language generation. Everything else is deterministic:

| Task | Approach | Why |
|------|----------|-----|
| Recognizing a ticker symbol | Pre-loaded database lookup (NYSE, OTC, SENSEX — ~10,000+ tickers) | Faster, free, 100% accurate |
| Mapping user columns to fields | User-driven column mapping UI with smart suggestions based on header names and sample values | User knows their data; AI guessing is fragile |
| Calculating P/E, market cap, % change | Deterministic formulas | Math doesn't need a language model |
| Fetching live/recent price data | Polygon.io API | Real market data, no AI hallucination risk |
| Charting data | Recharts from structured data | Direct rendering, no AI interpretation needed |
| Summarizing what the data means | AI (GPT-4o) | This is where AI shines — finding narrative in numbers |
| Identifying behavioral patterns | AI (GPT-4o) with structured prompts | Pattern recognition across trades and strategy rules |
| Generating greed/fear assessment | AI (GPT-4o) with defined heuristics | Requires contextual judgment |

### 3.2 Dashboard persists

Analysis results are saved to localStorage. Users can close the browser, come back a week later, and see their last analysis. A "clear all data" button is always available. Cross-device sync is out of scope — that requires a database and authentication, which is a v2 conversation.

### 3.4 Polygon.io as the market data backbone

We have a Polygon.io API key. Polygon provides real-time and historical market data (prices, aggregates, ticker details, financials) via REST and WebSocket APIs. It is used wherever live or recent market data is needed — the static ticker database handles identity (what is AAPL?), Polygon handles state (what is AAPL trading at?).

**MVP usage of Polygon:**

| Endpoint | Purpose | When it fires |
|----------|---------|---------------|
| Ticker Details v3 | Enrich ticker metadata beyond the static DB (market cap, description, SIC code) | On ticker match during column mapping |
| Previous Close | Get last closing price for tickers in the user's upload | On "Send to AI" click, before the OpenAI call |
| Aggregates (Bars) | Historical daily prices for a ticker over a date range | For greed/fear score calculation (was the user buying after run-ups?) |
| Grouped Daily | All tickers' daily close for a given date | For sector-level "hot sector" detection in greed/fear scoring |

Polygon calls are made server-side (Next.js API routes) to keep the API key secure. Responses are cached aggressively — Previous Close is cached for 1 hour, Aggregates for 24 hours, Ticker Details for 7 days.

This means when a user uploads a spreadsheet with tickers and dates, the system can automatically pull the price context around each trade without the user having to provide it. The AI then receives *enriched* data: user's trades + actual market prices + sector performance — which makes the analysis and greed/fear scoring dramatically more accurate.

Files are parsed client-side. The raw file never touches the server. Only extracted, structured data is sent to the API for analysis. Nothing is stored server-side. A clear privacy notice explains this on every page that handles data.

---

## 4. Pre-loaded data — ticker database

The application ships with a static JSON (or SQLite-via-WASM) database of ticker metadata, updated periodically (not real-time). This is the backbone of the "AI is the exception" principle.

### 4.1 Coverage

| Market | Approximate tickers | Source |
|--------|-------------------|--------|
| NYSE | ~2,800 | Public SEC/exchange data |
| NASDAQ | ~3,700 | Public SEC/exchange data |
| OTC Markets | ~10,000 | Public OTC data |
| BSE SENSEX (India) | ~5,000 | Public BSE data |

### 4.2 Fields per ticker

| Field | Example | Update frequency |
|-------|---------|-----------------|
| Symbol | AAPL | Static |
| Company name | Apple Inc. | Static |
| Sector | Technology | Static |
| Industry | Consumer Electronics | Static |
| Market | NYSE | Static |
| Currency | USD | Static |
| Market cap bucket | Large Cap / Mid Cap / Small Cap | Quarterly refresh |

### 4.3 How it is used

When a user uploads a spreadsheet and maps a column as "Ticker," the system instantly matches each value against the database. Matched tickers get auto-enriched with company name, sector, and market. Unmatched values are flagged for user review (could be a typo, a delisted stock, or a ticker from an unsupported market).

This means the AI never has to answer "what company is AAPL" — it already knows before the API call is made.

---

## 5. Features — MVP (v1.0)

### 5.1 Upload and parse (P0)

- Drag-and-drop or file picker for .xlsx and .csv files.
- Client-side parsing using SheetJS. The raw file never leaves the browser.
- Maximum file size: 5 MB. Maximum rows: 10,000.
- Preview of parsed data in a clean table (first 20 rows).
- **Column mapping UI**: after parsing, the user sees each column header and maps it to a known field type from a dropdown. Available field types include: Ticker, Date, Purchase price, Current price, Quantity/shares, % daily change, P/E ratio, Notes, and Custom (freeform label). The system suggests mappings based on header names (e.g., a column named "Symbol" auto-suggests "Ticker").
- Once a ticker column is mapped, matched tickers are instantly enriched with metadata from the pre-loaded database. Unmatched tickers are highlighted in amber for user review.
- Multi-sheet support: if the file has multiple sheets, a sheet selector appears.
- A "Send to AI" button is enabled only after at least one column is mapped.

### 5.2 Paste notes and text input (P0)

- Large text area for pasting or typing free-form notes.
- Character limit: 20,000 characters with a visible counter.
- Placeholder text showing example input.
- Minimum 20 characters to enable submission.
- The user cannot submit both a file and text at the same time — one input per analysis.

### 5.3 AI-powered analysis (P0)

- Backend sends structured (mapped + enriched) data to OpenAI GPT-4o.
- AI returns a JSON response containing: summary, key metrics, observations, risks, and chart suggestions.
- The prompt explicitly tells the AI what data has already been enriched (so it doesn't waste tokens restating that AAPL is Apple).
- Response is displayed in a clean card layout on the dashboard.
- User can request re-formatting: "make it shorter," "focus on valuation," "compare these two tickers."

### 5.4 Strategy tracker (P1)

This is the most novel feature and the one most likely to grow in scope, so it is deliberately kept tight for MVP.

**Strategy upload:**

- A dedicated section where users define their investing strategy as a set of rules. For MVP, this is a structured form — not free text. Fields include:
  - Strategy name (e.g., "My value investing rules")
  - Maximum P/E ratio they are willing to pay
  - Minimum dividend yield required
  - Maximum allocation to any single sector (%)
  - Maximum allocation to any single position (%)
  - Holding period intention (e.g., "6+ months")
  - Buy criteria (text — e.g., "Only buy when RSI is below 30")
  - Sell criteria (text — e.g., "Sell if thesis breaks or 25% gain reached")
- Strategy is saved to localStorage and persists.

**Strategy compliance check:**

- When a user uploads a spreadsheet of their actual trades, the system compares it against their stored strategy.
- Deterministic checks (no AI needed): Did any position exceed the max allocation? Is the average P/E above their stated max? Are they holding for shorter than their stated holding period?
- AI-assisted checks: Does the text in their buy/sell criteria align with the patterns in their actual trades? Are there signs of emotional trading?

**Compliance report:**

- A scorecard showing: rules followed, rules broken, overall compliance percentage.
- Each broken rule is flagged with the specific trade(s) that violated it.

### 5.5 Greed/Fear behavioral score (P1)

A behavioral indicator that analyzes a user's trading patterns for signs of emotional decision-making. This is displayed alongside the strategy compliance report.

**How it works (MVP — simplified model):**

The greed/fear score is a composite indicator from 0 (extreme fear) to 100 (extreme greed), centered at 50 (neutral). For MVP, the score is calculated from the user's own trade data using these heuristics:

| Signal | Direction | Weight | Logic |
|--------|-----------|--------|-------|
| Buying after large price run-ups | Greed | 20% | Purchased stocks that gained >10% in prior 5 days |
| Selling after sharp declines | Fear | 20% | Sold stocks that dropped >10% in prior 5 days |
| Increasing position sizes over time | Greed | 15% | Average position size in recent trades vs. older trades |
| Shrinking position sizes over time | Fear | 15% | Inverse of above |
| Deviating from stated strategy | Either | 15% | Higher deviation = more emotional, direction based on buy vs. sell |
| Concentration in "hot" sectors | Greed | 15% | Overweight in sectors with highest recent returns |

The exact weights and thresholds are **filler values** and will be refined through iteration. The scoring model will evolve — this is a starting point, not a formula carved in stone. The important thing for MVP is that the infrastructure exists to calculate and display the score.

**Display:**

- A prominent gauge or meter visualization (think speedometer).
- Labels at key ranges: 0–20 (Extreme fear), 20–40 (Fear), 40–60 (Neutral), 60–80 (Greed), 80–100 (Extreme greed).
- Below the gauge: 2–3 sentences of AI-generated narrative explaining why the score is what it is, referencing specific trades.
- Historical trend: if the user has run multiple analyses, show how their score has changed over time (stored in localStorage).

### 5.6 Dashboard with persistence (P0)

- All analysis results (summary, metrics, charts, strategy compliance, greed/fear score) are stored in localStorage.
- On load, the dashboard checks localStorage first. If data exists, it renders immediately — no loading spinner, no API call.
- A "History" sidebar or dropdown lets users switch between past analyses (stored as timestamped entries, max 10 entries, oldest auto-deleted).
- A "Clear all data" button wipes localStorage with a confirmation dialog.
- A "New analysis" button navigates to /upload without clearing history.
- Key metrics displayed as stat cards (responsive grid).
- Charts rendered with Recharts from the structured AI response.
- If the user navigates to /dashboard with no data (fresh visit, cleared storage), they are redirected to /upload.

### 5.7 Landing page (P1)

- Clear value proposition above the fold.
- Three-step explanation: Upload → Analyze → Act.
- Feature highlights: smart column mapping, strategy tracking, greed/fear score.
- Primary CTA to /upload.
- Email capture form in the footer (for HubSpot practice).
- Disclaimer in the footer: "StocksVivechan is not financial advice. All analysis is AI-generated and should be independently verified."
- This page is the primary surface for GA4/GTM experimentation.

---

## 6. Features — Future (v2.0+)

Out of scope for MVP. Documented for direction only. The v2 milestone is triggered when the prototype has real users who love it and the product needs to scale beyond what Vercel + localStorage can handle.

### 6.1 AWS backend migration

Once the prototype is validated, the backend moves to AWS. This is not optional — it is the planned evolution. The migration enables user accounts, persistent storage, and the infrastructure to support a growing user base.

**Planned AWS architecture:**

| Component | AWS Service | Purpose |
|-----------|-------------|---------|
| Compute | Lambda + API Gateway | Serverless API routes (replaces Next.js API routes on Vercel) |
| Database | DynamoDB or RDS (Postgres) | User accounts, saved analyses, strategy history |
| Authentication | Cognito | User sign-up/login, OAuth (Google, GitHub) |
| File storage | S3 | Uploaded spreadsheets (optional — if users want to re-analyze later) |
| Caching | ElastiCache (Redis) | Polygon API response caching, session data |
| CDN | CloudFront | Static assets, Next.js frontend |
| Monitoring | CloudWatch | API latency, error rates, Lambda cold starts |

The frontend (Next.js) may remain on Vercel or move to CloudFront + S3 depending on cost and complexity at that point. The key decision is that the API layer moves to AWS.

### 6.2 Additional v2 features

- User accounts with server-side persistence (replaces localStorage).
- Template library for analysis formats ("Warren Buffett style," "DCF focused," etc.).
- Export to PDF/DOCX.
- Side-by-side comparison mode for two spreadsheets.
- Shareable read-only links to analyses.
- Community strategy templates that users can import.
- Backtesting: "if I had followed my strategy perfectly, what would my returns be?"
- Greed/fear score calibrated against market-wide sentiment data (VIX, put/call ratios).
- Polygon WebSocket integration for real-time price updates on the dashboard.

---

## 7. Design principles

1. **User's data, user's format.** The whole point is that the user controls the output. Never force a single analysis template.
2. **AI where it matters, code where it doesn't.** A ticker lookup is not an AI problem. A behavioral pattern is.
3. **Show, don't tell.** Prefer charts and visual summaries over walls of text.
4. **Transparent AI.** Always show what data the AI received and what it produced. No black boxes.
5. **Fast and lightweight.** No unnecessary page loads, no bloated dependencies. The app should feel snappy.
6. **Privacy by architecture.** Files are parsed client-side. Only structured data is sent to the API. Nothing is stored server-side.
7. **Accountability over judgment.** The strategy tracker and greed/fear score are mirrors, not lectures. The tool shows the user what they did — it does not tell them what to do.

---

## 8. Digital marketing and analytics strategy

This is not a secondary concern — learning GA4, GTM, and HubSpot is a co-equal goal of this project. The product is deliberately designed to generate meaningful analytics data at every step.

### 8.1 Google Tag Manager (GTM)

GTM is the **sole injection point** for all third-party scripts. No analytics or tracking scripts are hardcoded in the Next.js source. Everything flows through the GTM container.

**Why this matters for learning:** GTM is the industry standard for tag management. By routing everything through it, you practice the same workflow used by marketing teams at real companies — adding tags, setting triggers, defining variables, and debugging with GTM Preview mode.

**GTM container handles:**
- GA4 configuration tag
- GA4 event tags (all custom events)
- HubSpot tracking code
- Any future third-party scripts (Meta Pixel, LinkedIn Insight, Hotjar, etc.) — all added via GTM, never hardcoded

### 8.2 Google Analytics 4 (GA4)

GA4 tracks the full user journey across the site. The event schema is designed to support funnel analysis, cohort reporting, and user engagement metrics.

**Page-level tracking (automatic via GTM):**
- `page_view` on every page load with `page_title` and `page_location`

**Custom events (fired via GTM triggers or dataLayer pushes):**

| Event name | Trigger | Parameters | Learning objective |
|------------|---------|------------|-------------------|
| `cta_click` | User clicks any CTA on landing page | `cta_text`, `cta_location` (hero/mid/footer) | Practice event parameters and content grouping |
| `file_upload` | User successfully parses a file | `file_type` (xlsx/csv), `row_count`, `column_count` | Practice custom dimensions |
| `column_mapped` | User maps a column to a field type | `field_type`, `auto_suggested` (bool) | Granular interaction tracking |
| `ticker_matched` | Ticker matched against database | `match_count`, `unmatched_count` | Measure data quality |
| `text_submit` | User submits text for analysis | `character_count` | Content engagement |
| `analysis_start` | API call initiated | `analysis_type` (spreadsheet/text) | Funnel step tracking |
| `analysis_complete` | AI analysis returned successfully | `analysis_type`, `duration_ms` | Performance monitoring via analytics |
| `analysis_error` | AI analysis fails | `error_type` (timeout/rate_limit/server) | Error tracking without a dedicated tool |
| `chart_interaction` | User hovers or clicks on a chart | `chart_type`, `chart_title` | Engagement depth |
| `strategy_created` | User saves a strategy | `rule_count` | Feature adoption |
| `compliance_check` | User runs a strategy compliance check | `compliance_score`, `rules_broken` | Feature engagement depth |
| `greed_fear_viewed` | User views their greed/fear score | `score_value`, `score_label` | Feature adoption |
| `reformat_request` | User requests a different analysis format | `instruction_length` | AI re-engagement |
| `dashboard_return` | User returns to a persisted dashboard | `days_since_last_visit` | Retention signal |
| `email_capture` | User submits email in footer form | `form_location` | Lead generation practice |

**GA4 learning goals:**
- Set up a custom funnel: Landing → Upload → Column mapping → Analysis → Dashboard
- Create audiences based on behavior (e.g., "users who completed analysis," "users who checked strategy compliance")
- Practice custom dimensions and metrics
- Build a Looker Studio dashboard connected to GA4
- Experiment with GA4 Explorations (path analysis, funnel exploration, cohort analysis)

### 8.3 HubSpot

HubSpot tracking code is loaded via GTM. It serves two learning purposes:

1. **Form tracking:** The landing page email capture form is a HubSpot form (or a native form with HubSpot API submission). This lets you practice HubSpot's form builder, contact management, and list segmentation.
2. **Behavioral tracking:** HubSpot's tracking script captures page views and can be used to build behavioral workflows (e.g., "if a contact visits the dashboard 3+ times, add them to the 'power user' list").

**HubSpot learning goals:**
- Create a HubSpot form and embed it on the landing page
- Set up a contact property for "analysis_count" and update it via HubSpot API when a user completes an analysis (requires email capture first)
- Build a simple workflow: new contact → welcome email → follow-up after 3 days
- Practice list segmentation: contacts who uploaded files vs. contacts who only used text input

### 8.4 Future marketing tools (v2+)

Once the GA4/GTM/HubSpot foundation is solid, the site becomes a sandbox for experimenting with additional tools, all added via GTM:
- Hotjar or Microsoft Clarity for heatmaps and session recordings
- Meta Pixel for practice with ad tracking infrastructure
- Google Search Console for SEO monitoring
- A/B testing via Google Optimize (or Vercel's built-in edge config)

| Metric | What it tells you |
|--------|-------------------|
| GA4 is firing events correctly on all pages | GTM/GA4 setup is working |
| Full user journey trackable in GA4: landing → upload → column mapping → analysis → dashboard | Event tracking and funnel setup are correct |
| HubSpot captures a form submission from the landing page | CRM integration is functional |
| At least 3 friends can use the app end-to-end without guidance | UX is reasonably intuitive |
| AI analysis returns useful output for 5+ different spreadsheet layouts | Parser + column mapping + prompt engineering are robust |
| Strategy compliance report correctly flags a known rule violation | Strategy tracker logic works |
| Greed/fear score moves in the expected direction for a test portfolio of panic-sold positions | Behavioral scoring heuristics are directionally correct |
| Dashboard loads from localStorage in under 200ms | Persistence is working and performant |

---

## 9. Success metrics

| Metric | What it tells you |
|--------|-------------------|
| GA4 is firing events correctly on all pages | GTM/GA4 setup is working |
| Full user journey trackable in GA4: landing → upload → column mapping → analysis → dashboard | Event tracking and funnel setup are correct |
| Custom funnel built in GA4 Explorations with real drop-off data | GA4 analysis skills are developing |
| HubSpot captures a form submission and triggers a workflow | CRM integration is functional end-to-end |
| At least 3 friends can use the app end-to-end without guidance | UX is reasonably intuitive |
| AI analysis returns useful output for 5+ different spreadsheet layouts | Parser + column mapping + prompt engineering are robust |
| Polygon API enriches ticker data without exceeding rate limits | Market data integration is stable |
| Strategy compliance report correctly flags a known rule violation | Strategy tracker logic works |
| Greed/fear score moves in the expected direction for a test portfolio of panic-sold positions | Behavioral scoring heuristics are directionally correct |
| Dashboard loads from localStorage in under 200ms | Persistence is working and performant |
| Looker Studio dashboard connected to GA4 shows real traffic data | Full analytics stack is operational |

---

## 10. Risks and mitigations

| Risk | Impact | Mitigation |
|------|--------|------------|
| OpenAI API costs spike from unexpected traffic | Medium | Rate limiting (10 requests/IP/hour), usage caps, monitoring via Vercel dashboard |
| Users upload sensitive financial data | High | Client-side parsing, no server storage, clear privacy notice on every data-handling page |
| AI produces incorrect financial analysis | High | Prominent disclaimer on every page. AI output is labeled "AI-generated" explicitly |
| Messy spreadsheets break the parser | Medium | Column mapping UI gives user control. Graceful error handling with specific messages |
| Ticker database goes stale | Low | Quarterly manual refresh. Unmatched tickers flagged for user, not silently dropped |
| Strategy tracker scope creeps | Medium | MVP form is deliberately rigid (structured fields, not free text). Expansion is v2 |
| Greed/fear score is inaccurate | Medium | Labeled as "experimental" in the UI. Weights are documented as filler/provisional |
| Site gets no traffic (no GA4 data to learn from) | Low | Share with investing communities, friends. Doesn't need scale to learn from |
| Polygon API rate limits or downtime | Medium | Aggressive caching (1hr–7day TTLs). Graceful degradation: analysis works without live data, just less enriched |

---

## 11. Technical constraints

- **Framework:** Next.js 14 (App Router) with TypeScript.
- **Hosting:** Vercel (free tier) for MVP. AWS for v2.
- **AI API:** OpenAI GPT-4o. Budget ~$5–20/month for personal usage.
- **Market data API:** Polygon.io (API key available). Used for live prices, historical aggregates, and ticker enrichment. Calls are server-side and cached.
- **No database for MVP.** All persistence via localStorage. Max 10 analysis entries stored.
- **No authentication for MVP.** The app is open to anyone with the URL.
- **Rate limiting:** 10 requests per IP per hour on AI endpoints. Polygon calls are rate-limited per Polygon's plan tier.
- **Ticker database:** Static JSON shipped with the build for instant matching. Polygon supplements with live data on demand.

---

## 12. Naming and branding

- **Product name:** StocksVivechan
- **Domain:** stocksvivechan.com
- **Tagline candidates** (to be finalized):
  - "Stock analysis that bends to you"
  - "Your data. Your format. Your edge."
  - "Stop consuming analysis. Start creating it."
- **Tone:** Confident but not bro-y. Smart but not intimidating. The vibe is "a friend who's really good at Excel and also knows some AI."