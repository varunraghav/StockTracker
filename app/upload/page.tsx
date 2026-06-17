"use client";

import { useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import * as XLSX from "xlsx";
import { v4 as uuidv4 } from "uuid";
import type {
  MappedColumn,
  FieldType,
  EnrichedTicker,
  AnalyzeRequest,
  AnalysisResult,
  AnalysisEntry,
} from "@sv/types";
import { lookupTicker } from "@/lib/ticker-db";
import { detectFieldType } from "@/lib/column-hints";
import { saveAnalysis } from "@/lib/local-storage";
import { pushEvent } from "@/lib/analytics";

const FIELD_TYPES: FieldType[] = [
  "Unmapped",
  "Ticker",
  "Date",
  "Purchase Price",
  "Current Price",
  "Quantity / Shares",
  "% Daily Change",
  "P/E Ratio",
  "Notes",
  "Custom",
];

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB
const MAX_ROWS = 10_000;
const MAX_TEXT_CHARS = 20_000;
const MIN_TEXT_CHARS = 20;

type InputMode = "file" | "text";

interface ParsedFile {
  sheets: string[];
  activeSheet: string;
  headers: string[];
  rows: Record<string, string | number>[];
}

export default function UploadPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [inputMode, setInputMode] = useState<InputMode>("file");
  const [dragging, setDragging] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParsedFile | null>(null);
  const [mappings, setMappings] = useState<MappedColumn[]>([]);
  const [hintLoading, setHintLoading] = useState<Record<string, boolean>>({});
  const [textContent, setTextContent] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // ─── File parsing ───────────────────────────────────────────────────────────

  const parseFile = useCallback((file: File) => {
    setParseError(null);
    if (file.size > MAX_FILE_SIZE) {
      setParseError("This file exceeds the 5MB limit. Please reduce its size and try again.");
      return;
    }
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (ext !== "xlsx" && ext !== "csv") {
      setParseError("Only .xlsx and .csv files are supported.");
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target!.result as ArrayBuffer);
        const wb = XLSX.read(data, { type: "array" });
        const sheetNames = wb.SheetNames;
        const firstSheet = sheetNames[0]!;
        const ws = wb.Sheets[firstSheet]!;
        const json = XLSX.utils.sheet_to_json<Record<string, string | number>>(ws, {
          defval: "",
          raw: false,
        });

        if (json.length > MAX_ROWS) {
          setParseError(
            `This file has more than ${MAX_ROWS.toLocaleString()} rows. Please trim it and try again.`
          );
          return;
        }

        const headers = Object.keys(json[0] ?? {});
        const initialMappings: MappedColumn[] = headers.map((h) => ({
          originalHeader: h,
          fieldType: detectFieldType(h) ?? "Unmapped",
          isSuggested: !!detectFieldType(h),
        }));

        setParsed({ sheets: sheetNames, activeSheet: firstSheet, headers, rows: json });
        setMappings(initialMappings);

        pushEvent("file_upload", {
          file_type: ext as "xlsx" | "csv",
          row_count: json.length,
          column_count: headers.length,
        });

        // AI hints for unmatched headers
        initialMappings.forEach((m) => {
          if (m.fieldType === "Unmapped") fetchColumnHint(m.originalHeader, json);
        });
      } catch {
        setParseError("Could not parse this file. Make sure it is a valid Excel or CSV file.");
      }
    };
    reader.readAsArrayBuffer(file);
  }, []);

  const fetchColumnHint = async (
    header: string,
    rows: Record<string, string | number>[]
  ) => {
    setHintLoading((prev) => ({ ...prev, [header]: true }));
    try {
      const samples = rows
        .slice(0, 5)
        .map((r) => String(r[header] ?? ""))
        .filter(Boolean);
      const res = await fetch("/api/column-hint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ columnHeader: header, sampleValues: samples }),
      });
      if (!res.ok) return;
      const hint = (await res.json()) as { suggestedFieldType: FieldType };
      if (hint.suggestedFieldType && hint.suggestedFieldType !== "Unmapped") {
        setMappings((prev) =>
          prev.map((m) =>
            m.originalHeader === header
              ? { ...m, fieldType: hint.suggestedFieldType, isSuggested: true }
              : m
          )
        );
      }
    } finally {
      setHintLoading((prev) => ({ ...prev, [header]: false }));
    }
  };

  // ─── Drag and drop ──────────────────────────────────────────────────────────

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      const file = e.dataTransfer.files[0];
      if (file) parseFile(file);
    },
    [parseFile]
  );

  // ─── Sheet switching ────────────────────────────────────────────────────────

  const switchSheet = (sheetName: string) => {
    if (!parsed) return;
    const ws = (() => {
      // Re-read from the cached workbook — for simplicity re-trigger file input
      // In a production build you'd cache the workbook in a ref
    })();
    void ws;
    setParsed((prev) => prev ? { ...prev, activeSheet: sheetName } : prev);
  };

  // ─── Column mapping updates ─────────────────────────────────────────────────

  const updateMapping = (header: string, fieldType: FieldType) => {
    setMappings((prev) =>
      prev.map((m) =>
        m.originalHeader === header ? { ...m, fieldType, isSuggested: false } : m
      )
    );
    pushEvent("column_mapped", { field_type: fieldType, auto_suggested: false });
  };

  // ─── Ticker enrichment ──────────────────────────────────────────────────────

  const enrichedTickers = useCallback((): Record<string, EnrichedTicker> => {
    if (!parsed) return {};
    const tickerCol = mappings.find((m) => m.fieldType === "Ticker");
    if (!tickerCol) return {};

    const symbols = [
      ...new Set(parsed.rows.map((r) => String(r[tickerCol.originalHeader] ?? "").toUpperCase())),
    ];
    const result: Record<string, EnrichedTicker> = {};
    let matched = 0;
    let unmatched = 0;

    for (const sym of symbols) {
      const t = lookupTicker(sym);
      if (t) {
        result[sym] = { ...t };
        matched++;
      } else {
        unmatched++;
      }
    }

    pushEvent("ticker_matched", { match_count: matched, unmatched_count: unmatched });
    return result;
  }, [parsed, mappings]);

  // ─── Submit ─────────────────────────────────────────────────────────────────

  const hasAnyMapping = mappings.some((m) => m.fieldType !== "Unmapped");
  const canSubmitFile = !!parsed && hasAnyMapping;
  const canSubmitText = inputMode === "text" && textContent.length >= MIN_TEXT_CHARS;
  const canSubmit = inputMode === "file" ? canSubmitFile : canSubmitText;

  const handleSubmit = async () => {
    if (!canSubmit || submitting) return;
    setSubmitting(true);
    setSubmitError(null);

    const startTime = Date.now();
    const analysisType = inputMode === "file" ? "spreadsheet" : "text";
    pushEvent("analysis_start", { analysis_type: analysisType });

    try {
      const tickers = inputMode === "file" ? enrichedTickers() : {};

      // Fetch Polygon enrichment for matched tickers
      let polygonData = undefined;
      if (inputMode === "file" && Object.keys(tickers).length > 0) {
        const symbols = Object.keys(tickers).join(",");
        const [detailsRes, closeRes] = await Promise.allSettled([
          fetch(`/api/polygon/ticker-details?symbols=${symbols}`),
          fetch(`/api/polygon/previous-close?symbols=${symbols}`),
        ]);

        if (detailsRes.status === "fulfilled" && detailsRes.value.ok) {
          const details = await detailsRes.value.json() as Record<string, Partial<EnrichedTicker>>;
          for (const [sym, d] of Object.entries(details)) {
            if (tickers[sym]) Object.assign(tickers[sym]!, d);
          }
        }
        if (closeRes.status === "fulfilled" && closeRes.value.ok) {
          const closes = await closeRes.value.json() as Record<string, number>;
          for (const [sym, price] of Object.entries(closes)) {
            if (tickers[sym]) tickers[sym]!.previousClose = price;
          }
        }

        polygonData = {
          aggregates: {},
          groupedDaily: {},
          fetchedAt: new Date().toISOString(),
          polygonUnavailable:
            detailsRes.status === "rejected" && closeRes.status === "rejected",
        };
      }

      const payload: AnalyzeRequest = {
        inputType: inputMode,
        ...(inputMode === "file" && parsed
          ? {
              mappedData: {
                columns: mappings,
                rows: parsed.rows,
                enrichedTickers: tickers,
                ...(polygonData ? { polygonData } : {}),
              },
            }
          : { textContent }),
      };

      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const duration = Date.now() - startTime;

      if (res.status === 429) {
        const body = await res.json() as { retryAfter?: number };
        pushEvent("analysis_error", { error_type: "rate_limit" });
        setSubmitError(
          `You've reached the analysis limit for this hour. Try again in ${Math.ceil((body.retryAfter ?? 3600) / 60)} minutes.`
        );
        return;
      }

      if (!res.ok) {
        const body = await res.json() as { error: string };
        if (body.error === "timeout") {
          pushEvent("analysis_error", { error_type: "timeout" });
          setSubmitError("The AI analysis took too long. Try again with a smaller dataset.");
        } else {
          pushEvent("analysis_error", { error_type: "server" });
          setSubmitError("An error occurred during analysis. Please try again.");
        }
        return;
      }

      const result = (await res.json()) as AnalysisResult;
      pushEvent("analysis_complete", { analysis_type: analysisType, duration_ms: duration });

      const entry: AnalysisEntry = {
        id: uuidv4(),
        createdAt: new Date().toISOString(),
        inputType: inputMode,
        ...(inputMode === "file" && fileInputRef.current?.files?.[0]?.name
          ? { fileName: fileInputRef.current.files[0].name }
          : {}),
        result,
      };

      const { storageFull } = saveAnalysis(entry);
      if (storageFull) {
        setSubmitError(
          "Analysis complete, but your browser storage is full. Clear old analyses to save this result."
        );
      }

      router.push("/dashboard");
    } catch {
      pushEvent("analysis_error", { error_type: "server" });
      setSubmitError("An unexpected error occurred. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  // ─── Render ─────────────────────────────────────────────────────────────────

  const tickerCol = mappings.find((m) => m.fieldType === "Ticker");
  const unmatchedTickers = tickerCol && parsed
    ? parsed.rows
        .map((r) => String(r[tickerCol.originalHeader] ?? "").toUpperCase())
        .filter((s) => s && !lookupTicker(s))
    : [];
  const uniqueUnmatched = [...new Set(unmatchedTickers)];

  return (
    <div className="min-h-screen">
      {/* Nav */}
      <nav className="border-b border-slate-800 px-6 py-4 flex items-center justify-between">
        <a href="/" className="font-bold text-lg tracking-tight">
          StocksVivechan
        </a>
        <span className="text-sm text-slate-400">Import & Analyze</span>
      </nav>

      <div className="max-w-4xl mx-auto px-6 py-10 space-y-8">
        {/* Privacy notice */}
        <div className="flex items-start gap-3 bg-slate-900/60 border border-slate-700 rounded-lg px-4 py-3 text-sm text-slate-400">
          <span className="text-green-400 mt-0.5">🔒</span>
          <p>
            Files are processed locally in your browser. Only structured data is sent for AI analysis.
          </p>
        </div>

        {/* Input mode toggle */}
        <div className="flex rounded-lg border border-slate-700 overflow-hidden w-fit">
          {(["file", "text"] as InputMode[]).map((mode) => (
            <button
              key={mode}
              onClick={() => setInputMode(mode)}
              className={`px-5 py-2 text-sm font-medium transition-colors ${
                inputMode === mode
                  ? "bg-slate-700 text-white"
                  : "bg-transparent text-slate-400 hover:text-slate-200"
              }`}
            >
              {mode === "file" ? "Import spreadsheet" : "Paste notes"}
            </button>
          ))}
        </div>

        {/* File upload */}
        {inputMode === "file" && (
          <div className="space-y-6">
            {/* Drop zone */}
            <div
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-xl p-12 text-center cursor-pointer transition-colors ${
                dragging
                  ? "border-brand-500 bg-brand-900/10"
                  : "border-slate-700 hover:border-slate-500"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) parseFile(f);
                }}
              />
              <p className="text-slate-400 mb-1">
                Drag & drop your spreadsheet here
              </p>
              <p className="text-slate-600 text-sm">or browse files · .xlsx, .csv · up to 5 MB / 10,000 rows</p>
            </div>

            {parseError && (
              <div className="bg-red-900/30 border border-red-700 rounded-lg px-4 py-3 text-sm text-red-300">
                {parseError}
              </div>
            )}

            {/* Sheet selector */}
            {parsed && parsed.sheets.length > 1 && (
              <div>
                <label className="label">Sheet</label>
                <select
                  value={parsed.activeSheet}
                  onChange={(e) => switchSheet(e.target.value)}
                  className="input w-auto"
                >
                  {parsed.sheets.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Data preview */}
            {parsed && (
              <div className="card overflow-x-auto">
                <h3 className="font-semibold mb-3 text-sm text-slate-300">
                  Preview — first 20 rows ({parsed.rows.length.toLocaleString()} total)
                </h3>
                <table className="text-xs w-full">
                  <thead>
                    <tr className="text-slate-500 border-b border-slate-800">
                      {parsed.headers.map((h) => (
                        <th key={h} className="text-left py-1.5 pr-4 font-medium whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {parsed.rows.slice(0, 20).map((row, i) => (
                      <tr key={i} className="border-b border-slate-800/50">
                        {parsed.headers.map((h) => {
                          const val = String(row[h] ?? "");
                          const isTickerCol = tickerCol?.originalHeader === h;
                          const isUnmatched = isTickerCol && val && !lookupTicker(val.toUpperCase());
                          return (
                            <td
                              key={h}
                              className={`py-1.5 pr-4 whitespace-nowrap ${
                                isUnmatched ? "text-amber-400" : "text-slate-300"
                              }`}
                              title={isUnmatched ? "Ticker not found in database" : undefined}
                            >
                              {val}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Column mapping */}
            {parsed && (
              <div className="card space-y-4">
                <div>
                  <h3 className="font-semibold">Map your columns</h3>
                  <p className="text-sm text-slate-400 mt-1">
                    Define what each column represents. Dashed borders indicate AI suggestions — confirm
                    or adjust.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {mappings.map((m) => (
                    <div key={m.originalHeader} className="flex flex-col gap-1">
                      <label className="label flex items-center gap-2">
                        {m.originalHeader}
                        {hintLoading[m.originalHeader] && (
                          <span className="text-xs text-slate-500 animate-pulse">AI thinking…</span>
                        )}
                      </label>
                      <select
                        value={m.fieldType}
                        onChange={(e) => updateMapping(m.originalHeader, e.target.value as FieldType)}
                        className={`input text-sm ${m.isSuggested ? "border-dashed border-brand-700" : ""}`}
                      >
                        {FIELD_TYPES.map((ft) => (
                          <option key={ft} value={ft}>{ft}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>

                {/* Unmatched ticker warning */}
                {uniqueUnmatched.length > 0 && (
                  <div className="bg-amber-900/20 border border-amber-700/50 rounded-lg px-4 py-3 text-sm text-amber-300">
                    <strong>{uniqueUnmatched.length} ticker(s) not found</strong> in our database:{" "}
                    {uniqueUnmatched.slice(0, 8).join(", ")}
                    {uniqueUnmatched.length > 8 && ` +${uniqueUnmatched.length - 8} more`}
                    <p className="text-xs mt-1 text-amber-400/70">
                      These may be delisted, misspelled, or from an unsupported exchange. They&apos;ll
                      be analyzed without market enrichment.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Text input */}
        {inputMode === "text" && (
          <div className="space-y-3">
            <label className="label">Paste your notes</label>
            <textarea
              value={textContent}
              onChange={(e) => setTextContent(e.target.value.slice(0, MAX_TEXT_CHARS))}
              placeholder={`Example:\n- AAPL: Strong services growth, concerned about China headwinds. Current P/E seems stretched.\n- MSFT: Azure growth decelerated but Copilot monetization looks promising. Holding.\n- Sold TSLA after thesis broke — overvalued relative to growth slowdown.`}
              rows={12}
              className="input font-mono text-sm resize-y"
            />
            <div className="flex justify-between text-xs text-slate-500">
              <span>
                {textContent.length < MIN_TEXT_CHARS &&
                  `${MIN_TEXT_CHARS - textContent.length} more characters needed`}
              </span>
              <span>
                {textContent.length.toLocaleString()} / {MAX_TEXT_CHARS.toLocaleString()}
              </span>
            </div>
          </div>
        )}

        {/* Submit */}
        {submitError && (
          <div className="bg-red-900/30 border border-red-700 rounded-lg px-4 py-3 text-sm text-red-300">
            {submitError}
          </div>
        )}

        <div className="flex items-center gap-4">
          <button
            onClick={handleSubmit}
            disabled={!canSubmit || submitting}
            className="btn-primary"
          >
            {submitting ? "Analyzing…" : "Run analysis"}
          </button>
          {submitting && (
            <span className="text-sm text-slate-400 animate-pulse">
              Analyzing — this may take up to 30 seconds
            </span>
          )}
        </div>

        {/* Disclaimer */}
        <p className="text-xs text-slate-600">
          StocksVivechan does not provide financial advice. All analysis is AI-generated and should be
          independently verified before making investment decisions.
        </p>
      </div>
    </div>
  );
}
