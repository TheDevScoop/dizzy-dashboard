import { Hono } from "hono";
import { readFile, readdir } from "fs/promises";
import path from "path";
import {
  SKILLS_DIR,
  MCP_PATH,
  AGENTS_DIR,
  PLUGINS_DIR,
} from "../lib/config-paths.ts";
import {
  buildSkillPrompt,
  buildHookPrompt,
  buildMcpPrompt,
  buildPersonaPrompt,
} from "../lib/templates.ts";
import {
  extractProjectVariables,
  variablesToContext,
} from "../lib/variables.ts";

async function getProjectContext(project?: string): Promise<string | undefined> {
  if (!project) return undefined;
  try {
    const vars = await extractProjectVariables(project);
    return vars ? variablesToContext(vars) : undefined;
  } catch {
    return undefined;
  }
}

const AGENT_SERVICE = "http://localhost:3100";

async function proxyToAgent(prompt: string) {
  try {
    const res = await fetch(`${AGENT_SERVICE}/task`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "coding",
        prompt,
        cwd: "/root",
        stream: true,
      }),
    });
    return res.json();
  } catch (err: any) {
    throw new Error(`Agent service unavailable: ${err.message}`);
  }
}

const app = new Hono();

// Generate a skill
app.post("/skill", async (c) => {
  const { description, project } = await c.req.json<{ description: string; project?: string }>();
  if (!description) return c.json({ error: "description is required" }, 400);

  let existingSkills: string[] = [];
  try {
    const dirs = await readdir(SKILLS_DIR, { withFileTypes: true });
    existingSkills = dirs.filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {}

  try {
    const projectContext = await getProjectContext(project);
    const prompt = buildSkillPrompt(description, existingSkills, projectContext);
    const result = await proxyToAgent(prompt);
    return c.json(result);
  } catch (err: any) {
    return c.json({ error: err.message }, 503);
  }
});

// Generate a hook
app.post("/hook", async (c) => {
  const { description, project } = await c.req.json<{ description: string; project?: string }>();
  if (!description) return c.json({ error: "description is required" }, 400);

  let existingHooks: string[] = [];
  try {
    const plugins = await readdir(PLUGINS_DIR);
    for (const plugin of plugins) {
      const hooksFile = path.join(PLUGINS_DIR, plugin, "hooks", "hooks.json");
      try {
        const content = await readFile(hooksFile, "utf-8");
        const parsed = JSON.parse(content);
        if (Array.isArray(parsed.hooks)) {
          existingHooks.push(...parsed.hooks.map((h: any) => h.name || `${plugin}-${h.event}`));
        }
      } catch {}
    }
  } catch {}

  try {
    const projectContext = await getProjectContext(project);
    const prompt = buildHookPrompt(description, existingHooks, projectContext);
    const result = await proxyToAgent(prompt);
    return c.json(result);
  } catch (err: any) {
    return c.json({ error: err.message }, 503);
  }
});

// Generate MCP server config
app.post("/mcp", async (c) => {
  const { description, project } = await c.req.json<{ description: string; project?: string }>();
  if (!description) return c.json({ error: "description is required" }, 400);

  let existingServers: string[] = [];
  try {
    const content = await readFile(MCP_PATH, "utf-8");
    const config = JSON.parse(content);
    const servers = config.mcpServers ?? config;
    existingServers = Object.keys(servers);
  } catch {}

  try {
    const projectContext = await getProjectContext(project);
    const prompt = buildMcpPrompt(description, existingServers, projectContext);
    const result = await proxyToAgent(prompt);
    return c.json(result);
  } catch (err: any) {
    return c.json({ error: err.message }, 503);
  }
});

// Generate agent persona
app.post("/persona", async (c) => {
  const { description, project } = await c.req.json<{ description: string; project?: string }>();
  if (!description) return c.json({ error: "description is required" }, 400);

  let existingPersonas: string[] = [];
  try {
    const files = await readdir(AGENTS_DIR);
    existingPersonas = files
      .filter((f) => f.endsWith(".md"))
      .map((f) => f.replace(".md", ""));
  } catch {}

  try {
    const projectContext = await getProjectContext(project);
    const prompt = buildPersonaPrompt(description, existingPersonas, projectContext);
    const result = await proxyToAgent(prompt);
    return c.json(result);
  } catch (err: any) {
    return c.json({ error: err.message }, 503);
  }
});

export default app;
