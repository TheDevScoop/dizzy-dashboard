import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { api } from "../../lib/api.ts";
import { Card, CardHeader, CardTitle, Badge, Button } from "../ui/index.ts";
import { useToast } from "../../contexts/ToastContext.tsx";

interface GitCommit {
  hash: string;
  shortHash: string;
  subject: string;
  author: string;
  date: string;
  relativeDate: string;
}

interface GitStatus {
  project: string;
  path: string;
  branch: string;
  upstream: string | null;
  ahead: number;
  behind: number;
  staged: number;
  unstaged: number;
  untracked: number;
  isClean: boolean;
  commits: GitCommit[];
  branches: string[];
  error?: string;
}

function BranchIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="currentColor" className="shrink-0">
      <path d="M5.5 3.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0ZM4 7.134V10.5a1.5 1.5 0 0 0 3 0V8.866a2.5 2.5 0 0 1 2 2.441v.693a1.5 1.5 0 1 0 1 0v-.693A3.5 3.5 0 0 0 7 7.742V7.134A2.5 2.5 0 1 0 4 7.134ZM13.5 11.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0Z"/>
    </svg>
  );
}

function CommitIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor" className="shrink-0 text-fg-dark">
      <path d="M11.93 8.5a4.002 4.002 0 0 1-7.86 0H.75a.75.75 0 0 1 0-1.5h3.32a4.002 4.002 0 0 1 7.86 0h3.32a.75.75 0 0 1 0 1.5Zm-1.43-.75a2.5 2.5 0 1 0-5 0 2.5 2.5 0 0 0 5 0Z"/>
    </svg>
  );
}

function StatusBadge({ status }: { status: GitStatus }) {
  if (status.error) return <Badge variant="danger">error</Badge>;
  const changes = status.staged + status.unstaged + status.untracked;
  if (status.isClean && changes === 0) return <Badge variant="default">clean</Badge>;
  return <Badge variant="warning">{changes} changes</Badge>;
}

