import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { api } from "../../lib/api.ts";
import { useToast } from "../../contexts/ToastContext.tsx";
import { useConfirm } from "../../contexts/ConfirmContext.tsx";
import { Card, CardHeader, CardTitle, Badge, Button } from "../ui/index.ts";

interface ProjectDeploy {
  name: string;
  path: string;
  branch: string;
  sha: string;
  lastCommit: { message?: string; author?: string; date?: string };
  deployCount: number;
  lastDeploy: DeployRecord | null;
}

interface DeployRecord {
  id: string;
  project: string;
  sha: string;
  shortSha: string;
  branch: string;
  message: string;
  author: string;
  timestamp: string;
  status: "success" | "failed" | "rolled_back";
}

interface DeployHistory {
  deploys: DeployRecord[];
  gitLog: { sha: string; shortSha: string; message: string; author: string; date: string; refs: string }[];
}

function timeAgo(iso: string): string {
  if (!iso) return "";
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

const STATUS_VARIANT: Record<string, "success" | "danger" | "warning"> = {
  success: "success",
  failed: "danger",
  rolled_back: "warning",
};

export function DeploysPage() {
  const { data: projects, loading, refetch } = useApi<ProjectDeploy[]>("/deploys", 15_000);
  const [selected, setSelected] = useState<string | null>(null);
  const [history, setHistory] = useState<DeployHistory | null>(null);
  const [deploying, setDeploying] = useState<string | null>(null);
  const { toast } = useToast();
  const confirm = useConfirm();

  const viewHistory = async (name: string) => {
    setSelected(name);
    try {
      const data = await api<DeployHistory>(`/deploys/${name}`);
      setHistory(data);
    } catch (err: any) {
      toast(err.message || "Failed to load history", "error");
    }
  };

  const deploy = async (name: string) => {
    if (!await confirm({ message: `Deploy ${name}? This will git pull and restart the service.`, confirmLabel: "Deploy" })) return;
    setDeploying(name);
    try {
      await api(`/deploys/${name}/deploy`, { method: "POST" });
      refetch();
      if (selected === name) viewHistory(name);
      toast(`Deployed ${name}`, "success");
    } catch (err: any) {
      toast(err.message || "Deploy failed", "error");
    }
    setDeploying(null);
  };

  const rollback = async (name: string, sha: string) => {
    if (!await confirm({ message: `Rollback ${name} to ${sha.slice(0, 7)}?`, variant: "warning", confirmLabel: "Rollback" })) return;
    try {
      await api(`/deploys/${name}/rollback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sha }),
      });
      refetch();
      if (selected === name) viewHistory(name);
      toast(`Rolled back to ${sha.slice(0, 7)}`, "success");
    } catch (err: any) {
      toast(err.message || "Rollback failed", "error");
    }
  };

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-fg">Deploy History</h2>
        {selected && (
          <Button size="sm" variant="ghost" onClick={() => { setSelected(null); setHistory(null); }}>
            Back to Projects
          </Button>
        )}
      </div>

      {!selected ? (
        /* Project grid */
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {loading && !projects ? (
            <p className="text-sm text-fg-dim col-span-2 text-center py-8">Loading projects...</p>
          ) : projects?.map((p) => (
            <Card key={p.name}>
              <div className="p-3">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-fg">{p.name}</span>
                    <Badge variant="info">{p.branch}</Badge>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button size="sm" variant="secondary" onClick={() => viewHistory(p.name)}>
                      History
                    </Button>
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => deploy(p.name)}
                      disabled={deploying === p.name}
                    >
                      {deploying === p.name ? "Deploying..." : "Deploy"}
                    </Button>
                  </div>
                </div>
                <div className="text-[10px] text-fg-dark space-y-0.5">
                  <p>SHA: <span className="text-cyan">{p.sha}</span></p>
                  {p.lastCommit?.message && (
                    <p className="truncate">{p.lastCommit.message}</p>
                  )}
                  {p.lastDeploy && (
                    <div className="flex items-center gap-2 mt-1">
                      <Badge variant={STATUS_VARIANT[p.lastDeploy.status] || "default"}>
                        {p.lastDeploy.status}
                      </Badge>
                      <span>{timeAgo(p.lastDeploy.timestamp)}</span>
                    </div>
                  )}
                  {p.deployCount > 0 && (
                    <p>{p.deployCount} deploy(s) recorded</p>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      ) : (
        /* Deploy history detail */
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-medium text-fg">{selected}</h3>
            <Button
              size="sm"
              variant="primary"
              onClick={() => deploy(selected)}
              disabled={deploying === selected}
            >
              {deploying === selected ? "Deploying..." : "Deploy Now"}
            </Button>
          </div>

          {/* Deploy records */}
          {history?.deploys.length ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Deploy History</CardTitle>
                <Badge variant="default">{history.deploys.length}</Badge>
              </CardHeader>
              <div className="space-y-1">
                {history.deploys.map((d) => (
                  <div key={d.id} className="flex items-center justify-between p-2.5 rounded bg-bg-dark">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <Badge variant={STATUS_VARIANT[d.status] || "default"}>{d.status}</Badge>
                        <span className="text-xs text-fg truncate">{d.message}</span>
                      </div>
                      <div className="flex items-center gap-3 text-[10px] text-fg-dark mt-0.5">
                        <span className="text-cyan">{d.shortSha}</span>
                        <span>{d.branch}</span>
                        <span>{d.author}</span>
                        <span>{timeAgo(d.timestamp)}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ) : (
            <Card>
              <p className="text-sm text-fg-dim p-4 text-center">No deploy history recorded</p>
            </Card>
          )}

          {/* Git log */}
          {history?.gitLog.length ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Recent Commits</CardTitle>
                <Badge variant="default">{history.gitLog.length}</Badge>
              </CardHeader>
              <div className="space-y-1">
                {history.gitLog.map((g) => (
                  <div key={g.sha} className="flex items-center justify-between p-2.5 rounded bg-bg-dark">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-cyan font-mono">{g.shortSha}</span>
                        <span className="text-xs text-fg truncate">{g.message}</span>
                        {g.refs && <span className="text-[10px] text-magenta">{g.refs}</span>}
                      </div>
                      <div className="flex items-center gap-3 text-[10px] text-fg-dark mt-0.5">
                        <span>{g.author}</span>
                        <span>{timeAgo(g.date)}</span>
                      </div>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => rollback(selected!, g.sha)}>
                      Rollback
                    </Button>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}
        </div>
      )}
    </div>
  );
}
