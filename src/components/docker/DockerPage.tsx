import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { api } from "../../lib/api.ts";
import { useToast } from "../../contexts/ToastContext.tsx";
import { useConfirm } from "../../contexts/ConfirmContext.tsx";
import { Card, CardHeader, CardTitle, Badge, Button } from "../ui/index.ts";

interface Container {
  id: string;
  name: string;
  image: string;
  status: string;
  state: string;
  ports: string;
  created: string;
}

interface DockerImage {
  id: string;
  repository: string;
  tag: string;
  size: string;
  created: string;
}

interface DiskUsage {
  Type: string;
  TotalCount: string;
  Size: string;
  Reclaimable: string;
}

type DockerTab = "containers" | "images" | "compose" | "info";

export function DockerPage() {
  const [tab, setTab] = useState<DockerTab>("containers");
  const { data: containers, refetch: refetchContainers } = useApi<Container[]>("/docker/containers?all=true", 10_000);
  const { data: images, refetch: refetchImages } = useApi<DockerImage[]>("/docker/images", 30_000);
  const { data: compose } = useApi<any[]>("/docker/compose", 30_000);
  const { data: info } = useApi<{ version: string; usage: DiskUsage[] }>("/docker/info", 60_000);
  const [logs, setLogs] = useState<{ id: string; lines: string[] } | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const { toast } = useToast();
  const confirm = useConfirm();

  const containerAction = async (id: string, action: string) => {
    setActionLoading(`${id}-${action}`);
    try {
      await api(`/docker/containers/${id}/${action}`, { method: "POST" });
      refetchContainers();
      toast(`Container ${action}ed`, "success");
    } catch (err: any) {
      toast(err.message || `Failed to ${action} container`, "error");
    }
    setActionLoading(null);
  };

  const viewLogs = async (id: string) => {
    try {
      const data = await api<{ logs: string[] }>(`/docker/containers/${id}/logs?lines=100`);
      setLogs({ id, lines: data.logs });
    } catch (err: any) {
      toast(err.message || "Failed to fetch logs", "error");
    }
  };

  const removeContainer = async (id: string) => {
    if (!await confirm({ message: `Remove container ${id}?`, variant: "danger", confirmLabel: "Remove" })) return;
    try {
      await api(`/docker/containers/${id}?force=true`, { method: "DELETE" });
      refetchContainers();
      toast("Container removed", "success");
    } catch (err: any) {
      toast(err.message || "Failed to remove container", "error");
    }
  };

  const removeImage = async (id: string) => {
    if (!await confirm({ message: `Remove image ${id}?`, variant: "danger", confirmLabel: "Remove" })) return;
    try {
      await api(`/docker/images/${id}`, { method: "DELETE" });
      refetchImages();
      toast("Image removed", "success");
    } catch (err: any) {
      toast(err.message || "Failed to remove image", "error");
    }
  };

  const prune = async () => {
    if (!await confirm({ message: "Run docker system prune? This removes unused containers, networks, and dangling images.", variant: "warning", confirmLabel: "Prune" })) return;
    try {
      await api("/docker/prune", { method: "POST" });
      refetchContainers();
      refetchImages();
      toast("Docker pruned", "success");
    } catch (err: any) {
      toast(err.message || "Prune failed", "error");
    }
  };

  const TABS: { id: DockerTab; label: string }[] = [
    { id: "containers", label: "Containers" },
    { id: "images", label: "Images" },
    { id: "compose", label: "Compose" },
    { id: "info", label: "System" },
  ];

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-bold text-fg">Docker</h2>
          <Badge variant="info">{info?.version || "..."}</Badge>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${
                  tab === t.id
                    ? "border-blue/60 bg-blue/10 text-blue"
                    : "border-border text-fg-dim hover:border-blue/30"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <Button size="sm" variant="ghost" onClick={prune}>Prune</Button>
        </div>
      </div>

      {/* Containers */}
      {tab === "containers" && (
        <div className="space-y-2">
          {containers?.length === 0 && (
            <Card><p className="text-sm text-fg-dim p-4 text-center">No containers</p></Card>
          )}
          {containers?.map((c) => (
            <Card key={c.id}>
              <div className="flex items-center justify-between p-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${
                    c.state === "running" ? "bg-green" : "bg-fg-dark"
                  }`} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-fg">{c.name}</span>
                      <Badge variant={c.state === "running" ? "success" : "default"}>{c.state}</Badge>
                    </div>
                    <div className="flex items-center gap-3 text-[10px] text-fg-dark mt-0.5">
                      <span>{c.image}</span>
                      <span>{c.id.slice(0, 12)}</span>
                      {c.ports && <span>{c.ports}</span>}
                    </div>
                    <p className="text-[10px] text-fg-dark">{c.status}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button size="sm" variant="secondary" onClick={() => viewLogs(c.id)}>
                    Logs
                  </Button>
                  {c.state === "running" ? (
                    <>
                      <Button
                        size="sm" variant="secondary"
                        onClick={() => containerAction(c.id, "restart")}
                        disabled={actionLoading === `${c.id}-restart`}
                      >
                        Restart
                      </Button>
                      <Button
                        size="sm" variant="ghost"
                        onClick={() => containerAction(c.id, "stop")}
                        disabled={actionLoading === `${c.id}-stop`}
                      >
                        Stop
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        size="sm" variant="primary"
                        onClick={() => containerAction(c.id, "start")}
                        disabled={actionLoading === `${c.id}-start`}
                      >
                        Start
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => removeContainer(c.id)}>
                        Remove
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </Card>
          ))}

          {/* Container logs */}
          {logs && (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Logs: {logs.id.slice(0, 12)}</CardTitle>
                <Button size="sm" variant="ghost" onClick={() => setLogs(null)}>Close</Button>
              </CardHeader>
              <div className="font-mono text-[10px] leading-4 bg-bg-dark p-3 rounded-b-lg overflow-auto max-h-60">
                {logs.lines.map((l, i) => (
                  <div key={i} className="text-fg-dim whitespace-pre-wrap">{l}</div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Images */}
      {tab === "images" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Images</CardTitle>
            <Badge variant="default">{images?.length ?? 0}</Badge>
          </CardHeader>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border">
                  <th className="text-left p-2 text-fg-dim font-medium">Repository</th>
                  <th className="text-left p-2 text-fg-dim font-medium">Tag</th>
                  <th className="text-left p-2 text-fg-dim font-medium">Size</th>
                  <th className="text-left p-2 text-fg-dim font-medium">ID</th>
                  <th className="text-right p-2 text-fg-dim font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {images?.map((img) => (
                  <tr key={`${img.repository}:${img.tag}`} className="border-b border-border/50 hover:bg-bg-highlight/50">
                    <td className="p-2 text-fg">{img.repository}</td>
                    <td className="p-2 text-cyan">{img.tag}</td>
                    <td className="p-2 text-fg-dim">{img.size}</td>
                    <td className="p-2 text-fg-dark">{img.id.slice(0, 12)}</td>
                    <td className="p-2 text-right">
                      <Button size="sm" variant="ghost" onClick={() => removeImage(img.id)}>
                        Remove
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Compose */}
      {tab === "compose" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Compose Stacks</CardTitle>
          </CardHeader>
          {compose?.length ? (
            <div className="space-y-2">
              {compose.map((s: any, i: number) => (
                <div key={i} className="flex items-center justify-between p-2.5 rounded bg-bg-dark">
                  <div>
                    <span className="text-sm font-medium text-fg">{s.Name}</span>
                    <p className="text-[10px] text-fg-dark">{s.ConfigFiles}</p>
                  </div>
                  <Badge variant={s.Status?.includes("running") ? "success" : "default"}>
                    {s.Status}
                  </Badge>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-fg-dim p-4 text-center">No compose stacks</p>
          )}
        </Card>
      )}

      {/* System info */}
      {tab === "info" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Docker System Usage</CardTitle>
          </CardHeader>
          {info?.usage?.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-border">
                    <th className="text-left p-2 text-fg-dim font-medium">Type</th>
                    <th className="text-left p-2 text-fg-dim font-medium">Count</th>
                    <th className="text-left p-2 text-fg-dim font-medium">Size</th>
                    <th className="text-left p-2 text-fg-dim font-medium">Reclaimable</th>
                  </tr>
                </thead>
                <tbody>
                  {info.usage.map((u) => (
                    <tr key={u.Type} className="border-b border-border/50">
                      <td className="p-2 text-fg">{u.Type}</td>
                      <td className="p-2 text-fg-dim">{u.TotalCount}</td>
                      <td className="p-2 text-fg-dim">{u.Size}</td>
                      <td className="p-2 text-green">{u.Reclaimable}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-fg-dim p-4">Loading...</p>
          )}
        </Card>
      )}
    </div>
  );
}
