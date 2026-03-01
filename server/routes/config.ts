import { Hono } from "hono";
import { readFile, writeFile, mkdir } from "fs/promises";
import { SETTINGS_PATH, MCP_PATH, BACKUPS_DIR } from "../lib/config-paths.ts";
import path from "path";

const app = new Hono();

async function backupFile(filePath: string) {
  try {
    const content = await readFile(filePath, "utf-8");
    await mkdir(BACKUPS_DIR, { recursive: true });
    const name = path.basename(filePath);
    const ts = new Date().toISOString().replace(/[:.]/g, "-");
    await writeFile(path.join(BACKUPS_DIR, `${name}.${ts}.bak`), content);
  } catch {
    // File doesn't exist yet
  }
}

app.get("/settings", async (c) => {
  try {
    const content = await readFile(SETTINGS_PATH, "utf-8");
    return c.json(JSON.parse(content));
  } catch {
    return c.json({});
  }
});

app.put("/settings", async (c) => {
  const body = await c.req.json();
  await backupFile(SETTINGS_PATH);
  await writeFile(SETTINGS_PATH, JSON.stringify(body, null, 2) + "\n", "utf-8");
  return c.json({ ok: true });
});

app.get("/mcp", async (c) => {
  try {
    const content = await readFile(MCP_PATH, "utf-8");
    return c.json(JSON.parse(content));
  } catch {
    return c.json({});
  }
});

app.put("/mcp", async (c) => {
  const body = await c.req.json();
  await backupFile(MCP_PATH);
  await writeFile(MCP_PATH, JSON.stringify(body, null, 2) + "\n", "utf-8");
  return c.json({ ok: true });
});

export default app;
