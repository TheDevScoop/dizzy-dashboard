import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { Card, CardHeader, CardTitle, Badge, Button, Spinner } from "../ui/index.ts";
import { api } from "../../lib/api.ts";
import { formatRelative, formatBytes } from "../../lib/format.ts";
import { TraceViewer } from "./TraceViewer.tsx";

interface SessionFile {
  project: string;
  file: string;
  path: string;
  size: number;
  modified: string;
}

interface ClaudeSession {
  id: string;
  project: string;
  cwd: string;
  modified: string;
  size: number;
  firstPrompt: string;
  messageCount: number;
  isActive: boolean;
}

type SessionTab = "claude" | "logs";

export function SessionsPage() {
  const [activeTab, setActiveTab] = useState<SessionTab>("claude");
  const { data: sessions, loading } = useApi<SessionFile[]>("/sessions");
  const { data: claudeSessions, loading: claudeLoading } = useApi<ClaudeSession[]>("/sessions/claude", 10_000);
  const [viewing, setViewing] = useState<{ project: string; file: string } | null>(null);
  const [content, setContent] = useState("");
  const [loadingContent, setLoadingContent] = useState(false);
  const [traceSessionId, setTraceSessionId] = useState<string | null>(null);

  const viewSession = async (project: string, file: string) => {
    setLoadingContent(true);
    try {
      const res = await api<{ content: string }>(
        `/sessions/${project}/${file}`
      );
      setContent(res.content);
      setViewing({ project, file });
    } finally {
      setLoadingContent(false);
    }
  };

  if (loading && claudeLoading) return <Spinner />;

  // Show trace viewer
  if (traceSessionId) {
    return (
      <div className="space-y-6 max-w-6xl">
        <TraceViewer sessionId={traceSessionId} onClose={() => setTraceSessionId(null)} />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-6xl">
      <h2 className="text-lg font-bold text-fg">Sessions</h2>

      {/* Tabs */}
      <div className="flex gap-2 border-b border-border">
        {(["claude", "logs"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => { setActiveTab(tab); setViewing(null); }}
            className={`px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === tab
                ? "border-b-2 border-blue text-blue"
                : "text-fg-dim hover:text-fg"
            }`}
          >
            {tab === "claude" ? "Claude Sessions" : "Session Logs"}
          </button>
        ))}
      </div>

      {activeTab === "claude" && (
        <Card>
          <CardHeader>
            <CardTitle>Claude Code Sessions</CardTitle>
            <Badge>{claudeSessions?.length ?? 0}</Badge>
          </CardHeader>
          {claudeLoading ? (
            <Spinner />
          ) : claudeSessions?.length ? (
            <div className="space-y-1">
              {claudeSessions.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between p-2.5 rounded hover:bg-bg-highlight transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <Badge variant={s.isActive ? "success" : "purple"}>
                      {s.isActive ? "active" : s.project}
                    </Badge>
                    <span className="text-sm text-fg truncate">
                      {s.firstPrompt || s.id.slice(0, 8)}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 ml-2">
                    <span className="text-xs text-fg-dim">{s.messageCount} msgs</span>
                    <span className="text-xs text-fg-dim">{formatBytes(s.size)}</span>
                    <span className="text-xs text-fg-dim">{formatRelative(s.modified)}</span>
                    <Button size="sm" variant="secondary" onClick={() => setTraceSessionId(s.id)}>
                      Trace
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-fg-dim">No Claude sessions found</p>
          )}
        </Card>
      )}

      {activeTab === "logs" && (
        <>
          {viewing ? (
            <>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Badge variant="purple">{viewing.project}</Badge>
                  <span className="text-sm font-mono text-fg-dim">{viewing.file}</span>
                </div>
                <Button size="sm" variant="secondary" onClick={() => setViewing(null)}>
                  Back
                </Button>
              </div>
              <Card padding={false}>
                <div className="p-4 overflow-auto max-h-[70vh]">
                  <pre className="text-xs text-fg font-mono whitespace-pre-wrap">
                    {content}
                  </pre>
                </div>
              </Card>
            </>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>Session Logs</CardTitle>
                <Badge>{sessions?.length ?? 0} files</Badge>
              </CardHeader>
              {sessions?.length ? (
                <div className="space-y-1">
                  {sessions.map((s) => (
                    <button
                      key={s.path}
                      onClick={() => viewSession(s.project, s.file)}
                      className="w-full flex items-center justify-between p-2.5 rounded hover:bg-bg-highlight transition-colors text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <Badge variant="purple">{s.project}</Badge>
                        <span className="text-sm font-mono">{s.file}</span>
                      </div>
                      <div className="flex items-center gap-3 text-xs text-fg-dim">
                        <span>{formatBytes(s.size)}</span>
                        <span>{formatRelative(s.modified)}</span>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-fg-dim">No session logs found</p>
              )}
            </Card>
          )}
        </>
      )}
    </div>
  );
}
