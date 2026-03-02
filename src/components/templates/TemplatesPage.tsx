import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { api } from "../../lib/api.ts";
import { useToast } from "../../contexts/ToastContext.tsx";
import {
  Card,
  CardHeader,
  CardTitle,
  Badge,
  Button,
  Input,
  Textarea,
  Select,
  Modal,
  Spinner,
} from "../ui/index.ts";

interface Template {
  id: string;
  name: string;
  description: string;
  prompt: string;
  defaultProject?: string;
  taskType: "coding" | "deploy" | "analyze" | "orchestrate";
  variables: string[];
  createdAt: string;
  updatedAt: string;
}

const TYPE_BADGE: Record<string, "info" | "warning" | "purple" | "success"> = {
  coding: "info",
  deploy: "warning",
  analyze: "purple",
  orchestrate: "success",
};

export function TemplatesPage() {
  const { data: templates, loading, refetch } = useApi<Template[]>("/templates");
  const { toast } = useToast();

  // Modal state
  const [editOpen, setEditOpen] = useState(false);
  const [runOpen, setRunOpen] = useState(false);
  const [editing, setEditing] = useState<Template | null>(null);

  // Form state
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [prompt, setPrompt] = useState("");
  const [defaultProject, setDefaultProject] = useState("");
  const [taskType, setTaskType] = useState<string>("coding");
  const [saving, setSaving] = useState(false);

  // Run state
  const [runTemplate, setRunTemplate] = useState<Template | null>(null);
  const [runVars, setRunVars] = useState<Record<string, string>>({});
  const [runProject, setRunProject] = useState("");
  const [running, setRunning] = useState(false);

  const detectedVars = [...(prompt.matchAll(/\{\{(\w+)\}\}/g) || [])]
    .map((m) => m[1])
    .filter((v, i, a) => a.indexOf(v) === i);

  function openCreate() {
    setEditing(null);
    setName("");
    setDescription("");
    setPrompt("");
    setDefaultProject("");
    setTaskType("coding");
    setEditOpen(true);
  }

  function openEdit(t: Template) {
    setEditing(t);
    setName(t.name);
    setDescription(t.description);
    setPrompt(t.prompt);
    setDefaultProject(t.defaultProject ?? "");
    setTaskType(t.taskType);
    setEditOpen(true);
  }

  function openRun(t: Template) {
    setRunTemplate(t);
    setRunVars(Object.fromEntries(t.variables.map((v) => [v, ""])));
    setRunProject(t.defaultProject ?? "");
    setRunOpen(true);
  }

  async function handleSave() {
    setSaving(true);
    try {
      const body: any = { name, description, prompt, taskType };
      if (defaultProject) body.defaultProject = defaultProject;

      if (editing) {
        await api(`/templates/${editing.id}`, {
          method: "PUT",
          body: JSON.stringify(body),
        });
        toast("Template updated", "success");
      } else {
        await api("/templates", {
          method: "POST",
          body: JSON.stringify(body),
        });
        toast("Template created", "success");
      }
      setEditOpen(false);
      refetch();
    } catch (err: any) {
      toast(err.message || "Failed to save template", "error");
    }
    setSaving(false);
  }

  async function handleDelete(t: Template) {
    try {
      await api(`/templates/${t.id}`, { method: "DELETE" });
      toast("Template deleted", "success");
      refetch();
    } catch (err: any) {
      toast(err.message || "Failed to delete template", "error");
    }
  }

  async function handleRun() {
    if (!runTemplate) return;
    setRunning(true);
    try {
      const body: any = { variables: runVars, stream: true };
      if (runProject) body.project = runProject;

      await api(`/templates/${runTemplate.id}/run`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      toast("Task submitted", "success");
      setRunOpen(false);
    } catch (err: any) {
      toast(err.message || "Failed to run template", "error");
    }
    setRunning(false);
  }

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-bold text-fg">Templates</h2>
          {templates && <Badge variant="default">{templates.length}</Badge>}
        </div>
        <Button size="sm" variant="primary" onClick={openCreate}>
          New Template
        </Button>
      </div>

      {loading && !templates ? (
        <div className="flex justify-center py-12">
          <Spinner />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {templates?.map((t) => (
            <Card key={t.id}>
              <div className="p-3">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-medium text-fg">{t.name}</span>
                  <Badge variant={TYPE_BADGE[t.taskType] ?? "default"}>
                    {t.taskType}
                  </Badge>
                </div>
                {t.description && (
                  <p className="text-xs text-fg-dim mb-1">{t.description}</p>
                )}
                <p className="text-xs font-mono text-fg-dark mt-2 truncate">
                  {t.prompt.length > 120
                    ? t.prompt.slice(0, 120) + "..."
                    : t.prompt}
                </p>
                {t.variables.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-2">
                    {t.variables.map((v) => (
                      <Badge key={v} variant="purple">
                        {`{{${v}}}`}
                      </Badge>
                    ))}
                  </div>
                )}
                <div className="flex items-center gap-1 mt-3">
                  <Button size="sm" variant="primary" onClick={() => openRun(t)}>
                    Run
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => openEdit(t)}>
                    Edit
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => handleDelete(t)}>
                    Delete
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title={editing ? "Edit Template" : "New Template"}
        size="lg"
      >
        <div className="space-y-3">
          <div>
            <label className="text-xs text-fg-dim mb-1 block">Name</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Template name"
            />
          </div>
          <div>
            <label className="text-xs text-fg-dim mb-1 block">Description</label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What does this template do?"
            />
          </div>
          <div>
            <label className="text-xs text-fg-dim mb-1 block">Prompt</label>
            <Textarea
              rows={5}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Enter the prompt template..."
            />
            <p className="text-[10px] text-fg-dark mt-1">
              {"Use {{variableName}} for dynamic values"}
            </p>
            {detectedVars.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1">
                {detectedVars.map((v) => (
                  <Badge key={v} variant="purple">
                    {`{{${v}}}`}
                  </Badge>
                ))}
              </div>
            )}
          </div>
          <div>
            <label className="text-xs text-fg-dim mb-1 block">
              Default Project (optional)
            </label>
            <Input
              value={defaultProject}
              onChange={(e) => setDefaultProject(e.target.value)}
              placeholder="/opt/apps/milady"
            />
          </div>
          <div>
            <label className="text-xs text-fg-dim mb-1 block">Task Type</label>
            <Select
              value={taskType}
              onChange={(e: any) => setTaskType(e.target.value)}
            >
              <option value="coding">coding</option>
              <option value="deploy">deploy</option>
              <option value="analyze">analyze</option>
              <option value="orchestrate">orchestrate</option>
            </Select>
          </div>
          <div className="flex items-center justify-end gap-2 pt-2">
            <Button size="sm" variant="ghost" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={handleSave}
              disabled={saving || !name || !prompt}
            >
              {saving ? "Saving..." : "Save"}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Run Modal */}
      <Modal
        open={runOpen}
        onClose={() => setRunOpen(false)}
        title={`Run: ${runTemplate?.name ?? ""}`}
      >
        <div className="space-y-3">
          {runTemplate?.variables.map((v) => (
            <div key={v}>
              <label className="text-xs text-fg-dim mb-1 block">{v}</label>
              <Input
                value={runVars[v] ?? ""}
                onChange={(e) =>
                  setRunVars((prev) => ({ ...prev, [v]: e.target.value }))
                }
                placeholder={`Enter value for {{${v}}}`}
              />
            </div>
          ))}
          <div>
            <label className="text-xs text-fg-dim mb-1 block">
              Project override (optional)
            </label>
            <Input
              value={runProject}
              onChange={(e) => setRunProject(e.target.value)}
              placeholder={runTemplate?.defaultProject || "/opt/apps"}
            />
          </div>
          <div className="flex items-center justify-end gap-2 pt-2">
            <Button size="sm" variant="ghost" onClick={() => setRunOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="primary"
              onClick={handleRun}
              disabled={running}
            >
              {running ? "Submitting..." : "Run Task"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
