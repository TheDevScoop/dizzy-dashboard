import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { api } from "../../lib/api.ts";
import { useConfirm } from "../../contexts/ConfirmContext.tsx";
import { Card, Badge, Spinner, Button } from "../ui/index.ts";
import { SkillEditor } from "./SkillEditor.tsx";
import { GenerateButton } from "./GenerateButton.tsx";

interface Skill {
  name: string;
  description?: string;
  trigger?: string;
  hasContent: boolean;
}

export function SkillsTab() {
  const { data: skills, loading, refetch } = useApi<Skill[]>("/skills");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingSkill, setEditingSkill] = useState<Skill | null>(null);
  const confirm = useConfirm();

  const handleEdit = (skill: Skill) => {
    setEditingSkill(skill);
    setEditorOpen(true);
  };

  const handleNew = () => {
    setEditingSkill(null);
    setEditorOpen(true);
  };

  const handleDelete = async (name: string) => {
    if (!await confirm({ message: `Delete skill "${name}"?`, variant: "danger", confirmLabel: "Delete" })) return;
    try {
      await api(`/skills/${name}`, { method: "DELETE" });
      refetch();
    } catch {}
  };

  if (loading) return <Spinner />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Button size="sm" onClick={handleNew}>
          + New Skill
        </Button>
        <GenerateButton type="skill" onComplete={refetch} />
      </div>

      <div className="grid grid-cols-3 gap-3">
        {skills?.map((s) => (
          <Card key={s.name} className="flex flex-col group">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium text-fg">{s.name}</span>
              <div className="flex items-center gap-1.5">
                {s.hasContent ? (
                  <Badge variant="success">active</Badge>
                ) : (
                  <Badge>empty</Badge>
                )}
              </div>
            </div>
            {s.description && (
              <p className="text-xs text-fg-dim line-clamp-2">
                {s.description}
              </p>
            )}
            {s.trigger && (
              <p className="text-xs text-fg-dark mt-1">
                Trigger: {s.trigger}
              </p>
            )}
            <div className="flex gap-1.5 mt-auto pt-3 opacity-0 group-hover:opacity-100 transition-opacity">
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
          </Card>
        ))}
      </div>

      <SkillEditor
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        onSaved={refetch}
        editingSkill={editingSkill}
      />
    </div>
  );
}
