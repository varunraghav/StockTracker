"use client";

import Link from "next/link";
import { pushEvent } from "@/lib/analytics";

export default function LandingPage() {
  return (
    <div className="min-h-screen flex flex-col">
      {/* Nav */}
      <nav className="border-b border-slate-800 px-6 py-4 flex items-center justify-between">
        <span className="font-bold text-lg tracking-tight">StocksVivechan</span>
        <Link
          href="/upload"
          className="btn-primary text-sm"
          onClick={() => pushEvent("cta_click", { cta_text: "Get Started", cta_location: "hero" })}
        >
          Get Started
        </Link>
      </nav>

      {/* Hero */}
      <section className="flex-1 flex flex-col items-center justify-center text-center px-6 py-24 gap-6">
        <div className="inline-flex items-center gap-2 bg-brand-900/30 border border-brand-700/30 rounded-full px-4 py-1.5 text-sm text-brand-300 mb-2">
          <span className="w-2 h-2 rounded-full bg-brand-400 animate-pulse" />
          Portfolio intelligence, your way
        </div>
        <h1 className="text-5xl font-bold tracking-tight max-w-3xl leading-tight">
          Your data.{" "}
          <span className="text-brand-500">Your strategy.</span>{" "}
          Your insight.
        </h1>
        <p className="text-slate-400 text-xl max-w-xl">
          Upload any spreadsheet. Map it to your schema. Get analysis that
          reflects how <em>you</em> actually invest.
        </p>
        <div className="flex gap-3 mt-2">
          <Link
            href="/upload"
            className="btn-primary text-base px-8 py-3"
            onClick={() => pushEvent("cta_click", { cta_text: "Start analyzing", cta_location: "hero" })}
          >
            Start analyzing
          </Link>
        </div>
        <p className="text-xs text-slate-500 mt-2">
          No account required. Your files stay in your browser.
        </p>
      </section>

      {/* How it works */}
      <section className="border-t border-slate-800 px-6 py-20">
        <div className="max-w-4xl mx-auto">
          <h2 className="text-2xl font-bold text-center mb-12">How it works</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {[
              {
                step: "01",
                title: "Import",
                description:
                  "Import your Excel or CSV. Files are parsed locally — nothing is uploaded to our servers.",
              },
              {
                step: "02",
                title: "Map & Enrich",
                description:
                  "Define your columns. We match tickers against 20,000+ symbols and enrich with live market data.",
              },
              {
                step: "03",
                title: "Analyze",
                description:
                  "Get AI-generated summaries, risk flags, and actionable observations — all grounded in your actual holdings.",
              },
            ].map((item) => (
              <div key={item.step} className="card flex flex-col gap-3">
                <span className="text-brand-500 font-mono text-sm font-bold">{item.step}</span>
                <h3 className="text-lg font-semibold">{item.title}</h3>
                <p className="text-slate-400 text-sm leading-relaxed">{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="border-t border-slate-800 px-6 py-20 bg-slate-900/30">
        <div className="max-w-4xl mx-auto">
          <h2 className="text-2xl font-bold text-center mb-12">Why StocksVivechan</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[
              {
                icon: "⚡",
                title: "Any format, zero friction",
                description:
                  "Excel, CSV, custom columns — bring your data exactly as it is. No reformatting, no templates, no rigid schemas to conform to.",
              },
              {
                icon: "🎯",
                title: "Strategy compliance",
                description:
                  "Define your investment rules once. Every analysis checks your portfolio against them and flags exactly where you deviated.",
              },
              {
                icon: "🧠",
                title: "Behavioral scoring",
                description:
                  "A proprietary sentiment score from 0–100 that surfaces emotional bias in your trading patterns — so you can course-correct before it costs you.",
              },
              {
                icon: "🔒",
                title: "Client-side privacy",
                description:
                  "Your files never leave your browser. Only the structured data you approve is sent for analysis. Zero server-side storage.",
              },
            ].map((f) => (
              <div key={f.title} className="card flex gap-4">
                <span className="text-2xl">{f.icon}</span>
                <div>
                  <h3 className="font-semibold mb-1">{f.title}</h3>
                  <p className="text-slate-400 text-sm leading-relaxed">{f.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Mid CTA */}
      <section className="border-t border-slate-800 px-6 py-20 text-center">
        <h2 className="text-2xl font-bold mb-4">Analysis built around your portfolio. Not someone else&apos;s.</h2>
        <p className="text-slate-400 mb-8 max-w-md mx-auto">
          Import your data, define your strategy, and get insights that match the way you think.
        </p>
        <Link
          href="/upload"
          className="btn-primary text-base px-8 py-3"
          onClick={() => pushEvent("cta_click", { cta_text: "Get started — free", cta_location: "mid" })}
        >
          Get started — free
        </Link>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-800 px-6 py-12">
        <div className="max-w-4xl mx-auto flex flex-col md:flex-row gap-8 justify-between items-start">
          <div>
            <p className="font-bold mb-1">StocksVivechan</p>
            <p className="text-slate-500 text-xs max-w-sm">
              <em>Vivechan (विवेचन)</em> — from Sanskrit: critical analysis.
            </p>
          </div>

          {/* Email capture */}
          <form
            className="flex flex-col gap-2 min-w-[260px]"
            onSubmit={(e) => {
              e.preventDefault();
              const email = (e.currentTarget.elements.namedItem("email") as HTMLInputElement)?.value;
              if (email) pushEvent("email_capture", { form_location: "footer" });
              // HubSpot form submission handled via GTM trigger on this form
            }}
          >
            <label className="label">Get updates</label>
            <div className="flex gap-2">
              <input
                name="email"
                type="email"
                placeholder="you@example.com"
                className="input text-sm"
                required
              />
              <button type="submit" className="btn-secondary text-sm whitespace-nowrap">
                Subscribe
              </button>
            </div>
          </form>
        </div>

        <div className="max-w-4xl mx-auto mt-8 pt-6 border-t border-slate-800 text-xs text-slate-500 space-y-1">
          <p>
            StocksVivechan does not provide financial advice. All analysis is AI-generated and should be
            independently verified before making investment decisions.
          </p>
          <p>© {new Date().getFullYear()} StocksVivechan</p>
        </div>
      </footer>
    </div>
  );
}
