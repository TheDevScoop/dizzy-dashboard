import { useState, useEffect } from "react";
import { api } from "../../lib/api.ts";
import { Modal, Button, Input, Select } from "../ui/index.ts";

interface McpServer {
  name: string;
  type: string;
  url?: string;
  command?: string;
  args?: string[];
}

interface Props {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  editingServer?: McpServer | null;
}

export function McpEditor({ open, onClose, onSaved, editingServer }: Props) {
  const [name, setName] = useState("");
  const [type, setType] = useState<"sse" | "stdio">("sse");
  const [url, setUrl] = useState("");
  const [command, setCommand] = useState("");
  const [args, setArgs] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const isEdit = !!editingServer;

  useEffect(() => {
    if (open && editingServer) {
      setName(editingServer.name);
      setType(editingServer.type === "stdio" ? "stdio" : "sse");
      setUrl(editingServer.url ?? "");
      setCommand(editingServer.command ?? "");
      setArgs(editingServer.args?.join(" ") ?? "");
    } else if (open) {
      setName("");
      setType("sse");
      setUrl("");
      setCommand("");
      setArgs("");
    }
    setError("");
  }, [open, editingServer]);

  const handleSave = async () => {
    if (!name.trim()) {
      setError("Name is required");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const config: any = {};
      if (type === "sse") {
        if (!url.trim()) {
          setError("URL is required for SSE servers");
          setSaving(false);
          return;
        }
        config.type = "sse";
        config.url = url.trim();
      } else {
        if (!command.trim()) {
          setError("Command is required for stdio servers");
          setSaving(false);
          return;
        }
        config.command = command.trim();
        if (args.trim()) {
          config.args = args.trim().split(/\s+/);
        }
      }

      if (isEdit) {
        await api(`/mcp/${editingServer!.name}`, {
          method: "PUT",
          body: JSON.stringify(config),
        });
      } else {
        await api("/mcp", {
          method: "POST",
          body: JSON.stringify({ name: name.trim(), ...config }),
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? `Edit: ${editingServer?.name}` : "New MCP Server"}
    >
      <div className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-fg-dim mb-1.5">
            Server Name
          </label>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="my-server"
            disabled={isEdit}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-fg-dim mb-1.5">
            Type
          </label>
          <Select
            value={type}
            onChange={(e: any) => setType(e.target.value)}
          >
            <option value="sse">SSE</option>
            <option value="stdio">stdio</option>
          </Select>
        </div>
        {type === "sse" ? (
          <div>
            <label className="block text-xs font-medium text-fg-dim mb-1.5">
              URL
            </label>
            <Input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.com/sse"
            />
          </div>
        ) : (
          <>
            <div>
              <label className="block text-xs font-medium text-fg-dim mb-1.5">
                Command
              </label>
              <Input
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                placeholder="npx"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-fg-dim mb-1.5">
                Args (space-separated)
              </label>
              <Input
                value={args}
                onChange={(e) => setArgs(e.target.value)}
                placeholder="-y @modelcontextprotocol/server-filesystem /tmp"
              />
            </div>
          </>
        )}
        {error && <p className="text-xs text-red">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? "Saving..." : isEdit ? "Update" : "Add"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
