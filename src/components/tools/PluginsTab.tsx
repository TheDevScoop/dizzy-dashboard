import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { api } from "../../lib/api.ts";
import { Card, Badge, Spinner, ToggleSwitch } from "../ui/index.ts";

interface Plugin {
  name: string;
  description: string;
  version: string;
  author: string;
  hasHooks: boolean;
  hasMcp: boolean;
  hasSkills: boolean;
  enabled: boolean;
}

export function PluginsTab() {
  const { data: plugins, loading, refetch } = useApi<Plugin[]>("/plugins");
  const [toggling, setToggling] = useState<string | null>(null);

  const handleToggle = async (plugin: Plugin) => {
    setToggling(plugin.name);
    try {
      await api(`/plugins/${plugin.name}/toggle`, {
        method: "PUT",
        body: JSON.stringify({ enabled: !plugin.enabled }),
      });
      await refetch();
    } finally {
      setToggling(null);
    }
  };

  if (loading) return <Spinner />;

  const enabledCount = plugins?.filter((p) => p.enabled).length ?? 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-fg-dark">
          {enabledCount} of {plugins?.length ?? 0} plugins enabled — managed in ~/.claude/settings.local.json
        </p>
      </div>

      <div className="space-y-2">
        {plugins?.map((p) => (
          <Card key={p.name} className="flex items-center gap-3">
            <ToggleSwitch
              checked={p.enabled}
              onChange={() => handleToggle(p)}
              disabled={toggling === p.name}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-fg">{p.name}</span>
                {p.version && (
                  <span className="text-[10px] text-fg-dark">v{p.version}</span>
                )}
              </div>
              {p.description && (
                <p className="text-xs text-fg-dim truncate">{p.description}</p>
              )}
            </div>
            <div className="flex gap-1 shrink-0">
              {p.hasHooks && <Badge variant="warning">hooks</Badge>}
              {p.hasMcp && <Badge variant="info">mcp</Badge>}
              {p.hasSkills && <Badge variant="success">skills</Badge>}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
