import { Hono } from "hono";
import { readFileSync, writeFileSync, mkdirSync } from "fs";

const DATA_DIR = "/opt/apps/dizzy-dashboard/data";
const PIPELINES_PATH = `${DATA_DIR}/pipelines.json`;
const RUNS_PATH = `${DATA_DIR}/pipeline-runs.json`;
const AGENT_SERVICE = "http://localhost:3100";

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

function ensureDir(): void {
  mkdirSync(DATA_DIR, { recursive: true });
}

function readPipelines(): Pipeline[] {
  try {
    return JSON.parse(readFileSync(PIPELINES_PATH, "utf-8"));
  } catch {
    return [];
  }
}

function writePipelines(p: Pipeline[]): void {
  ensureDir();
  writeFileSync(PIPELINES_PATH, JSON.stringify(p, null, 2) + "\n");
}

function readRuns(): PipelineRun[] {
  try {
    return JSON.parse(readFileSync(RUNS_PATH, "utf-8"));
  } catch {
    return [];
  }
}

function writeRuns(r: PipelineRun[]): void {
  ensureDir();
  writeFileSync(RUNS_PATH, JSON.stringify(r, null, 2) + "\n");
}

async function pollTaskCompletion(
  taskId: string,
  timeoutMs = 600_000,
): Promise<{ status: string; result?: string; error?: string }> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${AGENT_SERVICE}/task/${taskId}`);
      if (res.ok) {
        const task = await res.json();
        if (task.status === "completed" || task.status === "failed") {
          return {
            status: task.status,
            result: task.result ?? undefined,
            error: task.error ?? undefined,
          };
        }
      }
    } catch {
      // Retry on network error
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
  return { status: "failed", error: "Pipeline step timed out" };
}

async function resolveStepPrompt(step: PipelineStep): Promise<string> {
  if (step.type === "custom" && step.customPrompt) {
    return step.customPrompt;
  }
  if (step.type === "template" && step.templateId) {
    try {
      const tplRaw = readFileSync(
        "/opt/apps/dizzy-dashboard/data/templates.json",
        "utf-8",
      );
      const templates = JSON.parse(tplRaw);
      const tpl = templates.find((t: any) => t.id === step.templateId);
      if (tpl) return tpl.prompt;
    } catch {
      // Fall through
    }
  }
  return step.name;
}

// Background pipeline execution
async function executePipeline(
  pipeline: Pipeline,
  runId: string,
): Promise<void> {
  const runs = readRuns();
  const run = runs.find((r) => r.id === runId);
  if (!run) return;

  let prevResult: string | undefined;

  for (let i = 0; i < pipeline.steps.length; i++) {
    const step = pipeline.steps[i];
    const stepResult = run.steps[i];
    const prevStep = i > 0 ? run.steps[i - 1] : null;

    // Check condition
    if (step.condition === "on_success" && prevStep?.status === "failed") {
      stepResult.status = "skipped";
      writeRuns(runs);
      continue;
    }
    if (step.condition === "on_failure" && prevStep?.status !== "failed") {
      stepResult.status = "skipped";
      writeRuns(runs);
      continue;
    }

    stepResult.status = "running";
    stepResult.startedAt = new Date().toISOString();
    writeRuns(runs);

    try {
      let prompt = await resolveStepPrompt(step);
      // Inject previous step result
      if (prevResult) {
        prompt = prompt.replace(/\{\{prev\.result\}\}/g, prevResult);
      }

      let submitRes: Response;
      try {
        submitRes = await fetch(`${AGENT_SERVICE}/task`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            type: step.taskType,
            prompt,
            cwd: step.project || "/opt/apps",
            stream: false,
          }),
        });
      } catch (fetchErr: any) {
        throw new Error(`Agent service unavailable: ${fetchErr.message}`);
      }

      const taskData = await submitRes.json();
      if (!taskData.id) {
        throw new Error(taskData.error || "Failed to submit task");
      }
      stepResult.taskId = taskData.id;
      writeRuns(runs);

      const result = await pollTaskCompletion(taskData.id);
      stepResult.status = result.status as "completed" | "failed";
      stepResult.result = result.result;
      stepResult.error = result.error;
      stepResult.completedAt = new Date().toISOString();
      prevResult = result.result;
    } catch (err: any) {
      stepResult.status = "failed";
      stepResult.error = err.message;
      stepResult.completedAt = new Date().toISOString();
    }

    writeRuns(runs);

    // If step failed and next steps require success, mark pipeline as failed
    if (stepResult.status === "failed") {
      const hasOnlyAlwaysSteps = pipeline.steps
        .slice(i + 1)
        .every((s) => s.condition === "always" || s.condition === "on_failure");
      if (!hasOnlyAlwaysSteps) {
        // Mark remaining on_success steps as skipped
        for (let j = i + 1; j < pipeline.steps.length; j++) {
          if (pipeline.steps[j].condition === "on_success") {
            run.steps[j].status = "skipped";
          }
        }
      }
    }
  }

  const allDone = run.steps.every(
    (s) => s.status === "completed" || s.status === "failed" || s.status === "skipped",
  );
  if (allDone) {
    const anyFailed = run.steps.some((s) => s.status === "failed");
    run.status = anyFailed ? "failed" : "completed";
    run.completedAt = new Date().toISOString();
    writeRuns(runs);
  }
}

const app = new Hono();

// List pipelines
app.get("/", (c) => {
  const pipelines = readPipelines();
  return c.json(pipelines);
});

// Get pipeline
app.get("/:id", (c) => {
  const id = c.req.param("id");
  const pipelines = readPipelines();
  const pipeline = pipelines.find((p) => p.id === id);
  if (!pipeline) return c.json({ error: "Pipeline not found" }, 404);
  return c.json(pipeline);
});

// Create pipeline
app.post("/", async (c) => {
  const body = await c.req.json();
  const pipelines = readPipelines();
  const pipeline: Pipeline = {
    id: crypto.randomUUID(),
    name: body.name ?? "Untitled Pipeline",
    description: body.description ?? "",
    steps: (body.steps ?? []).map((s: any) => ({
      id: crypto.randomUUID(),
      name: s.name ?? "Step",
      type: s.type ?? "custom",
      templateId: s.templateId,
      customPrompt: s.customPrompt,
      project: s.project,
      taskType: s.taskType ?? "coding",
      condition: s.condition ?? "always",
    })),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  pipelines.push(pipeline);
  writePipelines(pipelines);
  return c.json(pipeline, 201);
});

// Update pipeline
app.put("/:id", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json();
  const pipelines = readPipelines();
  const idx = pipelines.findIndex((p) => p.id === id);
  if (idx === -1) return c.json({ error: "Pipeline not found" }, 404);

  if (body.name !== undefined) pipelines[idx].name = body.name;
  if (body.description !== undefined) pipelines[idx].description = body.description;
  if (body.steps !== undefined) {
    pipelines[idx].steps = body.steps.map((s: any) => ({
      id: s.id ?? crypto.randomUUID(),
      name: s.name ?? "Step",
      type: s.type ?? "custom",
      templateId: s.templateId,
      customPrompt: s.customPrompt,
      project: s.project,
      taskType: s.taskType ?? "coding",
      condition: s.condition ?? "always",
    }));
  }
  pipelines[idx].updatedAt = new Date().toISOString();
  writePipelines(pipelines);
  return c.json(pipelines[idx]);
});

// Delete pipeline
app.delete("/:id", (c) => {
  const id = c.req.param("id");
  const pipelines = readPipelines();
  const filtered = pipelines.filter((p) => p.id !== id);
  if (filtered.length === pipelines.length) {
    return c.json({ error: "Pipeline not found" }, 404);
  }
  writePipelines(filtered);
  return c.json({ ok: true });
});

// Run pipeline
app.post("/:id/run", async (c) => {
  const id = c.req.param("id");
  const pipelines = readPipelines();
  const pipeline = pipelines.find((p) => p.id === id);
  if (!pipeline) return c.json({ error: "Pipeline not found" }, 404);

  const runs = readRuns();
  const run: PipelineRun = {
    id: crypto.randomUUID(),
    pipelineId: pipeline.id,
    pipelineName: pipeline.name,
    status: "running",
    steps: pipeline.steps.map((s) => ({
      stepId: s.id,
      stepName: s.name,
      status: "pending" as const,
    })),
    startedAt: new Date().toISOString(),
  };
  runs.unshift(run);
  writeRuns(runs);

  // Execute in background
  void executePipeline(pipeline, run.id);

  return c.json({ runId: run.id, status: "running" }, 201);
});

// Get pipeline runs
app.get("/:id/runs", (c) => {
  const id = c.req.param("id");
  const runs = readRuns().filter((r) => r.pipelineId === id);
  return c.json(runs);
});

// Get specific run
app.get("/runs/:runId", (c) => {
  const runId = c.req.param("runId");
  const runs = readRuns();
  const run = runs.find((r) => r.id === runId);
  if (!run) return c.json({ error: "Run not found" }, 404);
  return c.json(run);
});

export default app;
