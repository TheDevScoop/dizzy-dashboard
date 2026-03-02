import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { api } from "../../lib/api.ts";
import { useToast } from "../../contexts/ToastContext.tsx";
import { useConfirm } from "../../contexts/ConfirmContext.tsx";
import { Badge, Spinner, Button, ToggleSwitch } from "../ui/index.ts";
import { HookEditor } from "./HookEditor.tsx";
import { GenerateButton } from "./GenerateButton.tsx";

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

export function HooksTab() {
  const { data: hooks, loading, refetch } = useApi<Hook[]>("/hooks");
  const [editorOpen, setEditorOpen] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);
  const { toast } = useToast();
  const confirm = useConfirm();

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

  const handleDelete = async (name: string) => {
    if (!await confirm({ message: `Delete hook "${name}"? Only custom hooks can be deleted.`, variant: "danger", confirmLabel: "Delete" })) return;
    try {
      await api(`/hooks/${encodeURIComponent(name)}`, { method: "DELETE" });
      refetch();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Cannot delete this hook", "error");
    }
  };

  if (loading) return <Spinner />;

  // Group by plugin
  const grouped = new Map<string, Hook[]>();
  hooks?.forEach((h) => {
    const list = grouped.get(h.plugin) ?? [];
    list.push(h);
    grouped.set(h.plugin, list);
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Button size="sm" onClick={() => setEditorOpen(true)}>
          + New Hook
        </Button>
        <GenerateButton type="hook" onComplete={refetch} />
      </div>

      {grouped.size === 0 && (
        <p className="text-sm text-fg-dim">No hooks found</p>
      )}

      {Array.from(grouped.entries()).map(([plugin, pluginHooks]) => (
        <div key={plugin} className="space-y-1">
          <h3 className="text-xs font-semibold text-fg-dim uppercase tracking-wider mb-2">
            {plugin}
          </h3>
          {pluginHooks.map((hook) => (
            <div
              key={hook.name}
              className="flex items-center gap-2 px-3 py-2 rounded-lg bg-bg border border-border group"
            >
              <ToggleSwitch
                checked={hook.enabled}
                onChange={() => handleToggle(hook)}
                disabled={toggling === hook.name}
              />
              <span className="text-sm font-medium text-fg truncate min-w-0">
                {hook.name}
              </span>
              <Badge variant={eventColors[hook.event] || "default"}>
                {hook.event}
              </Badge>
              <span className="text-xs text-fg-dark truncate flex-1 min-w-0">
                {hook.description}
              </span>
              {hook.plugin === "dizzy-custom" && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleDelete(hook.name)}
                  className="opacity-0 group-hover:opacity-100 text-red hover:text-red"
                >
                  Delete
                </Button>
              )}
            </div>
          ))}
        </div>
      ))}

      <HookEditor
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        onSaved={refetch}
      />
    </div>
  );
}
