import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { api } from "../../lib/api.ts";
import { useToast } from "../../contexts/ToastContext.tsx";
import { Card, CardHeader, CardTitle, Badge, Button, Spinner, Input, Select } from "../ui/index.ts";
import { formatRelative } from "../../lib/format.ts";

interface Run {
  id: string;
  type: string;
  status: string;
  prompt: string;
  cwd: string;
  session_id: string;
  result: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
  duration: number | null;
}

interface RunsResponse {
  runs: Run[];
  total: number;
}

interface RunDetail extends Run {
  callback_url: string | null;
  events: { id: number; eventType: string; payload: any; createdAt: string }[];
}

interface Stats {
  totalRuns: number;
  completed: number;
  failed: number;
  running: number;
  queued: number;
  successRate: number;
  avgDuration: number;
  dailyStats: { date: string; total: number; completed: number; failed: number; avgDuration: number }[];
  topErrors: { error: string; count: number }[];
  byProject: { project: string; total: number; completed: number; failed: number }[];
  byType: { type: string; total: number; avgDuration: number }[];
}

type Tab = "runs" | "health";

const statusVariant = (s: string) => {
  switch (s) {
    case "completed": return "success" as const;
    case "failed": return "danger" as const;
    case "running": return "warning" as const;
    default: return "default" as const;
  }
};

function formatDuration(seconds: number | null): string {
  if (seconds == null) return "--";
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  if (mins < 60) return `${mins}m ${secs}s`;
  const hours = Math.floor(mins / 60);
  return `${hours}h ${mins % 60}m`;
}

