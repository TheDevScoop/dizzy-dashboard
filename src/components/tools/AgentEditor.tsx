import { useState, useEffect } from "react";
import { api } from "../../lib/api.ts";
import { Modal, Button, Input, Select, CodeEditor } from "../ui/index.ts";

interface AgentData {
  name: string;
  description: string;
  model?: string;
  tools?: string;
  disallowedTools?: string;
  maxTurns?: number;
  isolation?: string;
  color?: string;
  icon?: string;
  content: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  editingAgent?: AgentData | null;
}

const MODELS = ["", "sonnet", "opus", "haiku"];
const COLORS = ["blue", "cyan", "magenta", "orange", "green", "yellow", "red", "purple"];

export function AgentEditor({ open, onClose, onSaved, editingAgent }: Props) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [model, setModel] = useState("");
  const [tools, setTools] = useState("Read, Grep, Glob, Bash, Write, Edit");
  const [disallowedTools, setDisallowedTools] = useState("");
  const [maxTurns, setMaxTurns] = useState("");
  const [isolation, setIsolation] = useState("");
  const [color, setColor] = useState("blue");
  const [icon, setIcon] = useState("◈");
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const isEdit = !!editingAgent;

  useEffect(() => {
    if (open && editingAgent) {
      setName(editingAgent.name);
      setDescription(editingAgent.description ?? "");
      setModel(editingAgent.model ?? "");
      setTools(editingAgent.tools ?? "");
      setDisallowedTools(editingAgent.disallowedTools ?? "");
      setMaxTurns(editingAgent.maxTurns?.toString() ?? "");
      setIsolation(editingAgent.isolation ?? "");
      setColor(editingAgent.color ?? "blue");
      setIcon(editingAgent.icon ?? "◈");
      setContent(editingAgent.content ?? "");
    } else if (open) {
      setName("");
      setDescription("");
      setModel("sonnet");
      setTools("Read, Grep, Glob, Bash, Write, Edit");
      setDisallowedTools("");
      setMaxTurns("20");
      setIsolation("");
      setColor("blue");
      setIcon("◈");
      setContent("You are a specialized agent.\n\nYour role is to...\n");
    }
    setError("");
  }, [open, editingAgent]);

  const handleSave = async () => {
    if (!name.trim()) {
      setError("Name is required");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const payload: any = {
        name: name.trim(),
        description: description.trim(),
        content,
      };
      if (model) payload.model = model;
      if (tools.trim()) payload.tools = tools.trim();
      if (disallowedTools.trim()) payload.disallowedTools = disallowedTools.trim();
      if (maxTurns) payload.maxTurns = parseInt(maxTurns);
      if (isolation) payload.isolation = isolation;
      if (color) payload.color = color;
      if (icon.trim()) payload.icon = icon.trim();

      if (isEdit) {
        await api(`/agents/${editingAgent!.name}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
      } else {
        await api("/agents", {
          method: "POST",
          body: JSON.stringify(payload),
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
      title={isEdit ? `Edit: ${editingAgent?.name}` : "New Subagent"}
      size="lg"
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-fg-dim mb-1.5">
              Name (kebab-case)
            </label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="code-reviewer"
              disabled={isEdit}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-fg-dim mb-1.5">
              Model
            </label>
            <Select value={model} onChange={(e: any) => setModel(e.target.value)}>
              <option value="">default</option>
              {MODELS.filter(Boolean).map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </Select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-fg-dim mb-1.5">
            Description
          </label>
          <Input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Reviews code for quality and security"
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-fg-dim mb-1.5">
              Allowed Tools (comma-separated)
            </label>
            <Input
              value={tools}
              onChange={(e) => setTools(e.target.value)}
              placeholder="Read, Grep, Glob, Bash"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-fg-dim mb-1.5">
              Disallowed Tools
            </label>
            <Input
              value={disallowedTools}
              onChange={(e) => setDisallowedTools(e.target.value)}
              placeholder="Edit, Write"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-fg-dim mb-1.5">
              Max Turns
            </label>
            <Input
              value={maxTurns}
              onChange={(e) => setMaxTurns(e.target.value)}
              type="number"
              placeholder="20"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-fg-dim mb-1.5">
              Isolation
            </label>
            <Select value={isolation} onChange={(e: any) => setIsolation(e.target.value)}>
              <option value="">none</option>
              <option value="worktree">worktree</option>
            </Select>
          </div>
          <div>
            <label className="block text-xs font-medium text-fg-dim mb-1.5">
              Color & Icon
            </label>
            <div className="flex gap-2 items-center">
              <div className="flex gap-1">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    className={`w-5 h-5 rounded-full cursor-pointer transition-all ${
                      color === c ? "ring-2 ring-offset-1 ring-offset-bg-dark" : ""
                    }`}
                    style={{ backgroundColor: `var(--color-${c})` }}
                    title={c}
                  />
                ))}
              </div>
              <Input
                value={icon}
                onChange={(e) => setIcon(e.target.value)}
                className="w-12 text-center text-lg !px-1"
              />
            </div>
          </div>
        </div>

        <CodeEditor
          label="System Prompt (markdown body)"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="You are a specialized agent for..."
          className="min-h-[180px]"
        />

        {error && <p className="text-xs text-red">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? "Saving..." : isEdit ? "Update" : "Create"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
