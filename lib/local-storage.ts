/**
 * local-storage.ts
 *
 * Typed helpers for reading and writing StocksVivechan data to localStorage.
 * All keys are prefixed with `sv_`. Degrades gracefully if localStorage is
 * unavailable (SSR, private browsing with storage blocked, full storage).
 */

import type { AnalysisEntry, Strategy } from "@sv/types";

const KEYS = {
  analyses: "sv_analyses",
  strategy: "sv_strategy",
} as const;

const MAX_ANALYSES = 10;

// ─── Safe wrappers ────────────────────────────────────────────────────────────

function safeGet<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function safeSet(key: string, value: unknown): boolean {
  if (typeof window === "undefined") return false;
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

// ─── Analysis entries ─────────────────────────────────────────────────────────

export function getAnalyses(): AnalysisEntry[] {
  return safeGet<AnalysisEntry[]>(KEYS.analyses) ?? [];
}

export function saveAnalysis(entry: AnalysisEntry): { ok: boolean; storageFull: boolean } {
  const entries = getAnalyses();
  // Prepend new entry, cap at MAX_ANALYSES
  const updated = [entry, ...entries].slice(0, MAX_ANALYSES);
  const ok = safeSet(KEYS.analyses, updated);
  return { ok, storageFull: !ok };
}

export function getLatestAnalysis(): AnalysisEntry | null {
  const entries = getAnalyses();
  return entries[0] ?? null;
}

export function clearAllData(): void {
  if (typeof window === "undefined") return;
  Object.values(KEYS).forEach((k) => localStorage.removeItem(k));
}

// ─── Strategy ─────────────────────────────────────────────────────────────────

export function getStrategy(): Strategy | null {
  return safeGet<Strategy>(KEYS.strategy);
}

export function saveStrategy(strategy: Strategy): boolean {
  return safeSet(KEYS.strategy, strategy);
}

export function clearStrategy(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(KEYS.strategy);
}

// ─── Storage health ───────────────────────────────────────────────────────────

export function isStorageAvailable(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const test = "__sv_test__";
    localStorage.setItem(test, "1");
    localStorage.removeItem(test);
    return true;
  } catch {
    return false;
  }
}
