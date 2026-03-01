import { useApi } from "../../../hooks/useApi.ts";
import { api } from "../../../lib/api.ts";
import { Badge, StatusDot, Spinner, ToggleSwitch } from "../../ui/index.ts";
import { useState } from "react";

interface McpServer {
  name: string;
  type: string;
  url?: string;
  command?: string;
  enabled: boolean;
}

const STORAGE_KEY = "dizzy:disabled-mcp-servers";

function getDisabledCache(): Record<string, any> {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

function setDisabledCache(cache: Record<string, any>) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
}

function getServersMap(config: any): Record<string, any> {
  if (!config) return {};
  // Handle both { mcpServers: {...} } and flat { name: config } formats
  if (config.mcpServers) return config.mcpServers;
  // Filter out non-object entries (shouldn't happen but be safe)
  const map: Record<string, any> = {};
  for (const [k, v] of Object.entries(config)) {
    if (v && typeof v === "object") map[k] = v;
  }
  return map;
}

function parseMcpConfig(config: any): McpServer[] {
  const servers = getServersMap(config);
  return Object.entries(servers).map(([name, cfg]: [string, any]) => {
    const type = cfg.url ? "SSE" : "stdio";
    const url = cfg.url || cfg.command || "";
    return { name, type, url, enabled: true };
  });
}

export function McpTray() {
  const { data: mcpConfig, loading, refetch } = useApi<any>("/config/mcp");
  const [toggling, setToggling] = useState<string | null>(null);

  const servers = parseMcpConfig(mcpConfig);

  // Merge in disabled servers from localStorage
  const disabledCache = getDisabledCache();
  const disabledServers: McpServer[] = Object.entries(disabledCache).map(
    ([name, cfg]: [string, any]) => ({
      name,
      type: cfg.url ? "SSE" : "stdio",
      url: cfg.url || cfg.command || "",
      enabled: false,
    })
  );

  // Combined list: active + disabled (deduped)
  const activeNames = new Set(servers.map((s) => s.name));
  const allServers = [
    ...servers,
    ...disabledServers.filter((s) => !activeNames.has(s.name)),
  ];

  const handleToggle = async (server: McpServer) => {
    setToggling(server.name);
    try {
      const serversMap = getServersMap(mcpConfig);

      if (server.enabled) {
        // Disable: remove from .mcp.json, cache config in localStorage
        const cache = getDisabledCache();
        cache[server.name] = serversMap[server.name];
        setDisabledCache(cache);

        const { [server.name]: _, ...rest } = serversMap;
        await api("/config/mcp", { method: "PUT", body: JSON.stringify(rest) });
      } else {
        // Enable: restore from localStorage to .mcp.json
        const cache = getDisabledCache();
        const config = cache[server.name];
        if (!config) return;

        const updated = { ...serversMap, [server.name]: config };
        delete cache[server.name];
        setDisabledCache(cache);
        await api("/config/mcp", { method: "PUT", body: JSON.stringify(updated) });
      }
      await refetch();
    } finally {
      setToggling(null);
    }
  };

  if (loading) {
    return (
      <div className="px-4 py-3 border-b border-border bg-bg-dark/50">
        <Spinner />
      </div>
    );
  }

  return (
    <div className="border-b border-border bg-bg-dark/50 max-h-64 overflow-y-auto">
      <div className="px-3 py-2 space-y-1">
        <div className="flex items-center justify-between pb-1">
          <span className="text-[10px] text-fg-dark uppercase tracking-wider font-medium">MCP Servers</span>
          <a href="/tools" className="text-[10px] text-blue hover:underline">Manage</a>
        </div>
        {allServers.length === 0 && (
          <p className="text-xs text-fg-dark py-1">No MCP servers configured</p>
        )}
        {allServers.map((server) => (
          <div
            key={server.name}
            className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-bg-highlight/50 transition-colors"
          >
            <StatusDot status={server.enabled ? "online" : "offline"} />
            <span className="text-xs font-medium text-fg min-w-0 truncate">
              {server.name}
            </span>
            <Badge variant={server.type === "SSE" ? "info" : "default"}>
              {server.type}
            </Badge>
            <span className="text-[10px] text-fg-dark truncate flex-1 min-w-0">
              {server.url}
            </span>
            <ToggleSwitch
              checked={server.enabled}
              onChange={() => handleToggle(server)}
              disabled={toggling === server.name}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
