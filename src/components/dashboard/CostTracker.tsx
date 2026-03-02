import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { Card, CardHeader, CardTitle, Badge } from "../ui/index.ts";

interface DailyStats {
  date: string;
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  cost: number;
}

interface ModelStats {
  model: string;
  inputTokens: number;
  outputTokens: number;
  cost: number;
  sessions: number;
}

interface UsageData {
  totals: {
    inputTokens: number;
    outputTokens: number;
    cacheWriteTokens: number;
    cacheReadTokens: number;
    cost: number;
    sessions: number;
    messages: number;
  };
  daily: DailyStats[];
  byModel: ModelStats[];
  lastUpdated: string;
}

function fmt(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function fmtCost(n: number): string {
  if (n < 0.01) return `$${n.toFixed(4)}`;
  if (n < 1) return `$${n.toFixed(3)}`;
  return `$${n.toFixed(2)}`;
}

function shortDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function shortModel(model: string): string {
  return model
    .replace("claude-", "")
    .replace("-20", " ")
    .replace("sonnet", "son")
    .replace("opus", "opus")
    .replace("haiku", "haiku");
}

function BarChart({ data }: { data: DailyStats[] }) {
  const maxCost = Math.max(...data.map((d) => d.cost), 0.001);
  const W = 100 / data.length;

  return (
    <div className="relative h-24">
      <svg viewBox={`0 0 ${data.length * 32} 96`} className="w-full h-full" preserveAspectRatio="none">
        <defs>
          <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#7aa2f7" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#7aa2f7" stopOpacity="0.3" />
          </linearGradient>
          <linearGradient id="barGradHover" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#7dcfff" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#7dcfff" stopOpacity="0.4" />
          </linearGradient>
        </defs>
        {data.map((d, i) => {
          const barH = (d.cost / maxCost) * 80;
          const x = i * 32 + 2;
          const y = 90 - barH;
          return (
            <g key={d.date}>
              <rect
                x={x}
                y={y}
                width={28}
                height={barH}
                rx={3}
                fill="url(#barGrad)"
                className="hover:fill-cyan transition-colors cursor-default"
              />
              {d.cost > 0 && barH > 16 && (
                <text x={x + 14} y={y + 12} textAnchor="middle" fontSize="8" fill="#c0caf5" opacity="0.8">
                  {fmtCost(d.cost).replace("$", "")}
                </text>
              )}
            </g>
          );
        })}
        {/* Baseline */}
        <line x1="0" y1="91" x2={data.length * 32} y2="91" stroke="#3b4261" strokeWidth="1" />
      </svg>
      {/* Date labels */}
      <div className="flex justify-between mt-1 px-0.5">
        {data.map((d) => (
          <span key={d.date} className="text-[9px] text-fg-dark" style={{ width: `${W}%`, textAlign: "center" }}>
            {shortDate(d.date)}
          </span>
        ))}
      </div>
    </div>
  );
}

interface ProjectUsage {
  project: string;
  inputTokens: number;
  outputTokens: number;
  cost: number;
  sessions: number;
  messages: number;
}

export function CostTracker() {
  const [days, setDays] = useState(7);
  const { data, loading } = useApi<UsageData>(`/usage?days=${days}`, 60_000);
  const { data: byProject } = useApi<ProjectUsage[]>(`/usage/by-project?days=${days}`, 60_000);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Token Usage &amp; Cost</CardTitle>
        <div className="flex items-center gap-1">
          {[7, 14, 30].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={`text-[10px] px-2 py-0.5 rounded border transition-colors ${
                days === d
                  ? "border-blue/60 bg-blue/10 text-blue"
                  : "border-border text-fg-dim hover:border-blue/40 hover:text-fg"
              }`}
            >
              {d}d
            </button>
          ))}
        </div>
      </CardHeader>

      {loading && !data ? (
        <div className="h-40 flex items-center justify-center text-fg-dim text-xs">
          Scanning sessions…
        </div>
      ) : data ? (
        <div className="space-y-4">
          {/* Stat row */}
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-bg-dark rounded-lg p-3 border border-border">
              <p className="text-[10px] text-fg-dim mb-0.5">Total Cost</p>
              <p className="text-lg font-bold text-green">{fmtCost(data.totals.cost)}</p>
              <p className="text-[10px] text-fg-dark mt-0.5">{data.totals.sessions} sessions</p>
            </div>
            <div className="bg-bg-dark rounded-lg p-3 border border-border">
              <p className="text-[10px] text-fg-dim mb-0.5">Input Tokens</p>
              <p className="text-lg font-bold text-blue">{fmt(data.totals.inputTokens)}</p>
              <p className="text-[10px] text-fg-dark mt-0.5">
                cache↑ {fmt(data.totals.cacheWriteTokens)}
              </p>
            </div>
            <div className="bg-bg-dark rounded-lg p-3 border border-border">
              <p className="text-[10px] text-fg-dim mb-0.5">Output Tokens</p>
              <p className="text-lg font-bold text-magenta">{fmt(data.totals.outputTokens)}</p>
              <p className="text-[10px] text-fg-dark mt-0.5">
                cache↓ {fmt(data.totals.cacheReadTokens)}
              </p>
            </div>
          </div>

          {/* Bar chart */}
          <div>
            <p className="text-[10px] text-fg-dim mb-2">Daily spend ({days}d)</p>
            <BarChart data={data.daily} />
          </div>

          {/* Model breakdown */}
          {data.byModel.length > 0 && (
            <div>
              <p className="text-[10px] text-fg-dim mb-2">By model</p>
              <div className="space-y-1.5">
                {data.byModel.map((m) => {
                  const pct = data.totals.cost > 0 ? (m.cost / data.totals.cost) * 100 : 0;
                  return (
                    <div key={m.model}>
                      <div className="flex items-center justify-between mb-0.5">
                        <span className="text-[10px] text-fg">{shortModel(m.model)}</span>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-fg-dim">{m.sessions} sess</span>
                          <span className="text-[10px] font-medium text-green">{fmtCost(m.cost)}</span>
                        </div>
                      </div>
                      <div className="h-1 bg-bg-dark rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue/60 rounded-full transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Per-project breakdown */}
          {byProject && byProject.length > 0 && (
            <div>
              <p className="text-[10px] text-fg-dim mb-2">By project</p>
              <div className="space-y-1.5">
                {byProject.map((p) => {
                  const pct = data.totals.cost > 0 ? (p.cost / data.totals.cost) * 100 : 0;
                  const name = p.project.split("/").filter(Boolean).pop() || p.project;
                  return (
                    <div key={p.project}>
                      <div className="flex items-center justify-between mb-0.5">
                        <span className="text-[10px] text-fg truncate max-w-[200px]">{name}</span>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-fg-dim">{p.sessions} sess</span>
                          <span className="text-[10px] text-fg-dim">{fmt(p.inputTokens + p.outputTokens)} tok</span>
                          <span className="text-[10px] font-medium text-green">{fmtCost(p.cost)}</span>
                        </div>
                      </div>
                      <div className="h-1 bg-bg-dark rounded-full overflow-hidden">
                        <div
                          className="h-full bg-magenta/60 rounded-full transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {data.byModel.length === 0 && (
            <p className="text-xs text-fg-dim text-center py-2">
              No session data found in this window
            </p>
          )}
        </div>
      ) : null}
    </Card>
  );
}
