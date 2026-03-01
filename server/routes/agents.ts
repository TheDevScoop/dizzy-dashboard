import { Hono } from "hono";
import { readFile, writeFile, readdir, unlink, mkdir } from "fs/promises";
import path from "path";
import { AGENTS_DIR } from "../lib/config-paths.ts";

// Claude Code native subagent format: .md files with YAML frontmatter
// Stored at ~/.claude/agents/{name}.md

interface AgentMeta {
  name: string;
  description: string;
  model?: string;
  tools?: string;
  disallowedTools?: string;
  mcpServers?: string;
  maxTurns?: number;
  isolation?: string;
  color?: string;
  icon?: string;
}

interface AgentResponse extends AgentMeta {
  content: string;
  filename: string;
}

function parseAgent(filename: string, raw: string): AgentResponse {
  const meta: AgentMeta = { name: filename.replace(/\.md$/, ""), description: "" };
  let content = raw;

  const fmMatch = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (fmMatch) {
    for (const line of fmMatch[1].split("\n")) {
      const colonIdx = line.indexOf(":");
      if (colonIdx < 0) continue;
      const key = line.slice(0, colonIdx).trim();
      const val = line.slice(colonIdx + 1).trim();
      if (key && val) (meta as any)[key] = val;
    }
    content = fmMatch[2].trim();
  }

  return { ...meta, content, filename };
}

function serializeAgent(meta: AgentMeta, content: string): string {
  const lines: string[] = ["---"];
  if (meta.name) lines.push(`name: ${meta.name}`);
  if (meta.description) lines.push(`description: ${meta.description}`);
  if (meta.model) lines.push(`model: ${meta.model}`);
  if (meta.tools) lines.push(`tools: ${meta.tools}`);
  if (meta.disallowedTools) lines.push(`disallowedTools: ${meta.disallowedTools}`);
  if (meta.mcpServers) lines.push(`mcpServers: ${meta.mcpServers}`);
  if (meta.maxTurns) lines.push(`maxTurns: ${meta.maxTurns}`);
  if (meta.isolation) lines.push(`isolation: ${meta.isolation}`);
  if (meta.color) lines.push(`color: ${meta.color}`);
  if (meta.icon) lines.push(`icon: ${meta.icon}`);
  lines.push("---", "", content);
  return lines.join("\n") + "\n";
}

const app = new Hono();

async function ensureDir() {
  await mkdir(AGENTS_DIR, { recursive: true });
}

app.get("/", async (c) => {
  try {
    await ensureDir();
    const files = await readdir(AGENTS_DIR);
    const agents: AgentResponse[] = [];
    for (const file of files) {
      if (!file.endsWith(".md")) continue;
      try {
        const raw = await readFile(path.join(AGENTS_DIR, file), "utf-8");
        agents.push(parseAgent(file, raw));
      } catch {}
    }
    return c.json(agents);
  } catch {
    return c.json([]);
  }
});

app.get("/:name", async (c) => {
  const name = c.req.param("name");
  const filePath = path.join(AGENTS_DIR, `${name}.md`);
  try {
    const raw = await readFile(filePath, "utf-8");
    return c.json(parseAgent(`${name}.md`, raw));
  } catch {
    return c.json({ error: "Not found" }, 404);
  }
});

app.post("/", async (c) => {
  const body = await c.req.json<AgentMeta & { content: string }>();
  if (!body.name) return c.json({ error: "name is required" }, 400);

  await ensureDir();
  const filename = `${body.name}.md`;
  const filePath = path.join(AGENTS_DIR, filename);
  const { content, ...meta } = body;
  await writeFile(filePath, serializeAgent(meta, content ?? ""), "utf-8");
  return c.json(parseAgent(filename, await readFile(filePath, "utf-8")), 201);
});

app.put("/:name", async (c) => {
  const name = c.req.param("name");
  const filePath = path.join(AGENTS_DIR, `${name}.md`);
  try {
    await readFile(filePath, "utf-8"); // verify exists
  } catch {
    return c.json({ error: "Not found" }, 404);
  }

  const body = await c.req.json<AgentMeta & { content: string }>();
  const { content, ...meta } = body;
  meta.name = name; // prevent renaming
  await writeFile(filePath, serializeAgent(meta, content ?? ""), "utf-8");
  return c.json(parseAgent(`${name}.md`, await readFile(filePath, "utf-8")));
});

app.delete("/:name", async (c) => {
  const name = c.req.param("name");
  try {
    await unlink(path.join(AGENTS_DIR, `${name}.md`));
    return c.json({ ok: true });
  } catch {
    return c.json({ error: "Not found" }, 404);
  }
});

export default app;
