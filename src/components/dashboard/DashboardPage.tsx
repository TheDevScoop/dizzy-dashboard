import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useApi } from "../../hooks/useApi.ts";
import { useChat } from "../../contexts/ChatContext.tsx";
import { Card, CardHeader, CardTitle, Badge, StatusDot, Button } from "../ui/index.ts";
import { formatBytes } from "../../lib/format.ts";
import { api } from "../../lib/api.ts";
import { useConfirm } from "../../contexts/ConfirmContext.tsx";
import { CostTracker } from "./CostTracker.tsx";
import { GitPanel } from "./GitPanel.tsx";
import { FileExplorer } from "./FileExplorer.tsx";
import { EmbeddedTerminal } from "./EmbeddedTerminal.tsx";
import { HealthGauges } from "./HealthGauges.tsx";
import { ContextWindowViz } from "./ContextWindowViz.tsx";

interface PM2Process {
  name: string;
  pid: number;
  status: string;
  cpu: number;
  memory: number;
  restarts: number;
}

type DashTab = "overview" | "cost" | "git" | "files" | "terminal";

const TABS: { id: DashTab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "cost", label: "Cost & Tokens" },
  { id: "git", label: "Git" },
  { id: "files", label: "Files" },
  { id: "terminal", label: "Terminal" },
];

