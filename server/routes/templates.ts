import { Hono } from "hono";
import { readFileSync, writeFileSync, mkdirSync } from "fs";

const DATA_PATH = "/opt/apps/dizzy-dashboard/data/templates.json";
const AGENT_SERVICE = "http://localhost:3100";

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

function readTemplates(): Template[] {
  try {
    return JSON.parse(readFileSync(DATA_PATH, "utf-8"));
  } catch {
    return [];
  }
}

function writeTemplates(templates: Template[]): void {
  mkdirSync("/opt/apps/dizzy-dashboard/data", { recursive: true });
  writeFileSync(DATA_PATH, JSON.stringify(templates, null, 2) + "\n");
}

function extractVariables(prompt: string): string[] {
  return [...prompt.matchAll(/\{\{(\w+)\}\}/g)]
    .map((m) => m[1])
    .filter((v, i, a) => a.indexOf(v) === i);
}

const DEFAULT_TEMPLATES: Omit<Template, "id" | "createdAt" | "updatedAt">[] = [
  {
    name: "Review PR",
    description: "Review a pull request for bugs, performance, security, and style",
    prompt: "Review pull request #{{number}} in the {{project}} project. Check for bugs, performance issues, security concerns, and code style. Provide a detailed review.",
    taskType: "analyze",
    variables: ["number", "project"],
  },
  {
    name: "Fix Lint",
    description: "Fix all lint and type errors in a project",
    prompt: "Fix all lint and type errors in the {{project}} project. Run the linter, fix each issue, and verify the build passes cleanly.",
    taskType: "coding",
    variables: ["project"],
  },
  {
    name: "Deploy",
    description: "Deploy a project to production",
    prompt: "Deploy the {{project}} project to production. Run tests first, build the project, then deploy. Report the deployment status.",
    taskType: "deploy",
    variables: ["project"],
  },
  {
    name: "Add Tests",
    description: "Add comprehensive tests for a file",
    prompt: "Add comprehensive tests for {{file}} in the {{project}} project. Cover edge cases, error scenarios, and happy paths.",
    taskType: "coding",
    variables: ["file", "project"],
  },
  {
    name: "Analyze Code",
    description: "Analyze a file and suggest improvements",
    prompt: "Analyze {{file}} and suggest improvements for readability, performance, and maintainability. Provide specific code suggestions.",
    taskType: "analyze",
    variables: ["file"],
  },
];

function seedIfEmpty(): Template[] {
  let templates = readTemplates();
  if (templates.length === 0) {
    const now = new Date().toISOString();
    templates = DEFAULT_TEMPLATES.map((t) => ({
      ...t,
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
    }));
    writeTemplates(templates);
  }
  return templates;
}

const app = new Hono();

// List all templates
app.get("/", (c) => {
  const templates = seedIfEmpty();
  return c.json(templates);
});

// Create template
app.post("/", async (c) => {
  const body = await c.req.json();
  const templates = readTemplates();
  const now = new Date().toISOString();
  const template: Template = {
    id: crypto.randomUUID(),
    name: body.name ?? "Untitled Template",
    description: body.description ?? "",
    prompt: body.prompt ?? "",
    defaultProject: body.defaultProject,
    taskType: body.taskType ?? "coding",
    variables: extractVariables(body.prompt ?? ""),
    createdAt: now,
    updatedAt: now,
  };
  templates.push(template);
  writeTemplates(templates);
  return c.json(template, 201);
});

// Update template
app.put("/:id", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json();
  const templates = readTemplates();
  const idx = templates.findIndex((t) => t.id === id);
  if (idx === -1) return c.json({ error: "Template not found" }, 404);

  if (body.name !== undefined) templates[idx].name = body.name;
  if (body.description !== undefined) templates[idx].description = body.description;
  if (body.prompt !== undefined) {
    templates[idx].prompt = body.prompt;
    templates[idx].variables = extractVariables(body.prompt);
  }
  if (body.defaultProject !== undefined) templates[idx].defaultProject = body.defaultProject;
  if (body.taskType !== undefined) templates[idx].taskType = body.taskType;
  templates[idx].updatedAt = new Date().toISOString();

  writeTemplates(templates);
  return c.json(templates[idx]);
});

// Delete template
app.delete("/:id", (c) => {
  const id = c.req.param("id");
  const templates = readTemplates();
  const filtered = templates.filter((t) => t.id !== id);
  if (filtered.length === templates.length) {
    return c.json({ error: "Template not found" }, 404);
  }
  writeTemplates(filtered);
  return c.json({ ok: true });
});

// Run template with variable substitution
app.post("/:id/run", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json();
  const templates = readTemplates();
  const template = templates.find((t) => t.id === id);
  if (!template) return c.json({ error: "Template not found" }, 404);

  // Substitute variables
  let prompt = template.prompt;
  const vars: Record<string, string> = body.variables ?? {};
  for (const [key, value] of Object.entries(vars)) {
    prompt = prompt.replaceAll(`{{${key}}}`, value);
  }

  const project = body.project || template.defaultProject || "/opt/apps";

  try {
    const res = await fetch(`${AGENT_SERVICE}/task`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: template.taskType,
        prompt,
        cwd: project,
        stream: body.stream ?? true,
      }),
    });

    return c.json(await res.json(), res.status as any);
  } catch (err: any) {
    return c.json(
      { error: `Agent service unavailable: ${err.message}` },
      503,
    );
  }
});

export default app;
