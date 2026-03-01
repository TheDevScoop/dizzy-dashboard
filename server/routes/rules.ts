import { Hono } from "hono";
import { readFile, writeFile, readdir, unlink, mkdir } from "fs/promises";
import { existsSync } from "fs";
import path from "path";
import { CLAUDE_DIR } from "../lib/config-paths.ts";

// User-level rules: ~/.claude/rules/*.md
// Project-level rules: {project}/.claude/rules/*.md

const USER_RULES_DIR = `${CLAUDE_DIR}/rules`;

interface Rule {
  scope: "user" | "project";
  project?: string;
  name: string;
  paths?: string[];
  content: string;
  filePath: string;
}

function parseRule(filePath: string, raw: string, scope: "user" | "project", project?: string): Rule {
  const name = path.basename(filePath, ".md");
  let paths: string[] | undefined;
  let content = raw;

  const fmMatch = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (fmMatch) {
    const fmBody = fmMatch[1];
    content = fmMatch[2].trim();
    // Parse paths from frontmatter
    const pathsMatch = fmBody.match(/paths:\s*\n((?:\s+-\s+"[^"]*"\n?)*)/);
    if (pathsMatch) {
      paths = pathsMatch[1]
        .split("\n")
        .map((l) => l.match(/"([^"]*)"/)?.[1])
        .filter(Boolean) as string[];
    }
  }

  return { scope, project, name, paths, content, filePath };
}

async function scanRulesDir(dir: string, scope: "user" | "project", project?: string): Promise<Rule[]> {
  const rules: Rule[] = [];
  if (!existsSync(dir)) return rules;
  try {
    const files = await readdir(dir);
    for (const f of files) {
      if (!f.endsWith(".md")) continue;
      const fp = path.join(dir, f);
      const raw = await readFile(fp, "utf-8");
      rules.push(parseRule(fp, raw, scope, project));
    }
  } catch {}
  return rules;
}

const app = new Hono();

// List all rules (user + project)
app.get("/", async (c) => {
  const rules: Rule[] = [];

  // User-level rules
  rules.push(...await scanRulesDir(USER_RULES_DIR, "user"));

  // Project-level rules (scan known project directories)
  const projects = [
    { name: "milady", path: "/opt/apps/milady" },
    { name: "workspace", path: "/opt/apps/milady-workspace" },
    { name: "plugin", path: "/opt/apps/milady-claude-plugin" },
    { name: "polymarket", path: "/opt/apps/polymarket-agents" },
    { name: "agent-service", path: "/opt/apps/claude-agent-service" },
    { name: "control", path: "/root" },
  ];

  for (const proj of projects) {
    const rulesDir = path.join(proj.path, ".claude", "rules");
    rules.push(...await scanRulesDir(rulesDir, "project", proj.name));
  }

  return c.json(rules);
});

// Create a rule
app.post("/", async (c) => {
  const body = await c.req.json<{
    scope: "user" | "project";
    project?: string;
    name: string;
    paths?: string[];
    content: string;
  }>();

  if (!body.name) return c.json({ error: "name is required" }, 400);

  let dir: string;
  if (body.scope === "user") {
    dir = USER_RULES_DIR;
  } else {
    const projects: Record<string, string> = {
      milady: "/opt/apps/milady",
      workspace: "/opt/apps/milady-workspace",
      plugin: "/opt/apps/milady-claude-plugin",
      polymarket: "/opt/apps/polymarket-agents",
      "agent-service": "/opt/apps/claude-agent-service",
      control: "/root",
    };
    const projPath = projects[body.project ?? ""];
    if (!projPath) return c.json({ error: "Invalid project" }, 400);
    dir = path.join(projPath, ".claude", "rules");
  }

  await mkdir(dir, { recursive: true });

  let fileContent = "";
  if (body.paths && body.paths.length > 0) {
    fileContent += "---\npaths:\n";
    for (const p of body.paths) {
      fileContent += `  - "${p}"\n`;
    }
    fileContent += "---\n\n";
  }
  fileContent += body.content;

  const filename = body.name.endsWith(".md") ? body.name : `${body.name}.md`;
  await writeFile(path.join(dir, filename), fileContent, "utf-8");
  return c.json({ ok: true }, 201);
});

// Update a rule
app.put("/:scope/:name", async (c) => {
  const scope = c.req.param("scope");
  const name = c.req.param("name");
  const body = await c.req.json<{
    project?: string;
    paths?: string[];
    content: string;
  }>();

  let dir: string;
  if (scope === "user") {
    dir = USER_RULES_DIR;
  } else {
    const projects: Record<string, string> = {
      milady: "/opt/apps/milady",
      workspace: "/opt/apps/milady-workspace",
      plugin: "/opt/apps/milady-claude-plugin",
      polymarket: "/opt/apps/polymarket-agents",
      "agent-service": "/opt/apps/claude-agent-service",
      control: "/root",
    };
    const projPath = projects[body.project ?? ""];
    if (!projPath) return c.json({ error: "Invalid project" }, 400);
    dir = path.join(projPath, ".claude", "rules");
  }

  const filename = name.endsWith(".md") ? name : `${name}.md`;
  const filePath = path.join(dir, filename);

  let fileContent = "";
  if (body.paths && body.paths.length > 0) {
    fileContent += "---\npaths:\n";
    for (const p of body.paths) {
      fileContent += `  - "${p}"\n`;
    }
    fileContent += "---\n\n";
  }
  fileContent += body.content;

  await writeFile(filePath, fileContent, "utf-8");
  return c.json({ ok: true });
});

// Delete a rule
app.delete("/:scope/:name", async (c) => {
  const scope = c.req.param("scope");
  const name = c.req.param("name");
  const project = c.req.query("project");

  let dir: string;
  if (scope === "user") {
    dir = USER_RULES_DIR;
  } else {
    const projects: Record<string, string> = {
      milady: "/opt/apps/milady",
      workspace: "/opt/apps/milady-workspace",
      plugin: "/opt/apps/milady-claude-plugin",
      polymarket: "/opt/apps/polymarket-agents",
      "agent-service": "/opt/apps/claude-agent-service",
      control: "/root",
    };
    const projPath = projects[project ?? ""];
    if (!projPath) return c.json({ error: "Invalid project" }, 400);
    dir = path.join(projPath, ".claude", "rules");
  }

  const filename = name.endsWith(".md") ? name : `${name}.md`;
  try {
    await unlink(path.join(dir, filename));
    return c.json({ ok: true });
  } catch {
    return c.json({ error: "Not found" }, 404);
  }
});

export default app;