export function DashboardPage() {
  const { data: pm2, refetch: refetchPm2 } = useApi<PM2Process[]>("/system/pm2", 10000);
  const { terminals, activeId, switchTerminal, streamingCount } = useChat();
  const navigate = useNavigate();
  const [pm2Loading, setPm2Loading] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DashTab>("overview");
  const confirm = useConfirm();

  // Listen for command palette dash-tab events
  useEffect(() => {
    const handler = (e: CustomEvent<string>) => {
      setActiveTab(e.detail as DashTab);
    };
    document.addEventListener("dash-tab", handler as EventListener);
    return () => document.removeEventListener("dash-tab", handler as EventListener);
  }, []);

  const goToTerminal = (id: string) => {
    switchTerminal(id);
    navigate("/chat");
  };

  const lastMessage = (t: typeof terminals[0]) => {
    const msgs = t.messages.filter((m) => m.role === "assistant" || m.role === "user");
    const last = msgs[msgs.length - 1];
    if (!last) return null;
    if (typeof last.content === "string") return last.content;
    const textBlock = last.content.find((b) => b.type === "text");
    if (textBlock && textBlock.type === "text") return textBlock.text;
    const toolBlock = last.content.find((b) => b.type === "tool_use");
    if (toolBlock && toolBlock.type === "tool_use") return `Using ${toolBlock.name}...`;
    return "...";
  };

  return (
    <div className="space-y-4 max-w-6xl">
      {/* Header + tabs */}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-fg">Dashboard</h2>
        <div className="flex items-center gap-1">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${
                activeTab === tab.id
                  ? "border-blue/60 bg-blue/10 text-blue"
                  : "border-border text-fg-dim hover:border-blue/30 hover:text-fg"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* System health gauges — always visible */}
      <HealthGauges />

      {/* Tab panels */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          {/* Chat Terminals */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <CardTitle>Chat Terminals</CardTitle>
                {streamingCount > 0 && (
                  <Badge variant="info">{streamingCount} streaming</Badge>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="default">{terminals.length}</Badge>
                <Button size="sm" variant="secondary" onClick={() => navigate("/chat")}>
                  Open Chat
                </Button>
              </div>
            </CardHeader>
            {terminals.length > 0 ? (
              <div className="space-y-2">
                {terminals.map((t) => {
                  const preview = lastMessage(t);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => goToTerminal(t.id)}
                      className={`w-full flex items-start gap-3 p-3 rounded-lg border text-left transition-colors cursor-pointer ${
                        t.id === activeId
                          ? "border-blue/40 bg-blue/5"
                          : "border-border bg-bg-dark hover:border-blue/30 hover:bg-blue/5"
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full shrink-0 mt-0.5"
                        style={{ backgroundColor: t.color }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 mb-0.5">
                          <span className="text-sm font-medium text-fg truncate">{t.name}</span>
                          {t.status === "streaming" && (
                            <span className="flex items-center gap-1 text-[10px] text-blue">
                              <span className="w-1.5 h-1.5 rounded-full bg-blue animate-pulse" />
                              streaming
                            </span>
                          )}
                          {t.status === "error" && <Badge variant="danger">error</Badge>}
                          {t.unread && <span className="w-2 h-2 rounded-full bg-orange" />}
                          <span className="text-[10px] text-fg-dark ml-auto shrink-0">
                            {t.messages.length} msgs
                          </span>
                        </div>
                        <p className="text-xs text-fg-dark truncate">{t.cwd}</p>
                        {preview && (
                          <p className="text-xs text-fg-dim truncate mt-1">{preview.slice(0, 120)}</p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-6">
                <p className="text-sm text-fg-dim mb-2">No active terminals</p>
                <Button size="sm" onClick={() => navigate("/chat")}>
                  Start a Chat
                </Button>
              </div>
            )}
          </Card>

          {/* Context window usage */}
          <ContextWindowViz />

          {/* PM2 Processes */}
          <Card>
            <CardHeader>
              <CardTitle>PM2 Processes</CardTitle>
              <Badge variant="info">{pm2?.length ?? 0}</Badge>
            </CardHeader>
            {pm2?.length ? (
              <div className="space-y-2">
                {pm2.map((p) => (
                  <div key={p.name} className="flex items-center justify-between p-2.5 rounded bg-bg-dark">
                    <div className="flex items-center gap-2">
                      <StatusDot
                        status={p.status === "online" ? "online" : "offline"}
                        pulse={p.status === "online"}
                      />
                      <div>
                        <span className="text-sm font-medium">{p.name}</span>
                        <div className="flex items-center gap-2 text-[10px] text-fg-dark mt-0.5">
                          <span>PID {p.pid}</span>
                          <span>{p.cpu}% CPU</span>
                          <span>{formatBytes(p.memory)}</span>
                          {p.restarts > 0 && (
                            <span className="text-orange">{p.restarts} restarts</span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      {p.status === "online" ? (
                        <>
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={async () => {
                              setPm2Loading(p.name);
                              await api(`/system/pm2/${p.name}/restart`, { method: "POST" });
                              setPm2Loading(null);
                              refetchPm2();
                            }}
                            disabled={pm2Loading === p.name}
                          >
                            {pm2Loading === p.name ? "..." : "Restart"}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={async () => {
                              setPm2Loading(p.name);
                              await api(`/system/pm2/${p.name}/stop`, { method: "POST" });
                              setPm2Loading(null);
                              refetchPm2();
                            }}
                            disabled={pm2Loading === p.name}
                            className="text-orange hover:text-orange"
                          >
                            Stop
                          </Button>
                        </>
                      ) : (
                        <>
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={async () => {
                              setPm2Loading(p.name);
                              await api(`/system/pm2/${p.name}/start`, { method: "POST" });
                              setPm2Loading(null);
                              refetchPm2();
                            }}
                            disabled={pm2Loading === p.name}
                          >
                            Start
                          </Button>
                          <Button
                            size="sm"
                            variant="danger"
                            onClick={async () => {
                              if (!await confirm({ message: `Delete PM2 process "${p.name}"?`, variant: "danger", confirmLabel: "Delete" })) return;
                              setPm2Loading(p.name);
                              await api(`/system/pm2/${p.name}`, { method: "DELETE" });
                              setPm2Loading(null);
                              refetchPm2();
                            }}
                            disabled={pm2Loading === p.name}
                          >
                            Delete
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-fg-dim">No processes</p>
            )}
          </Card>
        </div>
      )}

      {activeTab === "cost" && <CostTracker />}
      {activeTab === "git" && <GitPanel />}
      {activeTab === "files" && <FileExplorer />}
      {activeTab === "terminal" && <EmbeddedTerminal />}
    </div>
  );
}
