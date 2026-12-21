import React, { useState, useEffect, useRef } from "react";
import {
  useAnalyzeStock,
  useGetPreloadedTickers,
  useGetSentimentSummary,
  useGetTrendingStocks,
  useSearchStocks,
  getAnalyzeStockQueryKey,
} from "@/api";
import {
  XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip,
  ResponsiveContainer, Area, ComposedChart, Bar,
  PieChart, Pie, Cell, ReferenceLine,
} from "recharts";
import { Search, ArrowLeft, ArrowUpRight, ArrowDownRight, ExternalLink } from "lucide-react";

const BULL   = "#30D158";  // Apple dark green
const BEAR   = "#FF453A";  // Apple dark red
const NEUT   = "#FFD60A";  // Apple dark yellow
const ACCENT = "#0A84FF";  // Apple dark blue

function fmtVol(v: number) {
  if (v >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(0)}K`;
  return v.toLocaleString();
}
function fmtCap(v: number) {
  if (v >= 1e12) return `$${(v / 1e12).toFixed(2)}T`;
  if (v >= 1e9)  return `$${(v / 1e9).toFixed(1)}B`;
  return `$${(v / 1e6).toFixed(0)}M`;
}

function sc(s: string) {
  const v = s.toLowerCase();
  if (v === "positive" || v === "bullish")                      return BULL;
  if (v === "negative" || v === "bearish" || v === "negitive")  return BEAR;
  return NEUT;
}

// ─── Shared search input ──────────────────────────────────────────────────────
function SearchInput({
  onSubmit,
  large = false,
}: {
  onSubmit: (ticker: string) => void;
  large?: boolean;
}) {
  const [raw, setRaw]             = useState("");
  const [debounced, setDebounced] = useState("");
  const [open, setOpen]           = useState(false);
  const [hi, setHi]               = useState(-1);
  const ref = useRef<HTMLDivElement>(null);

  // 60ms debounce — fast autocomplete
  useEffect(() => {
    const t = setTimeout(() => setDebounced(raw), 60);
    return () => clearTimeout(t);
  }, [raw]);

  const { data: suggestions = [] } = useSearchStocks(
    { q: debounced },
    { query: { enabled: debounced.trim().length >= 1, queryKey: ["search", debounced] } }
  );

  const show = open && debounced.trim().length >= 1 && suggestions.length > 0;

  function pick(ticker: string) {
    setRaw(ticker);
    setOpen(false);
    setHi(-1);
    onSubmit(ticker);
  }

  function submit() {
    const t = raw.trim().toUpperCase();
    if (t) { setOpen(false); onSubmit(t); }
  }

  function onKey(e: React.KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault();
      if (show && hi >= 0) pick(suggestions[hi].ticker);
      else submit();
    } else if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(h + 1, suggestions.length - 1)); }
    else if (e.key === "ArrowUp")     { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
    else if (e.key === "Escape")      { setOpen(false); }
  }

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const height  = large ? "h-16" : "h-12";
  const textSz  = large ? "text-[17px]" : "text-[15px]";
  const iconSz  = large ? "h-5 w-5" : "h-4 w-4";
  const btnPad  = large ? "px-6 py-3 text-[15px]" : "px-5 py-2 text-[13px]";

  return (
    <div ref={ref} className="relative w-full">
      <div
        className={`flex items-center gap-3 bg-white/[0.06] border border-white/[0.08] rounded-2xl px-5 ${height} focus-within:border-[#0A84FF]/50 focus-within:bg-white/[0.08] transition-all duration-200`}
      >
        <Search className={`${iconSz} text-white/30 flex-shrink-0`} strokeWidth={2} />
        <input
          value={raw}
          onChange={(e) => { setRaw(e.target.value); setOpen(true); setHi(-1); }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKey}
          placeholder="Search ticker or company…"
          className={`flex-1 bg-transparent ${textSz} text-white/90 placeholder:text-white/25 outline-none font-medium`}
          autoComplete="off"
          spellCheck={false}
        />
        <button
          onClick={submit}
          className={`flex-shrink-0 ${btnPad} rounded-xl bg-[#0A84FF] hover:bg-[#2090FF] active:scale-95 text-white font-semibold transition-all duration-150`}
        >
          Analyze
        </button>
      </div>

      {/* Dropdown */}
      {show && (
        <div className="absolute top-full left-0 right-0 mt-2 z-50 bg-[#1C1C1E] border border-white/[0.08] rounded-2xl overflow-hidden shadow-2xl">
          {suggestions.map((s, i) => (
            <button
              key={s.ticker}
              onMouseDown={(e) => { e.preventDefault(); pick(s.ticker); }}
              onMouseEnter={() => setHi(i)}
              className={`w-full flex items-center justify-between px-5 py-3.5 text-left transition-colors duration-75 ${
                i === hi ? "bg-white/[0.07]" : "hover:bg-white/[0.04]"
              } ${i < suggestions.length - 1 ? "border-b border-white/[0.05]" : ""}`}
            >
              <div className="flex items-center gap-4">
                <span className="text-[14px] font-bold text-white min-w-[56px]">{s.ticker}</span>
                <span className="text-[13px] text-white/40 truncate max-w-[240px]">{s.name}</span>
              </div>
              {s.exchange && <span className="text-[11px] text-white/20 flex-shrink-0">{s.exchange}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Homepage ─────────────────────────────────────────────────────────────────
function HomePage({ onSubmit }: { onSubmit: (t: string) => void }) {
  const { data: preloaded } = useGetPreloadedTickers();
  const { data: trending }  = useGetTrendingStocks();
  const { data: wsb }       = useGetSentimentSummary();

  return (
    <div className="min-h-screen bg-black flex flex-col">

      {/* Minimal nav */}
      <nav className="px-10 py-6 flex items-center justify-between">
        <span className="text-[15px] font-semibold text-white/80">Meme Stock Predictor</span>
        {wsb && (
          <div className="hidden sm:flex items-center gap-1.5">
            <span className="chip" style={{ color: BULL, background: `${BULL}18` }}>↑ {wsb.positive_pct.toFixed(1)}%</span>
            <span className="chip" style={{ color: BEAR, background: `${BEAR}18` }}>↓ {wsb.negative_pct.toFixed(1)}%</span>
            <span className="chip" style={{ color: "rgba(255,255,255,0.3)", background: "rgba(255,255,255,0.05)" }}>{wsb.total} posts</span>
          </div>
        )}
      </nav>

      {/* Hero */}
      <div className="flex-1 flex flex-col items-center justify-center px-8 text-center" style={{ paddingBottom: "10vh" }}>

        <div className="mb-14 flex flex-col items-center gap-5">
          <h1 className="text-[68px] sm:text-[88px] font-black tracking-[-0.04em] leading-[0.95] text-white">
            Predict the<br />
            <span style={{ color: ACCENT }}>market mood.</span>
          </h1>
          <p className="text-[19px] text-white/35 font-normal max-w-sm leading-relaxed">
            WallStreetBets sentiment, live prices, real posts as evidence.
          </p>
        </div>

        {/* Big search */}
        <div className="w-full max-w-xl mb-8">
          <SearchInput onSubmit={onSubmit} large />
        </div>

        {/* Quick picks */}
        {preloaded && preloaded.length > 0 && (
          <div className="flex flex-wrap justify-center gap-2 max-w-lg">
            {preloaded.map((p) => (
              <button
                key={p.ticker}
                onClick={() => onSubmit(p.ticker)}
                className="text-[12px] font-semibold px-3.5 py-1.5 rounded-full border border-white/[0.08] text-white/35 hover:border-white/20 hover:text-white/60 hover:bg-white/[0.04] transition-all duration-150"
              >
                {p.ticker}
              </button>
            ))}
          </div>
        )}

        {/* Trending strip */}
        {trending && trending.length > 0 && (
          <div className="mt-24 w-full max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white/20 mb-5">Trending</p>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
              {trending.slice(0, 8).map((s) => {
                const col = sc(s.dominant_sentiment);
                const up  = (s.price_change_pct ?? 0) >= 0;
                return (
                  <button
                    key={s.ticker}
                    onClick={() => onSubmit(s.ticker)}
                    className="surface surface-hover p-4 text-left group transition-all duration-150"
                  >
                    <div className="flex items-center gap-2 mb-2">
                      <div className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: col }} />
                      <span className="text-[13px] font-bold text-white/80 group-hover:text-white transition-colors">{s.ticker}</span>
                    </div>
                    {s.price_change_pct != null && (
                      <span className="text-[12px] font-semibold tabular-nums" style={{ color: up ? BULL : BEAR }}>
                        {up ? "+" : ""}{s.price_change_pct.toFixed(1)}%
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Results ──────────────────────────────────────────────────────────────────
function PriceChart({ history }: { history: any[] }) {
  if (!history?.length) return null;
  const isUp = (history[history.length - 1]?.close ?? 0) >= (history[0]?.close ?? 0);
  const col  = isUp ? BULL : BEAR;
  const avg  = history.reduce((s, d) => s + (d.close ?? 0), 0) / history.length;
  return (
    <div className="h-56">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={history} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="pg" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%"   stopColor={col} stopOpacity={0.18} />
              <stop offset="100%" stopColor={col} stopOpacity={0}    />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" vertical={false} />
          <XAxis dataKey="date" tickLine={false} axisLine={false}
            tick={{ fontSize: 10, fill: "rgba(255,255,255,0.22)" }}
            tickFormatter={(v) => { const d = new Date(v); return `${d.getMonth()+1}/${d.getDate()}`; }}
            interval="preserveStartEnd" />
          <YAxis yAxisId="p" orientation="left" domain={["auto","auto"]} tickLine={false} axisLine={false}
            tick={{ fontSize: 10, fill: "rgba(255,255,255,0.22)" }}
            tickFormatter={(v) => `$${v}`} width={48} />
          <YAxis yAxisId="v" orientation="right" tickLine={false} axisLine={false}
            tick={{ fontSize: 10, fill: "rgba(255,255,255,0.14)" }}
            tickFormatter={(v) => v >= 1e9 ? `${(v/1e9).toFixed(0)}B` : v >= 1e6 ? `${(v/1e6).toFixed(0)}M` : String(v)}
            width={32} />
          <RechartsTooltip
            contentStyle={{ background: "#1C1C1E", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 12, fontSize: 12 }}
            labelStyle={{ color: "rgba(255,255,255,0.4)", marginBottom: 4 }}
            labelFormatter={(v) => new Date(v).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
            formatter={(val: any, name: string) => {
              if (name === "close")  return [`$${Number(val).toFixed(2)}`, "Close"];
              if (name === "volume") { const v = Number(val); return [v >= 1e6 ? `${(v/1e6).toFixed(1)}M` : v.toLocaleString(), "Volume"]; }
              return [val, name];
            }} />
          <ReferenceLine yAxisId="p" y={avg} stroke={col} strokeDasharray="4 3" strokeOpacity={0.25} />
          <Bar   yAxisId="v" dataKey="volume" fill={col} opacity={0.12} radius={[2,2,0,0]} />
          <Area  yAxisId="p" type="monotone" dataKey="close" stroke={col} strokeWidth={2} fill="url(#pg)" dot={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

function SentimentDonut({ positive, negative, neutral, positive_pct, negative_pct, neutral_pct }: {
  positive: number; negative: number; neutral: number;
  positive_pct: number; negative_pct: number; neutral_pct: number;
}) {
  const total = positive + negative + neutral;
  // Always include all three slices; use a tiny floor so Recharts renders them
  const rows = [
    { name: "Bullish", value: positive || 0,  color: BULL },
    { name: "Bearish", value: negative || 0,  color: BEAR },
    { name: "Neutral", value: neutral  || 0,  color: NEUT },
  ];
  // If everything is 0, show equal segments as placeholder
  const allZero = total === 0;
  const chartData = allZero
    ? rows.map((r) => ({ ...r, value: 1 }))
    : rows.filter((r) => r.value > 0);

  const dom = rows.reduce((a, b) => a.value >= b.value ? a : b);

  return (
    <div className="flex flex-col items-center gap-5">
      <div className="relative w-[160px] h-[160px]">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={chartData}
              cx="50%"
              cy="50%"
              innerRadius={50}
              outerRadius={70}
              paddingAngle={chartData.length > 1 ? 3 : 0}
              dataKey="value"
              strokeWidth={0}
              startAngle={90}
              endAngle={-270}
            >
              {chartData.map((d) => (
                <Cell key={d.name} fill={d.color} fillOpacity={allZero ? 0.2 : 0.9} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          {allZero ? (
            <span className="text-[11px] text-white/20">No data</span>
          ) : (
            <>
              <span className="text-[13px] font-bold" style={{ color: dom.color }}>{dom.name}</span>
              <span className="text-[11px] text-white/35">{Math.round((dom.value / total) * 100)}%</span>
            </>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-3 w-full">
        {rows.map((r) => {
          const pct = r.name === "Bullish" ? positive_pct : r.name === "Bearish" ? negative_pct : neutral_pct;
          return (
            <div key={r.name} className="flex items-center gap-3">
              <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ backgroundColor: r.color }} />
              <span className="text-[12px] text-white/35 w-14">{r.name}</span>
              <div className="flex-1 h-[3px] bg-white/[0.06] rounded-full overflow-hidden">
                <div className="h-full rounded-full transition-all duration-700"
                  style={{ width: `${pct}%`, backgroundColor: r.color }} />
              </div>
              <span className="text-[12px] font-semibold w-9 text-right tabular-nums" style={{ color: r.color }}>
                {pct.toFixed(0)}%
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function WeekRange({ low, high, current }: { low: number; high: number; current: number }) {
  const pct = Math.max(0, Math.min(100, ((current - low) / (high - low)) * 100));
  const col = pct > 60 ? BULL : pct > 35 ? NEUT : BEAR;
  return (
    <div className="pt-5 mt-5 border-t border-white/[0.06]">
      <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-white/25 mb-3">52-Week Range</p>
      <div className="relative h-[2px] bg-white/[0.06] rounded-full">
        <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${BEAR}, ${BULL})` }} />
        <div className="absolute top-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full border-2 border-black shadow-lg transition-all duration-500"
          style={{ left: `calc(${pct}% - 7px)`, backgroundColor: col }} />
      </div>
      <div className="flex justify-between mt-2 text-[11px] font-medium tabular-nums">
        <span className="text-white/25">${low.toFixed(2)}</span>
        <span className="font-bold" style={{ color: col }}>${current.toFixed(2)}</span>
        <span className="text-white/25">${high.toFixed(2)}</span>
      </div>
    </div>
  );
}

function ResultsPage({ ticker, onBack }: { ticker: string; onBack: () => void }) {
  const { data: analysis, isLoading } = useAnalyzeStock(ticker, {
    query: { enabled: !!ticker, queryKey: getAnalyzeStockQueryKey(ticker) },
  });

  const info = analysis?.stock_info;
  const pred = analysis?.prediction ?? "";
  const predCol = pred === "BULLISH" ? BULL : pred === "BEARISH" ? BEAR : NEUT;

  return (
    <div className="min-h-screen bg-black text-white">
      {/* Nav */}
      <nav className="px-10 py-6 flex items-center gap-5 border-b border-white/[0.05]">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-[13px] text-white/40 hover:text-white/70 transition-colors duration-150"
        >
          <ArrowLeft className="h-4 w-4" /> Back
        </button>
        <span className="text-white/15">·</span>
        <span className="text-[15px] font-semibold text-white/60">{ticker}</span>
        {/* Search (compact) in nav */}
        <div className="ml-auto w-72 hidden md:block">
          <SearchInput onSubmit={(t) => { onBack(); setTimeout(() => onBack(), 0); window.dispatchEvent(new CustomEvent("analyze", { detail: t })); }} />
        </div>
      </nav>

      <div className="max-w-5xl mx-auto px-10 py-14 flex gap-10">
        {/* Main */}
        <div className="flex-1 flex flex-col gap-10 min-w-0">

          {isLoading && (
            <div className="flex flex-col items-center justify-center py-32 gap-4">
              <div className="relative w-10 h-10">
                <div className="absolute inset-0 rounded-full border border-white/10" />
                <div className="absolute inset-0 rounded-full border-t border-[#0A84FF] animate-spin" />
              </div>
              <span className="text-[13px] text-white/30">Analyzing {ticker}…</span>
            </div>
          )}

          {analysis && !isLoading && (
            <>
              {/* Ticker header */}
              <div>
                <div className="flex items-baseline gap-4 mb-2 flex-wrap">
                  <span className="text-[40px] font-black tracking-tight">{info?.ticker}</span>
                  <span className="text-[20px] text-white/35 font-normal">{info?.name}</span>
                </div>
                <div className="flex items-center gap-5">
                  {info?.current_price != null && (
                    <span className="text-[28px] font-bold tabular-nums">${info.current_price.toFixed(2)}</span>
                  )}
                  {info?.price_change_pct != null && (
                    <span className="flex items-center gap-1 text-[15px] font-semibold tabular-nums" style={{ color: (info.price_change_pct >= 0) ? BULL : BEAR }}>
                      {info.price_change_pct >= 0 ? <ArrowUpRight className="h-4 w-4" /> : <ArrowDownRight className="h-4 w-4" />}
                      {info.price_change_pct >= 0 ? "+" : ""}{info.price_change_pct.toFixed(2)}%
                    </span>
                  )}
                  {info?.market_cap != null && (
                    <span className="text-[13px] text-white/25">
                      {info.market_cap >= 1e12 ? `$${(info.market_cap/1e12).toFixed(1)}T` :
                       info.market_cap >= 1e9  ? `$${(info.market_cap/1e9).toFixed(1)}B`  :
                       `$${(info.market_cap/1e6).toFixed(0)}M`}
                    </span>
                  )}
                </div>
              </div>

              {/* Stock details grid */}
              {info && (
                <div className="surface p-5">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-white/[0.05] rounded-xl overflow-hidden">
                    {[
                      { label: "Open",         value: info.open         != null ? `$${info.open.toFixed(2)}`        : "—" },
                      { label: "Day High",     value: info.day_high     != null ? `$${info.day_high.toFixed(2)}`    : "—" },
                      { label: "Day Low",      value: info.day_low      != null ? `$${info.day_low.toFixed(2)}`     : "—" },
                      { label: "Prev Close",   value: info.previous_close != null ? `$${info.previous_close.toFixed(2)}` : "—" },
                      { label: "Volume",       value: info.volume       != null ? fmtVol(info.volume)               : "—" },
                      { label: "Avg Volume",   value: info.avg_volume   != null ? fmtVol(info.avg_volume)           : "—" },
                      { label: "Market Cap",   value: info.market_cap   != null ? fmtCap(info.market_cap)           : "—" },
                      { label: "P/E Ratio",    value: info.pe_ratio     != null ? info.pe_ratio.toFixed(1)          : "—" },
                      { label: "EPS",          value: info.eps          != null ? `$${info.eps.toFixed(2)}`         : "—" },
                      { label: "Div Yield",    value: info.dividend_yield != null ? `${(info.dividend_yield * 100).toFixed(2)}%` : "—" },
                      { label: "52W High",     value: info.week_52_high != null ? `$${info.week_52_high.toFixed(2)}` : "—" },
                      { label: "52W Low",      value: info.week_52_low  != null ? `$${info.week_52_low.toFixed(2)}`  : "—" },
                    ].map((stat) => (
                      <div key={stat.label} className="bg-[#0A0A0A] px-4 py-3">
                        <p className="text-[10px] text-white/25 uppercase tracking-[0.08em] mb-1">{stat.label}</p>
                        <p className="text-[14px] font-semibold tabular-nums text-white/80">{stat.value}</p>
                      </div>
                    ))}
                  </div>
                  {(info.sector || info.exchange) && (
                    <div className="flex items-center gap-3 mt-4 pt-4 border-t border-white/[0.05]">
                      {info.exchange && <span className="chip text-[11px]" style={{ color: "rgba(255,255,255,0.4)", background: "rgba(255,255,255,0.06)" }}>{info.exchange}</span>}
                      {info.sector  && <span className="chip text-[11px]" style={{ color: "rgba(255,255,255,0.4)", background: "rgba(255,255,255,0.06)" }}>{info.sector}</span>}
                      {info.industry && <span className="text-[11px] text-white/20 truncate">{info.industry}</span>}
                    </div>
                  )}
                </div>
              )}

              {/* Verdict */}
              <div className="surface p-8">
                <div className="flex flex-col sm:flex-row sm:items-start gap-6">
                  <div className="flex-shrink-0">
                    <div className="text-[52px] font-black tracking-tight leading-none mb-4" style={{ color: predCol }}>
                      {pred}
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="h-[3px] w-28 rounded-full bg-white/[0.06] overflow-hidden">
                        <div className="h-full rounded-full transition-all duration-700" style={{ width: `${analysis.confidence_score}%`, backgroundColor: predCol }} />
                      </div>
                      <span className="text-[13px] font-semibold tabular-nums" style={{ color: predCol }}>
                        {analysis.confidence_score}%
                      </span>
                    </div>
                  </div>
                  <p className="text-[14px] text-white/50 leading-relaxed pt-1 flex-1">
                    {analysis.prediction_reason}
                  </p>
                </div>
              </div>

              {/* Charts row */}
              <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
                <div className="md:col-span-3 surface p-5">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-white/25 mb-4">Price &amp; Volume</p>
                  <PriceChart history={analysis.price_history} />
                  {info?.week_52_high != null && info?.week_52_low != null && info?.current_price != null && (
                    <WeekRange low={info.week_52_low} high={info.week_52_high} current={info.current_price} />
                  )}
                </div>
                <div className="md:col-span-2 surface p-5">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-white/25 mb-5">Sentiment</p>
                  <SentimentDonut {...analysis.sentiment} />
                  <p className="mt-5 pt-4 border-t border-white/[0.06] text-[11px] text-white/20">
                    {analysis.sentiment.total} posts analyzed
                  </p>
                </div>
              </div>

              {/* Evidence */}
              {analysis.evidence_posts.length > 0 && (
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-white/25 mb-4">
                    WSB Signals · {analysis.evidence_posts.length}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {analysis.evidence_posts.map((post) => {
                      const col = sc(post.sentiment);
                      const label = post.sentiment.toLowerCase() === "negitive" ? "Bearish" :
                        post.sentiment.toLowerCase() === "positive" ? "Bullish" :
                        post.sentiment.toLowerCase() === "bullish"  ? "Bullish" :
                        post.sentiment.toLowerCase() === "bearish"  ? "Bearish" : "Neutral";
                      return (
                        <div key={post.post_id} className="surface surface-hover p-4 group">
                          <div className="flex items-center justify-between mb-3">
                            <span className="chip text-[11px]" style={{ color: col, background: `${col}18` }}>{label}</span>
                            <span className="text-[11px] text-white/20">↑ {post.score || 0}</span>
                          </div>
                          <p className="text-[13px] text-white/65 leading-snug line-clamp-2 mb-4">{post.title}</p>
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] text-white/20">
                              {post.date_utc ? new Date(post.date_utc).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : ""}
                            </span>
                            {post.url && (
                              <a href={post.url} target="_blank" rel="noreferrer"
                                className="flex items-center gap-1 text-[11px] font-medium text-[#0A84FF] hover:opacity-70 transition-opacity">
                                View <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Sidebar — trending */}
        <TrendingSidebar onSelect={(t) => { window.dispatchEvent(new CustomEvent("analyze", { detail: t })); }} />
      </div>
    </div>
  );
}

function TrendingSidebar({ onSelect }: { onSelect: (t: string) => void }) {
  const { data: trending } = useGetTrendingStocks();
  return (
    <div className="w-[180px] flex-shrink-0 hidden xl:block pt-1">
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-white/20 mb-4">Trending</p>
      <div className="flex flex-col gap-0.5">
        {trending?.slice(0, 12).map((s) => {
          const col = sc(s.dominant_sentiment);
          const up  = (s.price_change_pct ?? 0) >= 0;
          return (
            <button key={s.ticker} onClick={() => onSelect(s.ticker)}
              className="group flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-white/[0.04] transition-all duration-150">
              <div className="flex items-center gap-2">
                <div className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: col }} />
                <span className="text-[13px] font-semibold text-white/55 group-hover:text-white/80 transition-colors">{s.ticker}</span>
              </div>
              {s.price_change_pct != null && (
                <span className="text-[11px] font-medium tabular-nums" style={{ color: up ? BULL : BEAR }}>
                  {up ? "+" : ""}{s.price_change_pct.toFixed(1)}%
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ─── Root ─────────────────────────────────────────────────────────────────────
export default function Home() {
  const [ticker, setTicker] = useState<string | null>(null);

  // Allow sidebar / other components to trigger analysis via event
  useEffect(() => {
    const h = (e: Event) => setTicker((e as CustomEvent).detail as string);
    window.addEventListener("analyze", h);
    return () => window.removeEventListener("analyze", h);
  }, []);

  if (ticker) {
    return <ResultsPage ticker={ticker} onBack={() => setTicker(null)} />;
  }
  return <HomePage onSubmit={(t) => setTicker(t)} />;
}
