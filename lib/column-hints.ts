/**
 * column-hints.ts
 *
 * Deterministic header → field-type mapping rules.
 * Called first; if no rule matches, /api/column-hint is called for AI assist.
 */

import type { FieldType } from "@sv/types";

const RULES: { patterns: RegExp[]; fieldType: FieldType }[] = [
  {
    patterns: [/^(ticker|symbol|stock|scrip|code|isin)$/i],
    fieldType: "Ticker",
  },
  {
    patterns: [/^(date|trade.?date|buy.?date|sell.?date|transaction.?date)$/i],
    fieldType: "Date",
  },
  {
    patterns: [/^(buy.?price|purchase.?price|cost|entry.?price|avg.?cost)$/i],
    fieldType: "Purchase Price",
  },
  {
    patterns: [/^(current.?price|ltp|last.?price|market.?price|price|cmp)$/i],
    fieldType: "Current Price",
  },
  {
    patterns: [/^(qty|quantity|shares|units|lots|volume)$/i],
    fieldType: "Quantity / Shares",
  },
  {
    patterns: [/^(%.*change|daily.*change|change.*%|return|gain.?loss)$/i],
    fieldType: "% Daily Change",
  },
  {
    patterns: [/^(p[\/.e]|pe.?ratio|price.?to.?earnings)$/i],
    fieldType: "P/E Ratio",
  },
  {
    patterns: [/^(notes?|comments?|remarks?|observations?|thesis)$/i],
    fieldType: "Notes",
  },
];

/**
 * Returns a field type if the header matches a deterministic rule, else null.
 */
export function detectFieldType(header: string): FieldType | null {
  const trimmed = header.trim();
  for (const rule of RULES) {
    if (rule.patterns.some((p) => p.test(trimmed))) {
      return rule.fieldType;
    }
  }
  return null;
}