export function GitPanel() {
  const { data: allProjects, loading } = useApi<GitStatus[]>("/git", 30_000);
  const [selected, setSelected] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [actionOutput, setActionOutput] = useState<string | null>(null);
  const { toast } = useToast();

  const projects = allProjects?.filter((p) => !p.error || p.branches.length > 0) ?? [];
  const activeProject = projects.find((p) => p.project === selected) ?? projects[0] ?? null;

  const doAction = async (action: "pull" | "fetch") => {
    if (!activeProject) return;
    setActionLoading(action);
    setActionOutput(null);
    try {
      const result = await api<{ output: string }>(`/git/${activeProject.project}/${action}`, { method: "POST" });
      setActionOutput(result.output);
      toast(`git ${action} complete`, "success");
    } catch (err: any) {
      setActionOutput(`Error: ${err.message}`);
      toast(`git ${action} failed: ${err.message}`, "error");
    } finally {
      setActionLoading(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Git</CardTitle>
        <Badge variant="info">{projects.length} repos</Badge>
      </CardHeader>

      {loading && !allProjects ? (
        <div className="h-32 flex items-center justify-center text-fg-dim text-xs">
          Loading repos…
        </div>
      ) : (
        <div className="space-y-3">
          {/* Project tabs */}
          <div className="flex flex-wrap gap-1">
            {projects.map((p) => (
              <button
                key={p.project}
                type="button"
                onClick={() => { setSelected(p.project); setActionOutput(null); }}
                className={`text-[10px] px-2 py-1 rounded border transition-colors flex items-center gap-1.5 ${
                  (selected ? p.project === selected : p === activeProject)
                    ? "border-blue/60 bg-blue/10 text-blue"
                    : "border-border text-fg-dim hover:border-blue/40 hover:text-fg"
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    p.isClean ? "bg-green" : "bg-orange"
                  }`}
                />
                {p.project}
              </button>
            ))}
          </div>

          {activeProject && (
            <div className="space-y-3">
              {/* Branch + status row */}
              <div className="flex items-center justify-between p-2.5 rounded bg-bg-dark border border-border">
                <div className="flex items-center gap-2">
                  <BranchIcon />
                  <span className="text-sm font-medium text-cyan">{activeProject.branch}</span>
                  {activeProject.upstream && (
                    <span className="text-[10px] text-fg-dark">→ {activeProject.upstream}</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {activeProject.ahead > 0 && (
                    <span className="text-[10px] text-green">↑{activeProject.ahead}</span>
                  )}
                  {activeProject.behind > 0 && (
                    <span className="text-[10px] text-orange">↓{activeProject.behind}</span>
                  )}
                  <StatusBadge status={activeProject} />
                </div>
              </div>

              {/* Change counts */}
              {!activeProject.isClean && (
                <div className="flex gap-2 text-[10px]">
                  {activeProject.staged > 0 && (
                    <span className="px-2 py-0.5 rounded bg-green/10 text-green border border-green/20">
                      {activeProject.staged} staged
                    </span>
                  )}
                  {activeProject.unstaged > 0 && (
                    <span className="px-2 py-0.5 rounded bg-orange/10 text-orange border border-orange/20">
                      {activeProject.unstaged} modified
                    </span>
                  )}
                  {activeProject.untracked > 0 && (
                    <span className="px-2 py-0.5 rounded bg-fg-dark/20 text-fg-dim border border-border">
                      {activeProject.untracked} untracked
                    </span>
                  )}
                </div>
              )}

              {/* Actions */}
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => doAction("fetch")}
                  disabled={!!actionLoading}
                >
                  {actionLoading === "fetch" ? "Fetching…" : "Fetch"}
                </Button>
                {activeProject.behind > 0 && (
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => doAction("pull")}
                    disabled={!!actionLoading}
                  >
                    {actionLoading === "pull" ? "Pulling…" : `Pull (${activeProject.behind}↓)`}
                  </Button>
                )}
              </div>

              {/* Action output */}
              {actionOutput && (
                <pre className="text-[10px] text-fg-dim bg-bg-dark rounded p-2 border border-border overflow-x-auto max-h-24 whitespace-pre-wrap">
                  {actionOutput}
                </pre>
              )}

              {/* Recent commits */}
              {activeProject.commits.length > 0 && (
                <div>
                  <p className="text-[10px] text-fg-dim mb-1.5">Recent commits</p>
                  <div className="space-y-1">
                    {activeProject.commits.slice(0, 8).map((c) => (
                      <div
                        key={c.hash}
                        className="flex items-start gap-2 py-1.5 border-b border-border last:border-0"
                      >
                        <CommitIcon />
                        <span className="font-mono text-[10px] text-magenta shrink-0 mt-px">
                          {c.shortHash}
                        </span>
                        <span className="text-[11px] text-fg flex-1 truncate">{c.subject}</span>
                        <span className="text-[10px] text-fg-dark shrink-0">{c.relativeDate}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Branches */}
              {activeProject.branches.length > 1 && (
                <div>
                  <p className="text-[10px] text-fg-dim mb-1.5">
                    Branches ({activeProject.branches.length})
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {activeProject.branches.slice(0, 12).map((b) => (
                      <span
                        key={b}
                        className={`text-[10px] px-2 py-0.5 rounded border ${
                          b === activeProject.branch
                            ? "border-blue/60 bg-blue/10 text-blue"
                            : "border-border text-fg-dark"
                        }`}
                      >
                        {b}
                      </span>
                    ))}
                    {activeProject.branches.length > 12 && (
                      <span className="text-[10px] text-fg-dark px-1">
                        +{activeProject.branches.length - 12}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {projects.length === 0 && !loading && (
            <p className="text-xs text-fg-dim text-center py-4">No git repositories found</p>
          )}
        </div>
      )}
    </Card>
  );
}
