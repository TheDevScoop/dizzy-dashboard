import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { useSSE } from "../../hooks/useSSE.ts";
import { Card, CardHeader, CardTitle, Badge, Button, Spinner } from "../ui/index.ts";
import { Select, Input, Textarea } from "../ui/Input.tsx";
import { api } from "../../lib/api.ts";
import { formatRelative } from "../../lib/format.ts";

interface Task {
  id: string;
  type: string;
  prompt: string;
  status: string;
  result?: string;
  error?: string;
  created_at: string;
}

const STATUS_BADGES: Record<string, "success" | "warning" | "danger" | "info" | "default"> = {
  pending: "default",
  running: "warning",
  completed: "success",
  failed: "danger",
  cancelled: "info",
};

export function TasksPage() {
  const { data: tasks, refetch } = useApi<Task[]>("/tasks", 5000);
  const [type, setType] = useState("coding");
  const [prompt, setPrompt] = useState("");
  const [cwd, setCwd] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [streamingId, setStreamingId] = useState<string | null>(null);

  const { messages, connected } = useSSE(
    streamingId ? `/tasks/${streamingId}/stream` : null
  );

  const submit = async () => {
    if (!prompt.trim()) return;
    setSubmitting(true);
    try {
      const res = await api<{ id: string }>("/tasks", {
        method: "POST",
        body: JSON.stringify({
          type,
          prompt: prompt.trim(),
          cwd: cwd.trim() || undefined,
          stream: true,
        }),
      });
      setStreamingId(res.id);
      setPrompt("");
      refetch();
    } finally {
      setSubmitting(false);
    }
  };

  const cancelTask = async (id: string) => {
    await api(`/tasks/${id}/cancel`, { method: "POST" });
    refetch();
  };

  return (
    <div className="space-y-6 max-w-6xl">
      <h2 className="text-lg font-bold text-fg">Tasks</h2>

      {/* Submit Form */}
      <Card>
        <CardHeader>
          <CardTitle>Submit Task</CardTitle>
          {connected && <Badge variant="success">Streaming</Badge>}
        </CardHeader>
        <div className="space-y-3">
          <div className="flex gap-3">
            <Select
              value={type}
              onChange={(e: any) => setType(e.target.value)}
              className="w-40"
            >
              <option value="coding">Coding</option>
              <option value="deploy">Deploy</option>
              <option value="analyze">Analyze</option>
              <option value="orchestrate">Orchestrate</option>
            </Select>
            <Input
              placeholder="Working directory (optional)"
              value={cwd}
              onChange={(e) => setCwd(e.target.value)}
            />
          </div>
          <Textarea
            placeholder="Describe the task..."
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={3}
          />
          <div className="flex justify-end">
            <Button onClick={submit} disabled={submitting || !prompt.trim()}>
              {submitting ? "Submitting..." : "Submit"}
            </Button>
          </div>
        </div>
      </Card>

      {/* SSE Stream Output */}
      {streamingId && messages.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Stream Output</CardTitle>
            <div className="flex items-center gap-2">
              {connected && <Spinner size="sm" />}
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setStreamingId(null)}
              >
                Close
              </Button>
            </div>
          </CardHeader>
          <div className="bg-bg-dark rounded p-3 max-h-80 overflow-auto stream-output">
            {messages.map((msg, i) => (
              <div key={i} className="text-xs">
                {msg.type === "progress" && (
                  <span className="text-fg-dim">{msg.data?.message ?? JSON.stringify(msg.data)}</span>
                )}
                {msg.type === "result" && (
                  <span className="text-green">{JSON.stringify(msg.data, null, 2)}</span>
                )}
                {msg.type === "error" && (
                  <span className="text-red">{msg.data?.error ?? JSON.stringify(msg.data)}</span>
                )}
                {!["progress", "result", "error"].includes(msg.type) && (
                  <span className="text-fg-dim">{JSON.stringify(msg)}</span>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Task List */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Tasks</CardTitle>
          <Badge>{tasks?.length ?? 0}</Badge>
        </CardHeader>
        {tasks?.length ? (
          <div className="space-y-2">
            {tasks.map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between p-3 rounded bg-bg-dark"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <Badge variant={STATUS_BADGES[t.status] ?? "default"}>
                      {t.status}
                    </Badge>
                    <Badge>{t.type}</Badge>
                    <span className="text-xs text-fg-dark">
                      {formatRelative(t.created_at)}
                    </span>
                  </div>
                  <p className="text-sm text-fg truncate">{t.prompt}</p>
                </div>
                <div className="flex items-center gap-2 ml-3 shrink-0">
                  {t.status === "running" && (
                    <>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setStreamingId(t.id)}
                      >
                        Stream
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => cancelTask(t.id)}
                      >
                        Cancel
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-fg-dim">No tasks yet</p>
        )}
      </Card>
    </div>
  );
}
