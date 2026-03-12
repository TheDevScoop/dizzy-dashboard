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

interface CheckResult {
  name: string;
  status: "pass" | "fail" | "skip";
  output: string;
  duration: number;
}

interface Classification {
  category: string;
  labels: string[];
}

function parseReview(text: string) {
  const extract = (key: string) => {
    const match = text.match(new RegExp(`\\*\\*${key}:\\*\\*\\s*(.+?)(?:\\n|$)`, "i"));
    return match?.[1]?.trim() || null;
  };
  return {
    classification: extract("Classification"),
    scope: extract("Scope"),
    quality: extract("Quality"),
    security: extract("Security"),
    tests: extract("Tests"),
    decision: extract("Decision"),
  };
}

function categoryVariant(cat: string): "success" | "warning" | "danger" | "info" | "purple" | "default" {
  switch (cat) {
    case "bugfix": return "danger";
    case "security": return "danger";
    case "feature": return "success";
    case "refactor": return "info";
    case "test": return "purple";
    case "config": return "warning";
    case "aesthetic": return "info";
    default: return "default";
  }
}

const CHECK_ICON: Record<string, string> = { pass: "\u2713", fail: "\u2717", skip: "\u2013" };
const CHECK_COLOR: Record<string, string> = { pass: "text-green", fail: "text-red", skip: "text-fg-dim" };

