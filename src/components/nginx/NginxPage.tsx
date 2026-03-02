import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { api } from "../../lib/api.ts";
import { useToast } from "../../contexts/ToastContext.tsx";
import { Card, CardHeader, CardTitle, Badge, Button } from "../ui/index.ts";

interface SiteInfo {
  name: string;
  enabled: boolean;
  serverNames: string[];
  listenPorts: string[];
  proxyPass?: string;
  root?: string;
  ssl: boolean;
  config: string;
}

interface SSLCert {
  name: string;
  domains: string[];
  expiry: string;
  path: string;
}

interface NginxStatus {
  status: string;
  configTest: string;
  version: string;
  connections: number;
}

type NginxTab = "sites" | "ssl" | "status";

export function NginxPage() {
  const [tab, setTab] = useState<NginxTab>("sites");
  const { data: sites, refetch: refetchSites } = useApi<SiteInfo[]>("/nginx/sites", 30_000);
  const { data: certs } = useApi<SSLCert[]>("/nginx/ssl", 60_000);
  const { data: status, refetch: refetchStatus } = useApi<NginxStatus>("/nginx/status", 10_000);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [reloading, setReloading] = useState(false);
  const { toast } = useToast();

  const toggleSite = async (name: string, enable: boolean) => {
    try {
      await api(`/nginx/sites/${name}/${enable ? "enable" : "disable"}`, { method: "POST" });
      refetchSites();
      refetchStatus();
      toast(`Site ${enable ? "enabled" : "disabled"}`, "success");
    } catch (err: any) {
      toast(err.message || `Failed to ${enable ? "enable" : "disable"} site`, "error");
    }
  };

  const reload = async () => {
    setReloading(true);
    try {
      await api("/nginx/reload", { method: "POST" });
      refetchStatus();
      toast("Nginx reloaded", "success");
    } catch (err: any) {
      toast(err.message || "Nginx reload failed", "error");
    }
    setReloading(false);
  };

  const TABS: { id: NginxTab; label: string }[] = [
    { id: "sites", label: "Sites" },
    { id: "ssl", label: "SSL Certs" },
    { id: "status", label: "Status" },
  ];

  return (
    <div className="space-y-4 max-w-5xl">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-bold text-fg">Nginx Manager</h2>
          {status && (
            <Badge variant={status.status === "active" ? "success" : "danger"}>
              {status.status}
            </Badge>
          )}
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
          <Button size="sm" variant="secondary" onClick={reload} disabled={reloading}>
            {reloading ? "Reloading..." : "Reload"}
          </Button>
        </div>
      </div>

      {/* Sites */}
      {tab === "sites" && (
        <div className="space-y-2">
          {sites?.length === 0 && (
            <Card><p className="text-sm text-fg-dim p-4 text-center">No sites configured</p></Card>
          )}
          {sites?.map((site) => (
            <Card key={site.name}>
              <div className="p-3">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${site.enabled ? "bg-green" : "bg-fg-dark"}`} />
                    <span className="text-sm font-medium text-fg">{site.name}</span>
                    {site.ssl && <Badge variant="success">SSL</Badge>}
                    {!site.enabled && <Badge variant="default">disabled</Badge>}
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setExpanded(expanded === site.name ? null : site.name)}
                    >
                      {expanded === site.name ? "Hide Config" : "View Config"}
                    </Button>
                    <Button
                      size="sm"
                      variant={site.enabled ? "ghost" : "primary"}
                      onClick={() => toggleSite(site.name, !site.enabled)}
                    >
                      {site.enabled ? "Disable" : "Enable"}
                    </Button>
                  </div>
                </div>
                <div className="flex items-center gap-4 text-[10px] text-fg-dark">
                  {site.serverNames.length > 0 && (
                    <span>Domains: <span className="text-cyan">{site.serverNames.join(", ")}</span></span>
                  )}
                  <span>Listen: {site.listenPorts.join(", ")}</span>
                  {site.proxyPass && <span>Proxy: <span className="text-magenta">{site.proxyPass}</span></span>}
                  {site.root && <span>Root: {site.root}</span>}
                </div>
                {expanded === site.name && (
                  <pre className="mt-3 font-mono text-[10px] leading-4 bg-bg-dark p-3 rounded overflow-auto max-h-60 text-fg-dim border border-border">
                    {site.config}
                  </pre>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* SSL Certs */}
      {tab === "ssl" && (
        <div className="space-y-2">
          {!certs?.length ? (
            <Card><p className="text-sm text-fg-dim p-4 text-center">No SSL certificates found</p></Card>
          ) : certs.map((cert) => {
            const expDate = new Date(cert.expiry);
            const daysLeft = Math.floor((expDate.getTime() - Date.now()) / 86400000);
            return (
              <Card key={cert.name}>
                <div className="p-3">
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-sm font-medium text-fg">{cert.name}</span>
                    <Badge variant={daysLeft < 14 ? "danger" : daysLeft < 30 ? "warning" : "success"}>
                      {daysLeft}d remaining
                    </Badge>
                  </div>
                  <div className="text-[10px] text-fg-dark space-y-0.5">
                    <p>Domains: <span className="text-cyan">{cert.domains.join(", ")}</span></p>
                    <p>Expires: {cert.expiry}</p>
                    <p>Path: {cert.path}</p>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Status */}
      {tab === "status" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Nginx Status</CardTitle>
          </CardHeader>
          {status ? (
            <div className="space-y-3 p-1">
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-bg-dark rounded-lg p-3 border border-border">
                  <p className="text-[10px] text-fg-dim mb-0.5">Status</p>
                  <p className="text-sm font-medium text-fg">{status.status}</p>
                </div>
                <div className="bg-bg-dark rounded-lg p-3 border border-border">
                  <p className="text-[10px] text-fg-dim mb-0.5">Active Connections</p>
                  <p className="text-sm font-medium text-fg">{status.connections}</p>
                </div>
              </div>
              <div className="bg-bg-dark rounded-lg p-3 border border-border">
                <p className="text-[10px] text-fg-dim mb-0.5">Version</p>
                <p className="text-xs text-fg">{status.version}</p>
              </div>
              <div className="bg-bg-dark rounded-lg p-3 border border-border">
                <p className="text-[10px] text-fg-dim mb-0.5">Config Test</p>
                <pre className="text-[10px] text-fg-dim font-mono whitespace-pre-wrap">{status.configTest}</pre>
              </div>
            </div>
          ) : (
            <p className="text-sm text-fg-dim p-4">Loading...</p>
          )}
        </Card>
      )}
    </div>
  );
}
