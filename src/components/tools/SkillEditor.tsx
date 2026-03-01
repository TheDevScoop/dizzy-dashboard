import { useState, useEffect } from "react";
import { api } from "../../lib/api.ts";
import { Modal, Button, Input, CodeEditor } from "../ui/index.ts";

interface Props {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  editingSkill?: { name: string; content?: string } | null;
}

export function SkillEditor({ open, onClose, onSaved, editingSkill }: Props) {
  const [name, setName] = useState("");
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const isEdit = !!editingSkill;

  useEffect(() => {
    if (open && editingSkill) {
      setName(editingSkill.name);
      // Fetch full content
      api<{ content: string }>(`/skills/${editingSkill.name}`)
        .then((res) => setContent(res.content ?? ""))
        .catch(() => setContent(""));
    } else if (open) {
      setName("");
      setContent(
        `---\nname: \ndescription: What this skill does and when to use it\nargument-hint: \nuser-invocable: true\nallowed-tools: Read, Grep, Glob, Bash, Write, Edit\n# model: sonnet\n# context: fork\n# agent: Explore\n---\n\n# Skill Name\n\nInstructions here...\n`
      );
    }
    setError("");
  }, [open, editingSkill]);

  const handleSave = async () => {
    if (!name.trim()) {
      setError("Name is required");
      return;
    }
    setSaving(true);
    setError("");
    try {
      if (isEdit) {
        await api(`/skills/${name}`, {
          method: "PUT",
          body: JSON.stringify({ content }),
        });
      } else {
        await api("/skills", {
          method: "POST",
          body: JSON.stringify({ name: name.trim(), content }),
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
      title={isEdit ? `Edit: ${editingSkill?.name}` : "New Skill"}
      size="lg"
    >
      <div className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-fg-dim mb-1.5">
            Skill Name
          </label>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="my-skill"
            disabled={isEdit}
          />
        </div>
        <CodeEditor
          label="SKILL.md Content"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder="---\ndescription: ...\ntrigger: ...\n---\n\n# Instructions"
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
