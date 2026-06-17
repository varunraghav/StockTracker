/**
 * analytics.ts
 *
 * Typed wrapper around window.dataLayer for GA4 event tracking via GTM.
 * All custom events defined in PRD §8.2 are typed here.
 * Import and call pushEvent() at the appropriate user interaction points.
 */

declare global {
  interface Window {
    dataLayer: Record<string, unknown>[];
  }
}

type EventName =
  | "cta_click"
  | "file_upload"
  | "column_mapped"
  | "ticker_matched"
  | "text_submit"
  | "analysis_start"
  | "analysis_complete"
  | "analysis_error"
  | "chart_interaction"
  | "strategy_created"
  | "compliance_check"
  | "greed_fear_viewed"
  | "reformat_request"
  | "dashboard_return"
  | "email_capture";

type EventParams = {
  cta_click: { cta_text: string; cta_location: "hero" | "mid" | "footer" };
  file_upload: { file_type: "xlsx" | "csv"; row_count: number; column_count: number };
  column_mapped: { field_type: string; auto_suggested: boolean };
  ticker_matched: { match_count: number; unmatched_count: number };
  text_submit: { character_count: number };
  analysis_start: { analysis_type: "spreadsheet" | "text" };
  analysis_complete: { analysis_type: "spreadsheet" | "text"; duration_ms: number };
  analysis_error: { error_type: "timeout" | "rate_limit" | "server" };
  chart_interaction: { chart_type: string; chart_title: string };
  strategy_created: { rule_count: number };
  compliance_check: { compliance_score: number; rules_broken: number };
  greed_fear_viewed: { score_value: number; score_label: string };
  reformat_request: { instruction_length: number };
  dashboard_return: { days_since_last_visit: number };
  email_capture: { form_location: string };
};

export function pushEvent<T extends EventName>(
  name: T,
  params: EventParams[T]
): void {
  if (typeof window === "undefined") return;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ event: name, ...params });
}
