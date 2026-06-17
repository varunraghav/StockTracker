"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  ScatterChart, Scatter, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";
import type { AnalysisEntry, ChartSuggestion, KeyMetric, ComplianceRule } from "@sv/types";
import { getAnalyses, getLatestAnalysis, clearAllData } from "@/lib/local-storage";
import { scoreToZone, zoneColor } from "@/lib/greed-fear";
import { pushEvent } from "@/lib/analytics";

const CHART_COLORS = ["#0ea5e9", "#8b5cf6", "#10b981", "#f59e0b", "#ef4444", "#06b6d4"];

export default function DashboardPage() {
  const router = useRouter();
  const [entries, setEntries] = useState<AnalysisEntry[]>([]);
  const [active, setActive] = useState<AnalysisEntry | null>(null);
  const [reformatText, setReformatText] = useState("");
  const [reformatting, setReformatting] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);

  useEffect(() => {
    const all = getAnalyses();
    if (all.length === 0) {
      router.replace("/upload");
      return;
    }
    setEntries(all);
    setActive(all[0]!);

    const last = getLatestAnalysis();
    if (last) {
      const daysSince = Math.floor(
        (Date.now() - new Date(last.createdAt).getTime()) / 86_400_000
      );
      if (daysSince > 0) pushEvent("dashboard_return", { days_since_last_visit: daysSince });
    }
  }, [router]);

  // ─── Reformat ───────────────────────────────────────────────────────────────

  const handleReformat = async () => {
    if (!active || !reformatText.trim() || reformatting) return;
    setReformatting(true);
    pushEvent("reformat_request", { instruction_length: reformatText.length });

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          inputType: active.inputType,
          reformatInstruction: reformatText,
          previousResult: active.result,
        }),
      });
      if (!res.ok) return;
      const updated = await res.json();
      const newEntry: AnalysisEntry = {
        ...active,
        result: updated,
        createdAt: new Date().toISOString(),
      };
      setActive(newEntry);
      setReformatText("");
    } finally {
      setReformatting(false);
    }
  };

  // ─── Clear data ─────────────────────────────────────────────────────────────

  const handleClear = () => {
    clearAllData();
    router.replace("/upload");
  };

  if (!active) return null;

  const { result } = active;
  const score = active.greedFearScore;
  const zone = score !== undefined ? scoreToZone(score) : null;

  return (
    <div className="min-h-screen">
      {/* Nav */}
      <nav className="border-b border-slate-800 px-6 py-4 flex items-center justify-between">
        <a href="/" className="font-bold text-lg tracking-tight">StocksVivechan</a>
        <div className="flex items-center gap-3">
          <a href="/upload" className="btn-secondary text-sm">New analysis</a>
          <button onClick={() => setShowClearConfirm(true)} className="text-sm text-slate-500 hover:text-red-400 transition-colors">
            Clear all data
          </button>
        </div>
      </nav>

      {/* Clear confirm modal */}
      {showClearConfirm && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
          <div className="card max-w-sm w-full mx-4 space-y-4">
            <h3 className="font-semibold">Clear all data?</h3>
            <p className="text-sm text-slate-400">
              This will delete all saved analyses and your strategy from this browser. This cannot be undone.
            </p>
            <div className="flex gap-3">
              <button onClick={handleClear} className="btn-primary bg-red-600 hover:bg-red-700">
                Yes, clear everything
              </button>
              <button onClick={() => setShowClearConfirm(false)} className="btn-secondary">
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="max-w-5xl mx-auto px-6 py-10 space-y-8">
        {/* History selector */}
        {entries.length > 1 && (
          <div className="flex gap-2 flex-wrap">
            {entries.map((e) => (
              <button
                key={e.id}
                onClick={() => setActive(e)}
                className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
                  active.id === e.id
                    ? "bg-brand-600 border-brand-500 text-white"
                    : "border-slate-700 text-slate-400 hover:border-slate-500"
                }`}
              >
                {new Date(e.createdAt).toLocaleDateString()}{" "}
                {e.fileName ? `· ${e.fileName}` : `· Text`}
              </button>
            ))}
          </div>
        )}

        {storageWarning && (
          <div className="bg-amber-900/20 border border-amber-700/50 rounded-lg px-4 py-3 text-sm text-amber-300">
            {storageWarning}
          </div>
        )}

        {/* AI badge */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Analysis</h1>
            <p className="text-sm text-slate-400 mt-0.5">
              {new Date(active.createdAt).toLocaleString()}
              {active.fileName && ` · ${active.fileName}`}
            </p>
          </div>
          <span className="badge-ai">AI-generated</span>
        </div>

        {/* Summary */}
        <div className="card">
          <h2 className="font-semibold mb-3">Summary</h2>
          <p className="text-slate-300 leading-relaxed">{result.summary}</p>
        </div>

        {/* Key metrics */}
        {result.keyMetrics?.length > 0 && (
          <div>
            <h2 className="font-semibold mb-3">Key Metrics</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {(result.keyMetrics as KeyMetric[]).map((m, i) => (
                <div key={i} className="stat-card">
                  <span className="text-xs text-slate-500">{m.label}</span>
                  <span className="text-xl font-bold text-slate-100">{m.value}</span>
                  {m.delta && <span className="text-xs text-slate-400">{m.delta}</span>}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Observations + Risks */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {result.observations?.length > 0 && (
            <div className="card">
              <h2 className="font-semibold mb-3">Observations</h2>
              <ul className="space-y-2">
                {(result.observations as string[]).map((o, i) => (
                  <li key={i} className="flex gap-2 text-sm text-slate-300">
                    <span className="text-brand-500 mt-0.5">→</span>
                    {o}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {result.risks?.length > 0 && (
            <div className="card">
              <h2 className="font-semibold mb-3">Risks</h2>
              <ul className="space-y-2">
                {(result.risks as string[]).map((r, i) => (
                  <li key={i} className="flex gap-2 text-sm text-slate-300">
                    <span className="text-red-400 mt-0.5">⚠</span>
                    {r}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Charts */}
        {result.chartSuggestions?.length > 0 && (
          <div>
            <h2 className="font-semibold mb-4">Charts</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {(result.chartSuggestions as ChartSuggestion[]).map((chart, i) => (
                <ChartCard
                  key={i}
                  chart={chart}
                  onInteract={() =>
                    pushEvent("chart_interaction", {
                      chart_type: chart.type,
                      chart_title: chart.title,
                    })
                  }
                />
              ))}
            </div>
          </div>
        )}

        {/* Greed/Fear score */}
        {score !== undefined && zone && (
          <div
            className="card"
            onMouseEnter={() =>
              pushEvent("greed_fear_viewed", { score_value: score, score_label: zone })
            }
          >
            <div className="flex items-center gap-3 mb-4">
              <h2 className="font-semibold">Greed/Fear Score</h2>
              <span className="badge-experimental">Experimental</span>
            </div>
            <GreedFearGauge score={score} zone={zone} />
            {result.greedFearNarrative && (
              <p className="text-sm text-slate-400 mt-4 leading-relaxed">
                {result.greedFearNarrative}
              </p>
            )}
            {/* Historical trend */}
            {entries.filter((e) => e.greedFearScore !== undefined).length > 1 && (
              <div className="mt-6">
                <h3 className="text-sm font-medium text-slate-400 mb-3">Score over time</h3>
                <ResponsiveContainer width="100%" height={120}>
                  <LineChart
                    data={entries
                      .filter((e) => e.greedFearScore !== undefined)
                      .reverse()
                      .map((e) => ({
                        date: new Date(e.createdAt).toLocaleDateString(),
                        score: e.greedFearScore,
                      }))}
                  >
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: "#64748b" }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 10, fill: "#64748b" }} />
                    <Tooltip contentStyle={{ background: "#1e293b", border: "1px solid #334155" }} />
                    <Line type="monotone" dataKey="score" stroke="#0ea5e9" dot={false} strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        )}

        {/* Compliance report */}
        {result.complianceReport && (
          <div className="card">
            <h2 className="font-semibold mb-4">Strategy Compliance</h2>
            <ComplianceCard report={result.complianceReport} />
          </div>
        )}

        {/* Reformat */}
        <div className="card space-y-3">
          <h2 className="font-semibold">Reformat this analysis</h2>
          <p className="text-sm text-slate-400">
            e.g. &ldquo;focus on valuation&rdquo;, &ldquo;compare top positions&rdquo;, &ldquo;make it more concise&rdquo;
          </p>
          <div className="flex gap-2">
            <input
              type="text"
              value={reformatText}
              onChange={(e) => setReformatText(e.target.value)}
              placeholder="Your instruction…"
              className="input text-sm"
              onKeyDown={(e) => e.key === "Enter" && handleReformat()}
            />
            <button
              onClick={handleReformat}
              disabled={!reformatText.trim() || reformatting}
              className="btn-secondary text-sm whitespace-nowrap"
            >
              {reformatting ? "Reformatting…" : "Reformat"}
            </button>
          </div>
        </div>

        {/* Disclaimer */}
        <p className="text-xs text-slate-600 pb-4">
          StocksVivechan does not provide financial advice. All analysis is AI-generated and should be
          independently verified before making investment decisions.
        </p>
      </div>
    </div>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function ChartCard({ chart, onInteract }: { chart: ChartSuggestion; onInteract: () => void }) {
  return (
    <div className="card" onMouseEnter={onInteract}>
      <h3 className="text-sm font-semibold mb-4">{chart.title}</h3>
      <ResponsiveContainer width="100%" height={200}>
        {chart.type === "bar" ? (
          <BarChart data={chart.data}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis dataKey={chart.xKey} tick={{ fontSize: 10, fill: "#64748b" }} />
            <YAxis tick={{ fontSize: 10, fill: "#64748b" }} />
            <Tooltip contentStyle={{ background: "#1e293b", border: "1px solid #334155" }} />
            <Bar dataKey={chart.yKey} fill={CHART_COLORS[0]} />
          </BarChart>
        ) : chart.type === "line" ? (
          <LineChart data={chart.data}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis dataKey={chart.xKey} tick={{ fontSize: 10, fill: "#64748b" }} />
            <YAxis tick={{ fontSize: 10, fill: "#64748b" }} />
            <Tooltip contentStyle={{ background: "#1e293b", border: "1px solid #334155" }} />
            <Line type="monotone" dataKey={chart.yKey} stroke={CHART_COLORS[0]} dot={false} strokeWidth={2} />
          </LineChart>
        ) : chart.type === "pie" ? (
          <PieChart>
            <Pie data={chart.data} dataKey={chart.yKey} nameKey={chart.xKey} cx="50%" cy="50%" outerRadius={80}>
              {(chart.data as Record<string, string | number>[]).map((_entry, i) => (
                <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
              ))}
            </Pie>
            <Tooltip contentStyle={{ background: "#1e293b", border: "1px solid #334155" }} />
            <Legend />
          </PieChart>
        ) : (
          <ScatterChart>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
            <XAxis dataKey={chart.xKey} tick={{ fontSize: 10, fill: "#64748b" }} />
            <YAxis dataKey={chart.yKey} tick={{ fontSize: 10, fill: "#64748b" }} />
            <Tooltip contentStyle={{ background: "#1e293b", border: "1px solid #334155" }} />
            <Scatter data={chart.data} fill={CHART_COLORS[0]} />
          </ScatterChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

function GreedFearGauge({ score, zone }: { score: number; zone: string }) {
  const color = zoneColor(zone as Parameters<typeof zoneColor>[0]);
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative w-48 h-24 overflow-hidden">
        <svg viewBox="0 0 200 100" className="w-full h-full">
          {/* Background arc */}
          <path d="M 10 100 A 90 90 0 0 1 190 100" fill="none" stroke="#1e293b" strokeWidth="16" />
          {/* Colored arc — proportion of score */}
          <path
            d="M 10 100 A 90 90 0 0 1 190 100"
            fill="none"
            stroke={color}
            strokeWidth="16"
            strokeDasharray={`${(score / 100) * 282.7} 282.7`}
          />
          {/* Score text */}
          <text x="100" y="88" textAnchor="middle" fill="white" fontSize="28" fontWeight="bold">
            {score}
          </text>
        </svg>
      </div>
      <span className="font-semibold text-lg" style={{ color }}>{zone}</span>
      <div className="flex gap-2 text-xs text-slate-500">
        {["Extreme Fear", "Fear", "Neutral", "Greed", "Extreme Greed"].map((z) => (
          <span key={z} className={zone === z ? "text-slate-200 font-medium" : ""}>{z}</span>
        ))}
      </div>
    </div>
  );
}

function ComplianceCard({ report }: { report: NonNullable<AnalysisEntry["result"]["complianceReport"]> }) {
  const pct = report.overallScore;
  const color = pct >= 80 ? "#16a34a" : pct >= 50 ? "#ca8a04" : "#dc2626";

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4">
        <div className="text-3xl font-bold" style={{ color }}>{pct}%</div>
        <div>
          <p className="text-sm font-medium">Overall compliance</p>
          <p className="text-xs text-slate-500">
            {report.rulesFollowed.length} passed · {report.rulesBroken.length} violated
          </p>
        </div>
      </div>
      {report.rulesBroken.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-medium text-red-400">Violations</h3>
          {(report.rulesBroken as ComplianceRule[]).map((r) => (
            <div key={r.ruleId} className="bg-red-900/20 border border-red-800/50 rounded-lg px-3 py-2 text-sm">
              <p className="text-red-300">{r.description}</p>
              {r.violatingRows && r.violatingRows.length > 0 && (
                <p className="text-xs text-red-400/70 mt-1">
                  Rows: {r.violatingRows.slice(0, 5).join(", ")}
                  {r.violatingRows.length > 5 && ` +${r.violatingRows.length - 5} more`}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
      {report.rulesFollowed.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-medium text-green-400">Passed</h3>
          {(report.rulesFollowed as ComplianceRule[]).map((r) => (
            <div key={r.ruleId} className="bg-green-900/20 border border-green-800/50 rounded-lg px-3 py-2 text-sm text-green-300">
              {r.description}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
