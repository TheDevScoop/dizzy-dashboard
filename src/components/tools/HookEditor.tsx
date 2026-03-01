import { useState, useEffect } from "react";
import { api } from "../../lib/api.ts";
import { Modal, Button, Input, Select, CodeEditor } from "../ui/index.ts";

interface Props {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}

const EVENTS = [
  "PreToolUse",
  "PostToolUse",
  "Stop",
  "SessionStart",
  "UserPromptSubmit",
];

export function HookEditor({ open, onClose, onSaved }: Props) {
  const [name, setName] = useState("");
  const [event, setEvent] = useState(EVENTS[0]);
  const [description, setDescription] = useState("");
  const [script, setScript] = useState("#!/bin/bash\n\n");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setName("");
      setEvent(EVENTS[0]);
      setDescription("");
      setScript("#!/bin/bash\n\n");
      setError("");
    }
  }, [open]);

  const handleSave = async () => {
    if (!name.trim()) {
      setError("Name is required");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await api("/hooks", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          event,
          description: description.trim(),
          script,
        }),
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="New Hook" size="lg">
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-fg-dim mb-1.5">
              Hook Name
            </label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="my-hook"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-fg-dim mb-1.5">
              Event
            </label>
            <Select value={event} onChange={(e: any) => setEvent(e.target.value)}>
              {EVENTS.map((ev) => (
                <option key={ev} value={ev}>
                  {ev}
                </option>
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
            placeholder="What this hook does..."
          />
        </div>
        <CodeEditor
          label="Script"
          value={script}
          onChange={(e) => setScript(e.target.value)}
          placeholder="#!/bin/bash"
        />
        {error && <p className="text-xs text-red">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving ? "Saving..." : "Create"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
