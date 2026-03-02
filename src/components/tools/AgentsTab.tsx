import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { api } from "../../lib/api.ts";
import { useConfirm } from "../../contexts/ConfirmContext.tsx";
import { Card, Badge, Spinner, Button } from "../ui/index.ts";
import { AgentEditor } from "./AgentEditor.tsx";
import { GenerateButton } from "./GenerateButton.tsx";

interface Agent {
  name: string;
  description: string;
  model?: string;
  tools?: string;
  maxTurns?: number;
  isolation?: string;
  color?: string;
  icon?: string;
  content: string;
  filename: string;
}

export function AgentsTab() {
  const { data: agents, loading, refetch } = useApi<Agent[]>("/agents");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingAgent, setEditingAgent] = useState<Agent | null>(null);
  const confirm = useConfirm();

  const handleEdit = (agent: Agent) => {
    setEditingAgent(agent);
    setEditorOpen(true);
  };

  const handleNew = () => {
    setEditingAgent(null);
    setEditorOpen(true);
  };

  const handleDelete = async (name: string) => {
    if (!await confirm({ message: `Delete subagent "${name}"?`, variant: "danger", confirmLabel: "Delete" })) return;
    try {
      await api(`/agents/${name}`, { method: "DELETE" });
      refetch();
    } catch {}
  };

  if (loading) return <Spinner />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <Button size="sm" onClick={handleNew}>
            + New Subagent
          </Button>
          <span className="text-xs text-fg-dark ml-3">
            ~/.claude/agents/*.md — native Claude Code format
          </span>
        </div>
        <GenerateButton type="persona" onComplete={refetch} />
      </div>

      <div className="grid grid-cols-3 gap-3">
        {agents?.length ? (
          agents.map((a) => (
            <Card key={a.name} className="flex flex-col group">
              <div className="flex items-center gap-2 mb-2">
                <span
                  className="text-lg"
                  style={{ color: a.color ? `var(--color-${a.color})` : undefined }}
                >
                  {a.icon || "◈"}
                </span>
                <div className="min-w-0 flex-1">
                  <span className="text-sm font-medium text-fg block truncate">
                    {a.name}
                  </span>
                </div>
                <div className="flex gap-1">
                  {a.model && <Badge variant="info">{a.model}</Badge>}
                  {a.isolation === "worktree" && <Badge variant="purple">worktree</Badge>}
                </div>
              </div>
              {a.description && (
                <p className="text-xs text-fg-dim line-clamp-2">
                  {a.description}
                </p>
              )}
              {a.tools && (
                <p className="text-xs text-fg-dark mt-1 font-mono truncate">
                  {a.tools}
                </p>
              )}
              <div className="flex gap-1.5 mt-auto pt-3 opacity-0 group-hover:opacity-100 transition-opacity">
                <Button variant="ghost" size="sm" onClick={() => handleEdit(a)}>
                  Edit
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleDelete(a.name)}
                  className="text-red hover:text-red"
                >
                  Delete
                </Button>
              </div>
            </Card>
          ))
        ) : (
          <div className="col-span-3 text-center py-8">
            <p className="text-fg-dim text-sm mb-2">No subagents defined</p>
            <p className="text-fg-dark text-xs">
              Create custom subagents with specialized system prompts, tool access, and model selection
            </p>
          </div>
        )}
      </div>

      <AgentEditor
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        onSaved={refetch}
        editingAgent={editingAgent}
      />
    </div>
  );
}
