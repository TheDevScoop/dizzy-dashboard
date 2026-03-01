import { Hono } from "hono";
import { readFile, writeFile, mkdir } from "fs/promises";
import { MCP_PATH, BACKUPS_DIR } from "../lib/config-paths.ts";
import path from "path";

const app = new Hono();

async function readMcpConfig(): Promise<Record<string, any>> {
  try {
    const content = await readFile(MCP_PATH, "utf-8");
    const parsed = JSON.parse(content);
    return parsed.mcpServers ?? parsed;
  } catch {
    return {};
  }
}

async function writeMcpConfig(servers: Record<string, any>): Promise<void> {
  // Backup first
  try {
    const existing = await readFile(MCP_PATH, "utf-8");
    await mkdir(BACKUPS_DIR, { recursive: true });
    const ts = new Date().toISOString().replace(/[:.]/g, "-");
    await writeFile(path.join(BACKUPS_DIR, `.mcp.json.${ts}.bak`), existing);
  } catch {
    // no existing file to backup
  }
  await writeFile(MCP_PATH, JSON.stringify(servers, null, 2) + "\n", "utf-8");
}

app.get("/", async (c) => {
  const servers = await readMcpConfig();
  const list = Object.entries(servers).map(([name, cfg]: [string, any]) => ({
    name,
    type: cfg.url ? "sse" : "stdio",
    url: cfg.url,
    command: cfg.command,
    args: cfg.args,
    env: cfg.env,
  }));
  return c.json(list);
});

app.post("/", async (c) => {
  const body = await c.req.json<{ name: string; [key: string]: any }>();
  if (!body.name) return c.json({ error: "name is required" }, 400);

  const servers = await readMcpConfig();
  if (servers[body.name]) return c.json({ error: "Server already exists" }, 409);

  const { name, ...config } = body;
  servers[name] = config;
  await writeMcpConfig(servers);
  return c.json({ ok: true, name }, 201);
});

app.put("/:name", async (c) => {
  const name = c.req.param("name");
  const servers = await readMcpConfig();
  if (!servers[name]) return c.json({ error: "Not found" }, 404);

  const body = await c.req.json();
  servers[name] = { ...servers[name], ...body };
  await writeMcpConfig(servers);
  return c.json({ ok: true, name });
});

app.delete("/:name", async (c) => {
  const name = c.req.param("name");
  const servers = await readMcpConfig();
  if (!servers[name]) return c.json({ error: "Not found" }, 404);

  delete servers[name];
  await writeMcpConfig(servers);
  return c.json({ ok: true });
});

export default app;