export function RunsPage() {
  const [activeTab, setActiveTab] = useState<Tab>("runs");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<RunDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const { toast } = useToast();

  const queryParams = [
    statusFilter && `status=${statusFilter}`,
    search && `search=${encodeURIComponent(search)}`,
  ].filter(Boolean).join("&");
  const runsPath = `/runs${queryParams ? `?${queryParams}` : ""}`;

  const { data: runsData, loading: runsLoading, refetch } = useApi<RunsResponse>(runsPath, 5000);
  const { data: stats, loading: statsLoading } = useApi<Stats>("/runs/stats", 10000);

  const toggleExpand = async (id: string) => {
    if (expandedId === id) {
      setExpandedId(null);
      setDetail(null);
      return;
    }
    setExpandedId(id);
    setLoadingDetail(true);
    try {
      const res = await api<RunDetail>(`/runs/${id}`);
      setDetail(res);
    } catch {
      toast("Failed to load run details", "error");
    } finally {
      setLoadingDetail(false);
    }
  };

  const cancelRun = async (id: string) => {
    try {
      await api(`/runs/${id}/cancel`, { method: "POST" });
      toast("Cancel requested", "success");
      refetch();
    } catch {
      toast("Failed to cancel run", "error");
    }
  };

  const retryRun = async (id: string) => {
    try {
      const res = await api<{ id: string }>(`/tasks/${id}/retry`, { method: "POST" });
      toast("Retry submitted", "success");
      refetch();
    } catch {
      toast("Failed to retry run", "error");
    }
  };

  const tabs: { key: Tab; label: string }[] = [
    { key: "runs", label: "Runs" },
    { key: "health", label: "Health" },
  ];

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex items-center gap-4 border-b border-border">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setActiveTab(t.key)}
            className={`pb-2 px-1 text-sm font-medium transition-colors cursor-pointer ${
              activeTab === t.key
                ? "border-b-2 border-blue text-blue"
                : "text-fg-dim hover:text-fg"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === "runs" ? (
        <RunsTab
          stats={stats}
          statsLoading={statsLoading}
          runsData={runsData}
          runsLoading={runsLoading}
          statusFilter={statusFilter}
          setStatusFilter={setStatusFilter}
          search={search}
          setSearch={setSearch}
          refetch={refetch}
          expandedId={expandedId}
          toggleExpand={toggleExpand}
          detail={detail}
          loadingDetail={loadingDetail}
          cancelRun={cancelRun}
          retryRun={retryRun}
        />
      ) : (
        <HealthTab stats={stats} statsLoading={statsLoading} />
      )}
    </div>
  );
}

function RunsTab({
  stats,
  statsLoading,
  runsData,
  runsLoading,
  statusFilter,
  setStatusFilter,
  search,
  setSearch,
  refetch,
  expandedId,
  toggleExpand,
  detail,
  loadingDetail,
  cancelRun,
}: {
  stats: Stats | null;
  statsLoading: boolean;
  runsData: RunsResponse | null;
  runsLoading: boolean;
  statusFilter: string;
  setStatusFilter: (v: string) => void;
  search: string;
  setSearch: (v: string) => void;
  refetch: () => void;
  expandedId: string | null;
  toggleExpand: (id: string) => void;
  detail: RunDetail | null;
  loadingDetail: boolean;
  cancelRun: (id: string) => void;
  retryRun: (id: string) => void;
}) {
  return (
    <>
      {/* Stats summary */}
      {statsLoading ? (
        <Spinner />
      ) : stats ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Card>
            <p className="text-2xl font-bold text-fg">{stats.totalRuns}</p>
            <p className="text-xs text-fg-dim">Total Runs</p>
          </Card>
          <Card>
            <p className="text-2xl font-bold text-fg">
              {stats.successRate}%
              <Badge variant={stats.successRate >= 90 ? "success" : stats.successRate >= 70 ? "warning" : "danger"} className="ml-2 text-xs">
                {stats.successRate >= 90 ? "healthy" : stats.successRate >= 70 ? "degraded" : "poor"}
              </Badge>
            </p>
            <p className="text-xs text-fg-dim">Success Rate</p>
          </Card>
          <Card>
            <p className="text-2xl font-bold text-fg">{formatDuration(stats.avgDuration)}</p>
            <p className="text-xs text-fg-dim">Avg Duration</p>
          </Card>
          <Card>
            <p className="text-2xl font-bold text-fg flex items-center gap-2">
              {stats.running}
              {stats.running > 0 && (
                <span className="relative flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-green" />
                </span>
              )}
            </p>
            <p className="text-xs text-fg-dim">Running</p>
          </Card>
        </div>
      ) : null}

      {/* Filters */}
      <div className="flex items-center gap-3">
        <Select
          className="w-40"
          value={statusFilter}
          onChange={(e: any) => setStatusFilter(e.target.value)}
        >
          <option value="">All statuses</option>
          <option value="queued">Queued</option>
          <option value="running">Running</option>
          <option value="completed">Completed</option>
          <option value="failed">Failed</option>
        </Select>
        <Input
          className="flex-1"
          placeholder="Search prompts..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Button variant="secondary" size="sm" onClick={() => refetch()}>
          Refresh
        </Button>
      </div>

      {/* Runs list */}
      {runsLoading && !runsData ? (
        <Spinner />
      ) : (
        <Card padding={false}>
          <div className="divide-y divide-border">
            {runsData?.runs.length ? (
              runsData.runs.map((run) => (
                <div key={run.id}>
                  <button
                    onClick={() => toggleExpand(run.id)}
                    className="w-full flex items-center gap-3 p-3 hover:bg-bg-highlight transition-colors text-left cursor-pointer"
                  >
                    <Badge variant={statusVariant(run.status)}>{run.status}</Badge>
                    <Badge variant="info">{run.type}</Badge>
                    <span className="flex-1 text-sm text-fg truncate">
                      {run.prompt?.length > 80 ? run.prompt.slice(0, 80) + "..." : run.prompt}
                    </span>
                    <span className="text-xs text-fg-dim whitespace-nowrap">
                      {formatDuration(run.duration)}
                    </span>
                    <span className="text-xs text-fg-dim whitespace-nowrap">
                      {formatRelative(run.created_at)}
                    </span>
                  </button>

                  {expandedId === run.id && (
                    <div className="bg-bg-dark rounded p-3 mx-3 mb-3 space-y-3">
                      {loadingDetail ? (
                        <Spinner size="sm" />
                      ) : detail ? (
                        <>
                          <div>
                            <p className="text-xs text-fg-dim mb-1">Prompt</p>
                            <pre className="text-sm text-fg whitespace-pre-wrap font-mono bg-bg rounded p-2 border border-border">
                              {detail.prompt}
                            </pre>
                          </div>

                          {detail.result && (
                            <div>
                              <p className="text-xs text-fg-dim mb-1">Result</p>
                              <pre className="text-sm text-fg whitespace-pre-wrap font-mono bg-bg rounded p-2 border border-border max-h-60 overflow-auto">
                                {detail.result}
                              </pre>
                            </div>
                          )}

                          {detail.error && (
                            <div>
                              <p className="text-xs text-red mb-1">Error</p>
                              <pre className="text-sm text-red whitespace-pre-wrap font-mono bg-red/5 rounded p-2 border border-red/20 max-h-60 overflow-auto">
                                {detail.error}
                              </pre>
                            </div>
                          )}

                          {detail.events.length > 0 && (
                            <div>
                              <p className="text-xs text-fg-dim mb-1">Timeline</p>
                              <div className="space-y-1">
                                {detail.events.map((ev) => (
                                  <div key={ev.id} className="flex items-start gap-2 text-xs">
                                    <span className="text-fg-dark whitespace-nowrap">
                                      {formatRelative(ev.createdAt)}
                                    </span>
                                    <Badge variant="default">{ev.eventType}</Badge>
                                    {ev.payload && (
                                      <span className="text-fg-dim truncate">
                                        {JSON.stringify(ev.payload).slice(0, 100)}
                                      </span>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          <div className="flex items-center gap-2">
                            {run.status === "running" && (
                              <Button variant="danger" size="sm" onClick={() => cancelRun(run.id)}>
                                Cancel Run
                              </Button>
                            )}
                            {run.status === "failed" && (
                              <Button variant="primary" size="sm" onClick={() => retryRun(run.id)}>
                                Retry
                              </Button>
                            )}
                          </div>
                        </>
                      ) : null}
                    </div>
                  )}
                </div>
              ))
            ) : (
              <p className="p-4 text-sm text-fg-dim">No runs found</p>
            )}
          </div>
          {runsData && runsData.total > runsData.runs.length && (
            <div className="p-3 text-center text-xs text-fg-dim border-t border-border">
              Showing {runsData.runs.length} of {runsData.total} runs
            </div>
          )}
        </Card>
      )}
    </>
  );
}

function HealthTab({ stats, statsLoading }: { stats: Stats | null; statsLoading: boolean }) {
  if (statsLoading) return <Spinner />;
  if (!stats) return <p className="text-sm text-fg-dim">No stats available</p>;

  const maxDaily = Math.max(...stats.dailyStats.map((d) => d.total), 1);
  const maxProject = Math.max(...stats.byProject.map((p) => p.total), 1);

  const recentFailures = stats.topErrors.slice(0, 10);

  return (
    <div className="space-y-6">
      {/* Success rate */}
      <Card>
        <CardHeader>
          <CardTitle>Success Rate</CardTitle>
        </CardHeader>
        <div className="flex items-baseline gap-3">
          <span className="text-4xl font-bold text-fg">{stats.successRate}%</span>
          <Badge variant={stats.successRate >= 90 ? "success" : stats.successRate >= 70 ? "warning" : "danger"}>
            {stats.completed + stats.failed} finished
          </Badge>
        </div>
        <div className="mt-2 flex gap-4 text-xs text-fg-dim">
          <span><span className="text-green">{stats.completed}</span> completed</span>
          <span><span className="text-red">{stats.failed}</span> failed</span>
          <span><span className="text-orange">{stats.running}</span> running</span>
          <span><span className="text-fg-dim">{stats.queued}</span> queued</span>
        </div>
      </Card>

      {/* Daily activity */}
      <Card>
        <CardHeader>
          <CardTitle>Daily Activity (30 days)</CardTitle>
        </CardHeader>
        <div className="flex items-end gap-1 h-40">
          {stats.dailyStats.map((day) => {
            const completedPct = (day.completed / maxDaily) * 100;
            const failedPct = (day.failed / maxDaily) * 100;
            return (
              <div
                key={day.date}
                className="flex-1 flex flex-col justify-end h-full group relative"
                title={`${day.date}: ${day.total} total, ${day.completed} ok, ${day.failed} fail`}
              >
                {day.failed > 0 && (
                  <div
                    className="w-full bg-red rounded-t"
                    style={{ height: `${failedPct}%` }}
                  />
                )}
                {day.completed > 0 && (
                  <div
                    className={`w-full bg-green ${day.failed === 0 ? "rounded-t" : ""}`}
                    style={{ height: `${completedPct}%` }}
                  />
                )}
              </div>
            );
          })}
        </div>
        <div className="flex justify-between text-xs text-fg-dark mt-1">
          <span>{stats.dailyStats[0]?.date?.slice(5)}</span>
          <span>{stats.dailyStats[stats.dailyStats.length - 1]?.date?.slice(5)}</span>
        </div>
      </Card>

      {/* Top errors */}
      {recentFailures.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Top Errors</CardTitle>
          </CardHeader>
          <div className="space-y-2">
            {recentFailures.map((err, i) => (
              <div key={i} className="flex items-start gap-2">
                <Badge variant="danger">{err.count}</Badge>
                <span className="text-sm text-fg-dim font-mono truncate">{err.error}</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* By project */}
      {stats.byProject.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Tasks by Project</CardTitle>
          </CardHeader>
          <div className="space-y-2">
            {stats.byProject.map((proj) => (
              <div key={proj.project} className="space-y-1">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-fg">{proj.project}</span>
                  <span className="text-xs text-fg-dim">{proj.total} runs</span>
                </div>
                <div className="h-2 bg-bg-dark rounded-full overflow-hidden flex">
                  <div
                    className="bg-green h-full"
                    style={{ width: `${(proj.completed / maxProject) * 100}%` }}
                  />
                  <div
                    className="bg-red h-full"
                    style={{ width: `${(proj.failed / maxProject) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* By type */}
      {stats.byType.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Tasks by Type</CardTitle>
          </CardHeader>
          <div className="space-y-1">
            {stats.byType.map((t) => (
              <div key={t.type} className="flex items-center justify-between p-2 rounded hover:bg-bg-highlight">
                <div className="flex items-center gap-2">
                  <Badge variant="info">{t.type}</Badge>
                  <span className="text-xs text-fg-dim">{t.total} runs</span>
                </div>
                <span className="text-xs text-fg-dim">avg {formatDuration(t.avgDuration)}</span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
