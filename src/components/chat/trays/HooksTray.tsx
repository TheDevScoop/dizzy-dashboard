import { useApi } from "../../../hooks/useApi.ts";
import { api } from "../../../lib/api.ts";
import { Badge, Spinner, ToggleSwitch } from "../../ui/index.ts";
import { useState } from "react";

interface Hook {
  plugin: string;
  name: string;
  event: string;
  description: string;
  enabled: boolean;
}

const eventColors: Record<string, "info" | "success" | "warning" | "danger" | "purple" | "default"> = {
  PreToolUse: "warning",
  PostToolUse: "success",
  Stop: "danger",
  SessionStart: "info",
  UserPromptSubmit: "purple",
};

export function HooksTray() {
  const { data: hooks, loading, refetch } = useApi<Hook[]>("/hooks");
  const [toggling, setToggling] = useState<string | null>(null);

  const handleToggle = async (hook: Hook) => {
    setToggling(hook.name);
    try {
      await api(`/hooks/${encodeURIComponent(hook.name)}/toggle`, {
        method: "PUT",
        body: JSON.stringify({ enabled: !hook.enabled }),
      });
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
          <span className="text-[10px] text-fg-dark uppercase tracking-wider font-medium">Hooks</span>
          <a href="/tools" className="text-[10px] text-blue hover:underline">Manage</a>
        </div>
        {(!hooks || hooks.length === 0) && (
          <p className="text-xs text-fg-dark py-1">No hooks found</p>
        )}
        {hooks?.map((hook) => (
          <div
            key={hook.name}
            className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-bg-highlight/50 transition-colors"
          >
            <ToggleSwitch
              checked={hook.enabled}
              onChange={() => handleToggle(hook)}
              disabled={toggling === hook.name}
            />
            <span className="text-xs font-medium text-fg truncate min-w-0">
              {hook.name}
            </span>
            <Badge variant={eventColors[hook.event] || "default"}>
              {hook.event}
            </Badge>
            <span className="text-[10px] text-fg-dark truncate flex-1 min-w-0">
              {hook.description}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
