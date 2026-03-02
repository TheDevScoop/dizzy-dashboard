import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { api } from "../../lib/api.ts";
import { useConfirm } from "../../contexts/ConfirmContext.tsx";
import { Card, Badge, Spinner, Button } from "../ui/index.ts";
import { McpEditor } from "./McpEditor.tsx";
import { GenerateButton } from "./GenerateButton.tsx";

interface McpServer {
  name: string;
  type: string;
  url?: string;
  command?: string;
  args?: string[];
}

export function McpTab() {
  const { data: servers, loading, refetch } = useApi<McpServer[]>("/mcp");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingServer, setEditingServer] = useState<McpServer | null>(null);
  const confirm = useConfirm();

  const handleEdit = (server: McpServer) => {
    setEditingServer(server);
    setEditorOpen(true);
  };

  const handleNew = () => {
    setEditingServer(null);
    setEditorOpen(true);
  };

  const handleDelete = async (name: string) => {
    if (!await confirm({ message: `Remove MCP server "${name}"?`, variant: "danger", confirmLabel: "Remove" })) return;
    try {
      await api(`/mcp/${name}`, { method: "DELETE" });
      refetch();
    } catch {}
  };

  if (loading) return <Spinner />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Button size="sm" onClick={handleNew}>
          + Add Server
        </Button>
        <GenerateButton type="mcp" onComplete={refetch} />
      </div>

      <div className="space-y-3">
        {servers?.length ? (
          servers.map((s) => (
            <Card key={s.name} className="group">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium">{s.name}</span>
                  <Badge variant="info">{s.type}</Badge>
                </div>
                <div className="flex gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleEdit(s)}
                  >
                    Edit
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleDelete(s.name)}
                    className="text-red hover:text-red"
                  >
                    Delete
                  </Button>
                </div>
              </div>
              {s.url && (
                <p className="text-xs text-fg-dim font-mono mt-1">{s.url}</p>
              )}
              {s.command && (
                <p className="text-xs text-fg-dim font-mono mt-1">
                  {s.command} {s.args?.join(" ")}
                </p>
              )}
            </Card>
          ))
        ) : (
          <p className="text-sm text-fg-dim">No MCP servers configured</p>
        )}
      </div>

      <McpEditor
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        onSaved={refetch}
        editingServer={editingServer}
      />
    </div>
  );
}
