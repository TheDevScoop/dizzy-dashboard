import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { api } from "../../lib/api.ts";
import { useToast } from "../../contexts/ToastContext.tsx";
import { Card, CardHeader, CardTitle, Badge, Button, Input, Spinner, Modal } from "../ui/index.ts";

type Tab = "usage" | "costs" | "budgets";

interface UsagePoint {
  date: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

interface CostEntry {
  project: string;
  inputTokens: number;
  outputTokens: number;
  estimatedCost: number;
}

interface BudgetEntry {
  project: string;
  dailyUsed: number;
  dailyLimit: number;
  monthlyUsed: number;
  monthlyLimit: number;
}

interface TopTask {
  taskId: string;
  project: string;
  prompt: string | null;
  inputTokens: number;
  outputTokens: number;
  createdAt: string;
}

export function AnalyticsPage() {
  const [activeTab, setActiveTab] = useState<Tab>("usage");
  const { toast } = useToast();

  // Data fetching
  const { data: usageData, loading: usageLoading } = useApi<{ data: UsagePoint[] }>("/analytics/usage?days=30", 30000);
  const { data: costsData, loading: costsLoading } = useApi<{ costs: CostEntry[] }>("/analytics/costs", 30000);
  const { data: budgetsData, loading: budgetsLoading, refetch: refetchBudgets } = useApi<BudgetEntry[]>("/analytics/budgets", 30000);
  const { data: topTasksData } = useApi<{ tasks: TopTask[] }>("/analytics/top-tasks", 30000);

  // Budget modal state
  const [budgetModal, setBudgetModal] = useState(false);
  const [budgetProject, setBudgetProject] = useState("");
  const [dailyLimit, setDailyLimit] = useState("");
  const [monthlyLimit, setMonthlyLimit] = useState("");
  const [saving, setSaving] = useState(false);

  const openBudgetModal = (project: string, currentDaily: number, currentMonthly: number) => {
    setBudgetProject(project);
    setDailyLimit(currentDaily > 0 ? String(currentDaily) : "");
    setMonthlyLimit(currentMonthly > 0 ? String(currentMonthly) : "");
    setBudgetModal(true);
  };

  const saveBudget = async () => {
    setSaving(true);
    try {
      await api(`/analytics/budgets/${budgetProject}`, {
        method: "PUT",
        body: JSON.stringify({
          dailyLimit: Number(dailyLimit) || 0,
          monthlyLimit: Number(monthlyLimit) || 0,
        }),
      });
      toast("Budget updated", "success");
      setBudgetModal(false);
      refetchBudgets();
    } catch (err: any) {
      toast(err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  // Derived values
  const usage = usageData?.data ?? [];
  const maxTokens = Math.max(1, ...usage.map((d) => d.totalTokens));
  const monthlyTokens = usage.reduce((sum, d) => sum + d.totalTokens, 0);

  const costs = costsData?.costs ?? [];
  const totalCost = costs.reduce((sum, c) => sum + c.estimatedCost, 0);

  const budgets = budgetsData ?? [];
  const topTasks = topTasksData?.tasks ?? [];

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header with tabs */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-bold text-fg">Analytics</h2>
          <div className="flex items-center gap-1">
            {(["usage", "costs", "budgets"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setActiveTab(t)}
                className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${
                  activeTab === t
                    ? "border-blue/60 bg-blue/10 text-blue"
                    : "border-border text-fg-dim hover:border-blue/30 hover:text-fg"
                }`}
              >
                {t.charAt(0).toUpperCase() + t.slice(1)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Usage tab */}
      {activeTab === "usage" && (
        <>
          {usageLoading ? (
            <Spinner />
          ) : (
            <div className="space-y-4">
              {/* Total tokens card */}
              <Card>
                <div className="text-center p-4">
                  <div className="text-2xl font-bold text-fg">{monthlyTokens.toLocaleString()}</div>
                  <div className="text-xs text-fg-dim">Total tokens this month</div>
                </div>
              </Card>

              {/* Bar chart */}
              <Card>
                <CardHeader>
                  <CardTitle>Daily Token Usage (Last 30 Days)</CardTitle>
                </CardHeader>
                {usage.length === 0 ? (
                  <p className="text-xs text-fg-dim p-4">No usage data yet.</p>
                ) : (
                  <>
                    <div className="flex items-end gap-1 h-40 px-4 pb-2">
                      {usage.map((d) => (
                        <div
                          key={d.date}
                          className="flex-1 flex flex-col justify-end"
                          title={`${d.date}: ${d.totalTokens.toLocaleString()} tokens`}
                        >
                          <div
                            className="bg-cyan rounded-t"
                            style={{ height: `${(d.inputTokens / maxTokens) * 100}%` }}
                          />
                          <div
                            className="bg-magenta rounded-b"
                            style={{ height: `${(d.outputTokens / maxTokens) * 100}%` }}
                          />
                        </div>
                      ))}
                    </div>
                    {/* Legend */}
                    <div className="flex items-center gap-4 px-4 pb-3 text-xs text-fg-dim">
                      <span className="flex items-center gap-1">
                        <span className="w-3 h-3 rounded bg-cyan inline-block" /> Input
                      </span>
                      <span className="flex items-center gap-1">
                        <span className="w-3 h-3 rounded bg-magenta inline-block" /> Output
                      </span>
                    </div>
                  </>
                )}
              </Card>
            </div>
          )}
        </>
      )}

      {/* Costs tab */}
      {activeTab === "costs" && (
        <>
          {costsLoading ? (
            <Spinner />
          ) : (
            <div className="space-y-4">
              {/* Total cost card */}
              <Card>
                <div className="text-center p-4">
                  <div className="text-2xl font-bold text-fg">${totalCost.toFixed(4)}</div>
                  <div className="text-xs text-fg-dim">Estimated cost this month</div>
                </div>
              </Card>

              {/* Cost breakdown by project */}
              {costs.length === 0 ? (
                <Card>
                  <p className="text-xs text-fg-dim p-4">No cost data this month.</p>
                </Card>
              ) : (
                <div className="grid grid-cols-2 gap-4">
                  {costs.map((c) => (
                    <Card key={c.project}>
                      <CardHeader>
                        <CardTitle>{c.project}</CardTitle>
                        <Badge variant="info">${c.estimatedCost.toFixed(4)}</Badge>
                      </CardHeader>
                      <div className="flex items-center gap-4 text-xs text-fg-dim mt-2">
                        <span>Input: {c.inputTokens.toLocaleString()}</span>
                        <span>Output: {c.outputTokens.toLocaleString()}</span>
                        <span>Total: {(c.inputTokens + c.outputTokens).toLocaleString()}</span>
                      </div>
                    </Card>
                  ))}
                </div>
              )}

              {/* Top expensive tasks */}
              {topTasks.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle>Top Expensive Tasks</CardTitle>
                  </CardHeader>
                  <div className="space-y-2 mt-2">
                    {topTasks.map((t) => (
                      <div
                        key={t.taskId}
                        className="flex items-center justify-between text-xs border-b border-border pb-2 last:border-0"
                      >
                        <div className="flex-1 min-w-0">
                          <span className="text-fg-dim font-mono truncate block">
                            {t.prompt ?? t.taskId}
                          </span>
                          <span className="text-fg-dark">
                            {t.project} &middot; {new Date(t.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                        <div className="text-right shrink-0 ml-4">
                          <div className="text-fg">{(t.inputTokens + t.outputTokens).toLocaleString()} tokens</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>
              )}
            </div>
          )}
        </>
      )}

      {/* Budgets tab */}
      {activeTab === "budgets" && (
        <>
          {budgetsLoading ? (
            <Spinner />
          ) : budgets.length === 0 ? (
            <Card>
              <div className="text-center p-6">
                <p className="text-sm text-fg-dim mb-3">No budgets configured</p>
                <p className="text-xs text-fg-dark">
                  Set daily or monthly token limits per project to control spending.
                </p>
              </div>
            </Card>
          ) : (
            <div className="space-y-4">
              {budgets.map((b) => {
                const dailyPct = b.dailyLimit > 0 ? Math.min(100, (b.dailyUsed / b.dailyLimit) * 100) : 0;
                const monthlyPct = b.monthlyLimit > 0 ? Math.min(100, (b.monthlyUsed / b.monthlyLimit) * 100) : 0;
                const maxPct = Math.max(dailyPct, monthlyPct);

                return (
                  <Card key={b.project}>
                    <CardHeader>
                      <CardTitle>{b.project}</CardTitle>
                      <div className="flex items-center gap-2">
                        {maxPct > 90 ? (
                          <Badge variant="danger">{Math.round(maxPct)}%</Badge>
                        ) : maxPct > 75 ? (
                          <Badge variant="warning">{Math.round(maxPct)}%</Badge>
                        ) : maxPct > 0 ? (
                          <Badge variant="success">{Math.round(maxPct)}%</Badge>
                        ) : null}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => openBudgetModal(b.project, b.dailyLimit, b.monthlyLimit)}
                        >
                          Set Budget
                        </Button>
                      </div>
                    </CardHeader>

                    <div className="space-y-3 mt-3">
                      {/* Daily budget */}
                      <div>
                        <div className="flex justify-between text-xs text-fg-dim mb-1">
                          <span>Daily</span>
                          <span>
                            {b.dailyUsed.toLocaleString()}
                            {b.dailyLimit > 0 ? ` / ${b.dailyLimit.toLocaleString()}` : " (unlimited)"}
                          </span>
                        </div>
                        {b.dailyLimit > 0 && (
                          <div className="h-2 rounded bg-bg-dark">
                            <div
                              className="h-2 rounded"
                              style={{
                                width: `${dailyPct}%`,
                                backgroundColor:
                                  dailyPct > 90 ? "#ef4444" : dailyPct > 75 ? "#f97316" : "#22c55e",
                              }}
                            />
                          </div>
                        )}
                      </div>

                      {/* Monthly budget */}
                      <div>
                        <div className="flex justify-between text-xs text-fg-dim mb-1">
                          <span>Monthly</span>
                          <span>
                            {b.monthlyUsed.toLocaleString()}
                            {b.monthlyLimit > 0 ? ` / ${b.monthlyLimit.toLocaleString()}` : " (unlimited)"}
                          </span>
                        </div>
                        {b.monthlyLimit > 0 && (
                          <div className="h-2 rounded bg-bg-dark">
                            <div
                              className="h-2 rounded"
                              style={{
                                width: `${monthlyPct}%`,
                                backgroundColor:
                                  monthlyPct > 90 ? "#ef4444" : monthlyPct > 75 ? "#f97316" : "#22c55e",
                              }}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Set Budget Modal */}
      <Modal open={budgetModal} onClose={() => setBudgetModal(false)} title={`Set Budget — ${budgetProject}`} size="sm">
        <div className="space-y-4">
          <div>
            <label className="block text-xs text-fg-dim mb-1">Daily token limit (0 = unlimited)</label>
            <Input
              type="number"
              placeholder="0"
              value={dailyLimit}
              onChange={(e) => setDailyLimit(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs text-fg-dim mb-1">Monthly token limit (0 = unlimited)</label>
            <Input
              type="number"
              placeholder="0"
              value={monthlyLimit}
              onChange={(e) => setMonthlyLimit(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setBudgetModal(false)}>
              Cancel
            </Button>
            <Button onClick={saveBudget} disabled={saving}>
              {saving ? "Saving..." : "Save"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
