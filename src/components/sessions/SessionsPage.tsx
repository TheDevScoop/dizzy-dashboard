import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { Card, CardHeader, CardTitle, Badge, Button, Spinner } from "../ui/index.ts";
import { api } from "../../lib/api.ts";
import { formatRelative, formatBytes } from "../../lib/format.ts";

interface SessionFile {
  project: string;
  file: string;
  path: string;
  size: number;
  modified: string;
}

export function SessionsPage() {
  const { data: sessions, loading } = useApi<SessionFile[]>("/sessions");
  const [viewing, setViewing] = useState<{ project: string; file: string } | null>(null);
  const [content, setContent] = useState("");
  const [loadingContent, setLoadingContent] = useState(false);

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

  if (loading) return <Spinner />;

  return (
    <div className="space-y-6 max-w-6xl">
      <h2 className="text-lg font-bold text-fg">Sessions</h2>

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
    </div>
  );
}
