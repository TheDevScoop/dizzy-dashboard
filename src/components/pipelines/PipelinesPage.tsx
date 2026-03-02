import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { api } from "../../lib/api.ts";
import { useToast } from "../../contexts/ToastContext.tsx";
import { useConfirm } from "../../contexts/ConfirmContext.tsx";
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
import { formatRelative } from "../../lib/format.ts";

interface PipelineStep {
  id: string;
  name: string;
  type: "template" | "custom";
  templateId?: string;
  customPrompt?: string;
  project?: string;
  taskType: "coding" | "deploy" | "analyze" | "orchestrate";
  condition: "always" | "on_success" | "on_failure";
}

interface Pipeline {
  id: string;
  name: string;
  description: string;
  steps: PipelineStep[];
  createdAt: string;
  updatedAt: string;
}

interface StepResult {
  stepId: string;
  stepName: string;
  status: "pending" | "running" | "completed" | "failed" | "skipped";
  taskId?: string;
  error?: string;
  startedAt?: string;
  completedAt?: string;
}

interface PipelineRun {
  id: string;
  pipelineId: string;
  pipelineName: string;
  status: "running" | "completed" | "failed";
  steps: StepResult[];
  startedAt: string;
  completedAt?: string;
}

interface Template {
  id: string;
  name: string;
}

const STEP_STATUS_STYLES: Record<string, string> = {
  pending: "bg-bg-highlight text-fg-dim",
  running: "bg-blue/15 text-blue",
  completed: "bg-green/15 text-green",
  failed: "bg-red/15 text-red",
  skipped: "bg-bg-highlight text-fg-dark",
};

const CONDITION_LABELS: Record<string, string> = {
  always: "Always",
  on_success: "On Success",
  on_failure: "On Failure",
};

function emptyStep(): PipelineStep {
  return {
    id: crypto.randomUUID(),
    name: "",
    type: "custom",
    customPrompt: "",
    taskType: "coding",
    condition: "always",
  };
}

