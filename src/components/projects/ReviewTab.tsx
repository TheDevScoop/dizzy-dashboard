import { useState, useEffect } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { useSSE } from "../../hooks/useSSE.ts";
import { api } from "../../lib/api.ts";
import { Card, CardHeader, CardTitle, Badge, Button, Spinner } from "../ui/index.ts";
import { Select } from "../ui/Input.tsx";

interface ReviewProject {
  name: string;
  path: string;
  branch: string;
  changedFiles: number;
  hasChanges: boolean;
}

interface DiffData {
  project: string;
  branch: string;
  base: string;
  diff: string;
  stat: string;
  status: string;
  log: string;
  branches: string[];
  hasChanges: boolean;
}

export function ReviewTab() {
  const { data: projects, loading } = useApi<ReviewProject[]>("/review", 10000);
  const [selected, setSelected] = useState<string | null>(null);
  const [base, setBase] = useState<string>("");
  const [diffData, setDiffData] = useState<DiffData | null>(null);
  const [loadingDiff, setLoadingDiff] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [taskId, setTaskId] = useState<string | null>(null);
  const [reviewResult, setReviewResult] = useState<string | null>(null);

  const { messages, connected } = useSSE(taskId ? `/tasks/${taskId}/stream` : null);

  // Extract final review text from SSE messages
  useEffect(() => {
    if (!messages.length) return;
    const resultParts: string[] = [];
    for (const msg of messages) {
      if (msg.type === "assistant" && msg.data?.content) {
        for (const block of msg.data.content) {
          if (block.type === "text") resultParts.push(block.text);
        }
      }
      if (msg.type === "result") {
        if (msg.data?.result) resultParts.push(msg.data.result);
        setSubmitting(false);
      }
      if (msg.type === "error" || msg.type === "cancelled") {
        setSubmitting(false);
      }
    }
    if (resultParts.length > 0) {
      setReviewResult(resultParts.join(""));
    }
  }, [messages]);

  const loadDiff = async (project: string, compareBase?: string) => {
    setLoadingDiff(true);
    setReviewResult(null);
    setTaskId(null);
    try {
      const query = compareBase ? `?base=${encodeURIComponent(compareBase)}` : "";
      const data = await api<DiffData>(`/review/${project}/diff${query}`);
      setDiffData(data);
      setSelected(project);
    } catch {
      setDiffData(null);
    } finally {
      setLoadingDiff(false);
    }
  };

  const submitReview = async () => {
    if (!selected || !diffData) return;
    setSubmitting(true);
    setReviewResult(null);
    setTaskId(null);
    try {
      const res = await api<{ id: string }>(`/review/${selected}`, {
        method: "POST",
        body: JSON.stringify({
          diff: diffData.diff,
          stat: diffData.stat,
          branch: diffData.branch,
          base: diffData.base,
          log: diffData.log,
        }),
      });
      setTaskId(res.id);
    } catch {
      setSubmitting(false);
    }
  };

  const handleBaseChange = (newBase: string) => {
    setBase(newBase);
    if (selected) loadDiff(selected, newBase || undefined);
  };

  if (loading) return <Spinner />;

  const dirty = projects?.filter((p) => p.hasChanges) ?? [];
  const clean = projects?.filter((p) => !p.hasChanges) ?? [];

  // Parse verdict from review result
  const getVerdict = (): { label: string; variant: "success" | "warning" | "danger" } | null => {
    if (!reviewResult) return null;
    if (/Decision.*APPROVE/i.test(reviewResult)) return { label: "APPROVE", variant: "success" };
    if (/Decision.*REQUEST CHANGES/i.test(reviewResult)) return { label: "REQUEST CHANGES", variant: "warning" };
    if (/Decision.*CLOSE/i.test(reviewResult)) return { label: "CLOSE", variant: "danger" };
    return null;
  };

  const verdict = getVerdict();

  return (
    <div className="space-y-6">
      {/* Project selector — dirty projects first */}
      <div className="grid grid-cols-4 gap-2">
        {[...dirty, ...clean].map((p) => (
          <Card
            key={p.name}
            className={`cursor-pointer transition-colors ${
              selected === p.name
                ? "border-blue/60 bg-blue/5"
                : p.hasChanges
                  ? "hover:border-orange/40"
                  : "hover:border-border opacity-60"
            }`}
            onClick={() => {
              setBase("");
              loadDiff(p.name);
            }}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-medium text-fg truncate">{p.name}</span>
              {p.hasChanges && (
                <Badge variant="warning">{p.changedFiles}</Badge>
              )}
            </div>
            <span className="text-[10px] text-fg-dark">{p.branch}</span>
          </Card>
        ))}
      </div>

      {/* Diff view */}
      {loadingDiff && <Spinner />}

      {diffData && selected && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>{selected}</CardTitle>
              <p className="text-xs text-fg-dim mt-0.5">
                {diffData.branch} vs {diffData.base}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {diffData.branches.length > 0 && (
                <Select
                  value={base}
                  onChange={(e: any) => handleBaseChange(e.target.value)}
                  className="text-xs w-48"
                >
                  <option value="">Working tree (HEAD)</option>
                  {diffData.branches.map((b) => (
                    <option key={b} value={b}>{b}</option>
                  ))}
                </Select>
              )}
              <Button
                size="sm"
                onClick={submitReview}
                disabled={submitting || !diffData.hasChanges}
              >
                {submitting ? "Reviewing..." : "Review Changes"}
              </Button>
            </div>
          </CardHeader>

          {/* Stats */}
          {diffData.stat && (
            <pre className="text-xs text-fg-dim bg-bg-dark rounded p-3 mb-3 overflow-x-auto whitespace-pre">
              {diffData.stat}
            </pre>
          )}

          {/* Status */}
          {diffData.status && (
            <div className="mb-3">
              <p className="text-xs font-medium text-fg-dim mb-1">Changed files</p>
              <pre className="text-xs text-fg bg-bg-dark rounded p-3 overflow-x-auto whitespace-pre max-h-32 overflow-y-auto">
                {diffData.status}
              </pre>
            </div>
          )}

          {!diffData.hasChanges && (
            <p className="text-sm text-fg-dim py-4 text-center">No changes to review</p>
          )}

          {/* Diff preview */}
          {diffData.hasChanges && (
            <details className="mt-2">
              <summary className="text-xs text-fg-dim cursor-pointer hover:text-fg">
                View full diff ({diffData.diff.split("\n").length} lines)
              </summary>
              <pre className="text-xs bg-bg-dark rounded p-3 mt-2 overflow-auto max-h-96 whitespace-pre">
                {diffData.diff.split("\n").map((line, i) => {
                  let cls = "text-fg-dim";
                  if (line.startsWith("+") && !line.startsWith("+++")) cls = "text-green";
                  else if (line.startsWith("-") && !line.startsWith("---")) cls = "text-red";
                  else if (line.startsWith("@@")) cls = "text-cyan";
                  else if (line.startsWith("diff ")) cls = "text-blue font-bold";
                  return <span key={i} className={cls}>{line}{"\n"}</span>;
                })}
              </pre>
            </details>
          )}
        </Card>
      )}

      {/* Review results */}
      {(submitting || reviewResult) && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <CardTitle>Review</CardTitle>
              {connected && <Spinner size="sm" />}
              {verdict && <Badge variant={verdict.variant}>{verdict.label}</Badge>}
            </div>
          </CardHeader>
          {reviewResult ? (
            <div
              className="prose prose-sm prose-invert max-w-none text-sm text-fg leading-relaxed review-content"
              style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}
            >
              {reviewResult}
            </div>
          ) : (
            <div className="flex items-center gap-2 py-4">
              <Spinner size="sm" />
              <span className="text-sm text-fg-dim">Agent is reviewing changes...</span>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
