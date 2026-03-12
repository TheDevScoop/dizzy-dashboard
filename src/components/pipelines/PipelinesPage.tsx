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
  result?: string;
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

interface Project {
  name: string;
  path: string;
  description?: string;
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

const TASK_TYPE_BADGE: Record<string, "info" | "warning" | "purple" | "success"> = {
  coding: "info",
  deploy: "warning",
  analyze: "purple",
  orchestrate: "success",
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

function formatDuration(start: string, end?: string): string {
  const s = new Date(start).getTime();
  const e = end ? new Date(end).getTime() : Date.now();
  const secs = Math.floor((e - s) / 1000);
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m ${secs % 60}s`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

export function PipelinesPage() {
  const { data: pipelines, loading, refetch } = useApi<Pipeline[]>("/pipelines", 5000);
  const { data: templates } = useApi<Template[]>("/templates");
  const { data: projects } = useApi<Project[]>("/projects");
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

  // Expanded step result in run viewer
  const [expandedStep, setExpandedStep] = useState<string | null>(null);

  // All runs for status display
  const { data: allRuns } = useApi<PipelineRun[]>(
    pipelines?.length ? `/pipelines/${pipelines[0]?.id}/runs` : null!,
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

  const duplicatePipeline = (p: Pipeline) => {
    setEditId(null);
    setEditName(`${p.name} (copy)`);
    setEditDesc(p.description);
    setEditSteps(p.steps.map((s) => ({ ...s, id: crypto.randomUUID() })));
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
              onClick={() => {
                setViewRunPipelineId(null);
                setExpandedStep(null);
              }}
            >
              Close
            </Button>
          </CardHeader>
          {pipelineRuns.length === 0 ? (
            <p className="text-sm text-fg-dim p-4">No runs yet</p>
          ) : (
            <div className="space-y-4">
              {pipelineRuns.slice(0, 10).map((run) => (
                <div key={run.id} className="border border-border rounded-lg p-4">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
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
                      {run.status === "running" && (
                        <span className="text-xs text-blue">
                          {formatDuration(run.startedAt)} elapsed
                        </span>
                      )}
                      {run.completedAt && (
                        <span className="text-xs text-fg-dark">
                          took {formatDuration(run.startedAt, run.completedAt)}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] text-fg-dark font-mono">
                      {run.id.slice(0, 8)}
                    </span>
                  </div>

                  {/* Step flow */}
                  <div className="space-y-2">
                    {run.steps.map((step, i) => {
                      const isExpanded = expandedStep === `${run.id}-${step.stepId}`;
                      return (
                        <div key={step.stepId}>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedStep(
                                isExpanded ? null : `${run.id}-${step.stepId}`,
                              )
                            }
                            className="w-full flex items-center gap-2 p-2 rounded hover:bg-bg-highlight transition-colors text-left cursor-pointer"
                          >
                            {/* Step number */}
                            <span className="text-[10px] text-fg-dark font-mono w-5 shrink-0">
                              #{i + 1}
                            </span>

                            {/* Status indicator */}
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-medium shrink-0 ${STEP_STATUS_STYLES[step.status]}`}
                            >
                              {step.status}
                            </span>

                            {/* Step name */}
                            <span className="text-sm text-fg flex-1 truncate">
                              {step.stepName || `Step ${i + 1}`}
                            </span>

                            {/* Duration */}
                            {step.startedAt && (
                              <span className="text-[10px] text-fg-dark shrink-0">
                                {formatDuration(
                                  step.startedAt,
                                  step.completedAt,
                                )}
                              </span>
                            )}

                            {/* Running indicator */}
                            {step.status === "running" && (
                              <span className="relative flex h-2 w-2 shrink-0">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue opacity-75" />
                                <span className="relative inline-flex rounded-full h-2 w-2 bg-blue" />
                              </span>
                            )}

                            {/* Expand arrow */}
                            <span className="text-fg-dark text-xs shrink-0">
                              {isExpanded ? "▾" : "▸"}
                            </span>
                          </button>

                          {/* Expanded step details */}
                          {isExpanded && (
                            <div className="ml-7 mt-1 mb-2 p-3 rounded bg-bg-dark border border-border space-y-2">
                              {step.taskId && (
                                <p className="text-[10px] text-fg-dark">
                                  Task ID: <span className="font-mono text-cyan">{step.taskId}</span>
                                </p>
                              )}
                              {step.result && (
                                <div>
                                  <p className="text-[10px] text-fg-dim mb-1">Result</p>
                                  <pre className="text-xs text-fg whitespace-pre-wrap font-mono bg-bg rounded p-2 border border-border max-h-40 overflow-auto">
                                    {step.result}
                                  </pre>
                                </div>
                              )}
                              {step.error && (
                                <div>
                                  <p className="text-[10px] text-red mb-1">Error</p>
                                  <pre className="text-xs text-red whitespace-pre-wrap font-mono bg-red/5 rounded p-2 border border-red/20 max-h-40 overflow-auto">
                                    {step.error}
                                  </pre>
                                </div>
                              )}
                              {!step.result && !step.error && step.status === "pending" && (
                                <p className="text-xs text-fg-dim">Waiting to start...</p>
                              )}
                              {!step.result && !step.error && step.status === "running" && (
                                <div className="flex items-center gap-2">
                                  <Spinner size="sm" />
                                  <p className="text-xs text-blue">Running...</p>
                                </div>
                              )}
                              {!step.result && !step.error && step.status === "skipped" && (
                                <p className="text-xs text-fg-dim">Skipped due to condition</p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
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
        <div className="space-y-3">
          {pipelines.map((p) => (
            <Card key={p.id}>
              <div className="p-3">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-fg">{p.name}</span>
                    <Badge>{p.steps.length} steps</Badge>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button size="sm" onClick={() => runPipeline(p.id)}>
                      Run
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setViewRunPipelineId(p.id)}
                    >
                      Runs
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => duplicatePipeline(p)}
                    >
                      Duplicate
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
                {p.description && (
                  <p className="text-xs text-fg-dim mb-3">{p.description}</p>
                )}
                {/* Step flow visualization */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {p.steps.map((step, i) => (
                    <div key={step.id} className="flex items-center gap-1.5">
                      <div className="flex items-center gap-1 px-2 py-1 rounded bg-bg-dark border border-border">
                        <Badge variant={TASK_TYPE_BADGE[step.taskType] ?? "default"} className="text-[8px]">
                          {step.taskType}
                        </Badge>
                        <span className="text-[11px] text-fg">
                          {step.name || `Step ${i + 1}`}
                        </span>
                        {step.condition !== "always" && (
                          <span className="text-[9px] text-fg-dark">
                            ({CONDITION_LABELS[step.condition]})
                          </span>
                        )}
                      </div>
                      {i < p.steps.length - 1 && (
                        <span className="text-fg-dark text-xs">&rarr;</span>
                      )}
                    </div>
                  ))}
                </div>
                <p className="text-[10px] text-fg-dark mt-2">
                  Updated {formatRelative(p.updatedAt)}
                </p>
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
        size="lg"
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
              <label className="text-xs text-fg-dim">
                Steps ({editSteps.length})
              </label>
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
                  className="border border-border rounded-lg p-3 space-y-2"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-fg-dark font-mono w-5 shrink-0">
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

                  {/* Project selector */}
                  <Select
                    value={step.project ?? ""}
                    onChange={(e) =>
                      updateStep(idx, { project: e.target.value })
                    }
                  >
                    <option value="">Working directory (default: /opt/apps)</option>
                    {projects?.map((p) => (
                      <option key={p.name} value={p.path}>
                        {p.name} ({p.path})
                      </option>
                    ))}
                  </Select>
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