export function PipelinesPage() {
  const { data: pipelines, loading, refetch } = useApi<Pipeline[]>("/pipelines", 5000);
  const { data: templates } = useApi<Template[]>("/templates");
  const { toast } = useToast();
  const confirm = useConfirm();

  const [showEditor, setShowEditor] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editSteps, setEditSteps] = useState<PipelineStep[]>([emptyStep()]);
  const [saving, setSaving] = useState(false);

  const [viewRunPipelineId, setViewRunPipelineId] = useState<string | null>(null);
  const { data: pipelineRuns } = useApi<PipelineRun[]>(
    viewRunPipelineId ? `/pipelines/${viewRunPipelineId}/runs` : null!,
    viewRunPipelineId ? 3000 : undefined,
  );

  const resetEditor = () => {
    setEditId(null);
    setEditName("");
    setEditDesc("");
    setEditSteps([emptyStep()]);
  };

  const openCreate = () => {
    resetEditor();
    setShowEditor(true);
  };

  const openEdit = (p: Pipeline) => {
    setEditId(p.id);
    setEditName(p.name);
    setEditDesc(p.description);
    setEditSteps(p.steps.length ? p.steps : [emptyStep()]);
    setShowEditor(true);
  };

  const savePipeline = async () => {
    setSaving(true);
    try {
      const body = {
        name: editName,
        description: editDesc,
        steps: editSteps.filter((s) => s.name || s.customPrompt || s.templateId),
      };
      if (editId) {
        await api(`/pipelines/${editId}`, {
          method: "PUT",
          body: JSON.stringify(body),
        });
        toast("Pipeline updated", "success");
      } else {
        await api("/pipelines", {
          method: "POST",
          body: JSON.stringify(body),
        });
        toast("Pipeline created", "success");
      }
      setShowEditor(false);
      resetEditor();
      refetch();
    } catch (err: any) {
      toast(err.message || "Failed to save pipeline", "error");
    }
    setSaving(false);
  };

  const removePipeline = async (id: string) => {
    if (
      !(await confirm({
        message: "Delete this pipeline?",
        variant: "danger",
        confirmLabel: "Delete",
      }))
    )
      return;
    try {
      await api(`/pipelines/${id}`, { method: "DELETE" });
      refetch();
      toast("Pipeline deleted", "success");
    } catch (err: any) {
      toast(err.message || "Failed to delete", "error");
    }
  };

  const runPipeline = async (id: string) => {
    try {
      await api(`/pipelines/${id}/run`, { method: "POST" });
      toast("Pipeline started", "success");
      setViewRunPipelineId(id);
    } catch (err: any) {
      toast(err.message || "Failed to start pipeline", "error");
    }
  };

  const updateStep = (idx: number, updates: Partial<PipelineStep>) => {
    setEditSteps((prev) =>
      prev.map((s, i) => (i === idx ? { ...s, ...updates } : s)),
    );
  };

  const removeStep = (idx: number) => {
    setEditSteps((prev) => prev.filter((_, i) => i !== idx));
  };

  const moveStep = (idx: number, dir: -1 | 1) => {
    setEditSteps((prev) => {
      const arr = [...prev];
      const newIdx = idx + dir;
      if (newIdx < 0 || newIdx >= arr.length) return arr;
      [arr[idx], arr[newIdx]] = [arr[newIdx], arr[idx]];
      return arr;
    });
  };

  if (loading) return <Spinner />;

  return (
    <div className="space-y-6 max-w-6xl">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-bold text-fg">Pipelines</h2>
          <Badge>{pipelines?.length ?? 0}</Badge>
        </div>
        <Button size="sm" onClick={openCreate}>
          New Pipeline
        </Button>
      </div>

      {/* Pipeline run viewer */}
      {viewRunPipelineId && pipelineRuns && (
        <Card>
          <CardHeader>
            <CardTitle>
              Pipeline Runs: {pipelines?.find((p) => p.id === viewRunPipelineId)?.name}
            </CardTitle>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setViewRunPipelineId(null)}
            >
              Close
            </Button>
          </CardHeader>
          {pipelineRuns.length === 0 ? (
            <p className="text-sm text-fg-dim">No runs yet</p>
          ) : (
            <div className="space-y-3">
              {pipelineRuns.slice(0, 5).map((run) => (
                <div key={run.id} className="border border-border rounded p-3">
                  <div className="flex items-center gap-2 mb-2">
                    <Badge
                      variant={
                        run.status === "completed"
                          ? "success"
                          : run.status === "failed"
                            ? "danger"
                            : "warning"
                      }
                    >
                      {run.status}
                    </Badge>
                    <span className="text-xs text-fg-dim">
                      {formatRelative(run.startedAt)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    {run.steps.map((step, i) => (
                      <div key={step.stepId} className="flex items-center gap-1">
                        <div
                          className={`px-2 py-1 rounded text-[10px] font-medium ${STEP_STATUS_STYLES[step.status]}`}
                          title={step.error || step.stepName}
                        >
                          {step.stepName || `Step ${i + 1}`}
                        </div>
                        {i < run.steps.length - 1 && (
                          <span className="text-fg-dark text-xs">&rarr;</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* Pipeline list */}
      {!pipelines?.length ? (
        <Card>
          <p className="text-sm text-fg-dim text-center p-6">
            No pipelines yet. Create one to chain agent tasks together.
          </p>
        </Card>
      ) : (
        <div className="space-y-2">
          {pipelines.map((p) => (
            <Card key={p.id}>
              <div className="flex items-center justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-sm font-medium text-fg">
                      {p.name}
                    </span>
                    <Badge>{p.steps.length} steps</Badge>
                  </div>
                  {p.description && (
                    <p className="text-xs text-fg-dim mb-2">{p.description}</p>
                  )}
                  <div className="flex items-center gap-1">
                    {p.steps.map((step, i) => (
                      <div key={step.id} className="flex items-center gap-1">
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-bg-dark text-fg-dim">
                          {step.name || `Step ${i + 1}`}
                        </span>
                        {i < p.steps.length - 1 && (
                          <span className="text-fg-dark text-[10px]">&rarr;</span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0 ml-3">
                  <Button size="sm" onClick={() => runPipeline(p.id)}>
                    Run
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setViewRunPipelineId(p.id)}
                  >
                    Runs
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => openEdit(p)}
                  >
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => removePipeline(p.id)}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Editor modal */}
      <Modal
        open={showEditor}
        onClose={() => {
          setShowEditor(false);
          resetEditor();
        }}
        title={editId ? "Edit Pipeline" : "New Pipeline"}
      >
        <div className="space-y-4">
          <div>
            <label className="text-xs text-fg-dim block mb-1">Name</label>
            <Input
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              placeholder="Deploy to Production"
            />
          </div>
          <div>
            <label className="text-xs text-fg-dim block mb-1">
              Description
            </label>
            <Input
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              placeholder="Run tests, build, deploy, verify"
            />
          </div>

          {/* Steps */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs text-fg-dim">Steps</label>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setEditSteps((prev) => [...prev, emptyStep()])}
              >
                + Add Step
              </Button>
            </div>
            <div className="space-y-3">
              {editSteps.map((step, idx) => (
                <div
                  key={step.id}
                  className="border border-border rounded p-3 space-y-2"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-fg-dark font-mono w-5">
                      #{idx + 1}
                    </span>
                    <Input
                      value={step.name}
                      onChange={(e) =>
                        updateStep(idx, { name: e.target.value })
                      }
                      placeholder="Step name"
                      className="flex-1 text-xs"
                    />
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => moveStep(idx, -1)}
                      disabled={idx === 0}
                    >
                      &uarr;
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => moveStep(idx, 1)}
                      disabled={idx === editSteps.length - 1}
                    >
                      &darr;
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => removeStep(idx)}
                      disabled={editSteps.length <= 1}
                    >
                      &times;
                    </Button>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <Select
                      value={step.type}
                      onChange={(e) =>
                        updateStep(idx, {
                          type: e.target.value as "template" | "custom",
                        })
                      }
                    >
                      <option value="custom">Custom Prompt</option>
                      <option value="template">Template</option>
                    </Select>
                    <Select
                      value={step.taskType}
                      onChange={(e) =>
                        updateStep(idx, { taskType: e.target.value as any })
                      }
                    >
                      <option value="coding">Coding</option>
                      <option value="deploy">Deploy</option>
                      <option value="analyze">Analyze</option>
                      <option value="orchestrate">Orchestrate</option>
                    </Select>
                    <Select
                      value={step.condition}
                      onChange={(e) =>
                        updateStep(idx, { condition: e.target.value as any })
                      }
                    >
                      {Object.entries(CONDITION_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </Select>
                  </div>

                  {step.type === "custom" ? (
                    <Textarea
                      value={step.customPrompt ?? ""}
                      onChange={(e) =>
                        updateStep(idx, { customPrompt: e.target.value })
                      }
                      placeholder="What should this step do? Use {{prev.result}} for previous step output."
                      rows={2}
                      className="text-xs"
                    />
                  ) : (
                    <Select
                      value={step.templateId ?? ""}
                      onChange={(e) =>
                        updateStep(idx, { templateId: e.target.value })
                      }
                    >
                      <option value="">Select template...</option>
                      {templates?.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </Select>
                  )}

                  <Input
                    value={step.project ?? ""}
                    onChange={(e) =>
                      updateStep(idx, { project: e.target.value })
                    }
                    placeholder="Working directory (optional, e.g. /opt/apps/milady)"
                    className="text-xs font-mono"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="ghost"
              onClick={() => {
                setShowEditor(false);
                resetEditor();
              }}
            >
              Cancel
            </Button>
            <Button
              onClick={savePipeline}
              disabled={saving || !editName.trim()}
            >
              {saving ? "Saving..." : editId ? "Update" : "Create"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