export function ReviewTab() {
  const { data: projects, loading } = useApi<ReviewProject[]>("/review", 10000);
  const [selected, setSelected] = useState<string | null>(null);
  const [base, setBase] = useState<string>("");
  const [diffData, setDiffData] = useState<DiffData | null>(null);
  const [loadingDiff, setLoadingDiff] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [taskId, setTaskId] = useState<string | null>(null);
  const [reviewResult, setReviewResult] = useState<string | null>(null);
  const [reviewProgress, setReviewProgress] = useState<string>("Reviewing...");

  // CI checks state
  const [checks, setChecks] = useState<CheckResult[] | null>(null);
  const [runningChecks, setRunningChecks] = useState(false);

  // Classification state
  const [classification, setClassification] = useState<Classification | null>(null);

  const { messages, connected } = useSSE(taskId ? `/tasks/${taskId}/stream` : null);

  // Extract review text from SSE messages
  // With --include-partial-messages, each assistant event is a snapshot (not delta)
  // so we take the LATEST text block value, not accumulate all of them.
  // On result, data.result is the authoritative final text.
  useEffect(() => {
    if (!messages.length) return;

    let streamingText = "";
    let finalText = "";
    let isDone = false;

    let progress = "Reviewing...";

    for (const msg of messages) {
      if (msg.type === "assistant" && msg.data?.content) {
        const content = msg.data.content as any[];
        for (const block of content) {
          if (block.type === "text") {
            streamingText = block.text; // overwrite — each is a growing snapshot
          }
          if (block.type === "tool_use" && block.name) {
            progress = `Reading ${block.input?.file_path?.split("/").pop() || "files"}...`;
          }
          if (block.type === "thinking") {
            progress = "Analyzing changes...";
          }
        }
      }
      if (msg.type === "result") {
        if (msg.data?.result) finalText = msg.data.result;
        isDone = true;
      }
      if (msg.type === "error" || msg.type === "cancelled") {
        isDone = true;
      }
    }

    setReviewProgress(progress);

    const text = finalText || streamingText;
    if (text) setReviewResult(text);
    if (isDone) setSubmitting(false);
  }, [messages]);

  const classifyDiff = async (project: string, diff: string) => {
    try {
      const res = await api<Classification>(`/review/${project}/classify`, {
        method: "POST",
        body: JSON.stringify({ diff }),
      });
      setClassification(res);
    } catch {
      setClassification(null);
    }
  };

  const loadDiff = async (project: string, compareBase?: string) => {
    setLoadingDiff(true);
    setReviewResult(null);
    setTaskId(null);
    setChecks(null);
    setClassification(null);
    try {
      const query = compareBase ? `?base=${encodeURIComponent(compareBase)}` : "";
      const data = await api<DiffData>(`/review/${project}/diff${query}`);
      setDiffData(data);
      setSelected(project);
      // Auto-classify when diff loads
      if (data.hasChanges && data.diff) {
        classifyDiff(project, data.diff);
      }
    } catch {
      setDiffData(null);
    } finally {
      setLoadingDiff(false);
    }
  };

  const runChecks = async () => {
    if (!selected) return;
    setRunningChecks(true);
    setChecks(null);
    try {
      const res = await api<{ checks: CheckResult[] }>(`/review/${selected}/checks`, {
        method: "POST",
      });
      setChecks(res.checks);
    } catch {
      setChecks(null);
    } finally {
      setRunningChecks(false);
    }
  };

  const submitReview = async () => {
    if (!selected || !diffData) return;
    setSubmitting(true);
    setReviewResult(null);
    setReviewProgress("Reviewing...");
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
          checks: checks || undefined,
          category: classification?.category || undefined,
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

  // Parse structured review output
  const parsed = reviewResult ? parseReview(reviewResult) : null;

  const getVerdict = (): { label: string; variant: "success" | "warning" | "danger" } | null => {
    const decision = parsed?.decision || "";
    if (/APPROVE/i.test(decision)) return { label: "APPROVE", variant: "success" };
    if (/REQUEST CHANGES/i.test(decision)) return { label: "REQUEST CHANGES", variant: "warning" };
    if (/CLOSE/i.test(decision)) return { label: "CLOSE", variant: "danger" };
    return null;
  };

  const verdict = getVerdict();

  // Checks summary
  const checksRan = checks?.filter((c) => c.status !== "skip") ?? [];
  const checksPassed = checks?.filter((c) => c.status === "pass") ?? [];
  const checksAllPass = checksRan.length > 0 && checksPassed.length === checksRan.length;

  return (
    <div className="space-y-4">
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
            <div className="flex items-center gap-2">
              <div>
                <CardTitle>{selected}</CardTitle>
                <p className="text-xs text-fg-dim mt-0.5">
                  {diffData.branch} vs {diffData.base}
                </p>
              </div>
              {/* Classification badge */}
              {classification && (
                <Badge variant={categoryVariant(classification.category)}>
                  {classification.category}
                </Badge>
              )}
              {classification?.labels?.map((label) => (
                <Badge key={label} variant="default">{label}</Badge>
              ))}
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

      {/* CI Checks Panel */}
      {selected && diffData?.hasChanges && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <CardTitle>CI Checks</CardTitle>
              {checks && (
                <Badge variant={checksAllPass ? "success" : "danger"}>
                  {checksPassed.length}/{checksRan.length} passed
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" onClick={runChecks} disabled={runningChecks}>
                {runningChecks ? "Running..." : "Run Checks"}
              </Button>
              <Button
                size="sm"
                onClick={submitReview}
                disabled={submitting || !diffData.hasChanges}
              >
                {submitting ? "Reviewing..." : "Review Changes"}
              </Button>
            </div>
          </CardHeader>

          {runningChecks && (
            <div className="flex items-center gap-2 py-3">
              <Spinner size="sm" />
              <span className="text-sm text-fg-dim">Running lint, typecheck, tests...</span>
            </div>
          )}

          {checks && (
            <div className="space-y-1.5">
              {checks.map((check) => (
                <div key={check.name}>
                  <div className="flex items-center gap-2">
                    <span className={`text-xs font-mono ${CHECK_COLOR[check.status]}`}>
                      {CHECK_ICON[check.status]}
                    </span>
                    <span className="text-xs text-fg font-medium">{check.name}</span>
                    {check.status !== "skip" && (
                      <span className="text-[10px] text-fg-dim">
                        {check.duration < 1000
                          ? `${check.duration}ms`
                          : `${(check.duration / 1000).toFixed(1)}s`}
                      </span>
                    )}
                    {check.status === "skip" && (
                      <span className="text-[10px] text-fg-dim italic">{check.output}</span>
                    )}
                  </div>
                  {check.status === "fail" && (
                    <details className="ml-5 mt-1">
                      <summary className="text-[10px] text-red cursor-pointer hover:text-red/80">
                        Show output
                      </summary>
                      <pre className="text-[10px] text-fg-dim bg-bg-dark rounded p-2 mt-1 max-h-40 overflow-auto whitespace-pre-wrap">
                        {check.output}
                      </pre>
                    </details>
                  )}
                </div>
              ))}
            </div>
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

          {/* Structured summary badges */}
          {parsed && reviewResult && (
            <div className="flex flex-wrap gap-1.5 mb-3">
              {parsed.classification && (
                <Badge variant="info">{parsed.classification}</Badge>
              )}
              {parsed.scope && (
                <Badge variant={/in-scope/i.test(parsed.scope) ? "success" : "warning"}>
                  {parsed.scope.split("\u2014")[0].split("—")[0].trim()}
                </Badge>
              )}
              {parsed.quality && (
                <Badge variant={/^pass/i.test(parsed.quality) ? "success" : "warning"}>
                  Quality: {parsed.quality.split(/[\n\[]/)[0].trim()}
                </Badge>
              )}
              {parsed.security && (
                <Badge variant={/^clear/i.test(parsed.security) ? "success" : "danger"}>
                  Security: {parsed.security.split(/[\n\[]/)[0].trim()}
                </Badge>
              )}
              {parsed.tests && (
                <Badge variant={/^adequate/i.test(parsed.tests) ? "success" : "warning"}>
                  Tests: {parsed.tests.split(/[\n\[]/)[0].trim()}
                </Badge>
              )}
            </div>
          )}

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
              <span className="text-sm text-fg-dim">{reviewProgress}</span>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
