import { Hono } from "hono";
import { readFile, readdir, writeFile, mkdir, rm } from "fs/promises";
import { SKILLS_DIR, MCP_PATH, BACKUPS_DIR } from "../lib/config-paths.ts";
import path from "path";

const app = new Hono();

function parseFrontmatter(content: string): Record<string, string> {
  const fmMatch = content.match(/^---\n([\s\S]*?)\n---/);
  const metadata: Record<string, string> = {};
  if (fmMatch) {
    for (const line of fmMatch[1]!.split("\n")) {
      const [key, ...rest] = line.split(":");
      if (key && rest.length) {
        metadata[key.trim()] = rest.join(":").trim();
      }
    }
  }
  return metadata;
}

app.get("/", async (c) => {
  try {
    const dirs = await readdir(SKILLS_DIR, { withFileTypes: true });
    const skills = await Promise.all(
      dirs
        .filter((d) => d.isDirectory())
        .map(async (d) => {
          const skillPath = path.join(SKILLS_DIR, d.name, "SKILL.md");
          try {
            const content = await readFile(skillPath, "utf-8");
            const metadata = parseFrontmatter(content);
            return { name: d.name, ...metadata, hasContent: true };
          } catch {
            return { name: d.name, hasContent: false };
          }
        })
    );
    return c.json(skills);
  } catch {
    return c.json([]);
  }
});

app.get("/mcp-servers", async (c) => {
  try {
    const content = await readFile(MCP_PATH, "utf-8");
    const config = JSON.parse(content);
    const servers = Object.entries(config).map(([name, cfg]: [string, any]) => ({
      name,
      type: cfg.type,
      url: cfg.url,
      command: cfg.command,
    }));
    return c.json(servers);
  } catch {
    return c.json([]);
  }
});

app.get("/plugins", async (c) => {
  try {
    const settingsContent = await readFile(
      "/root/.claude/settings.local.json",
      "utf-8"
    );
    const settings = JSON.parse(settingsContent);
    return c.json({ permissions: settings.permissions ?? {} });
  } catch {
    return c.json({ permissions: {} });
  }
});

// Get single skill with full content
app.get("/:name", async (c) => {
  const name = c.req.param("name");
  // Guard against hitting sub-routes
  if (name === "mcp-servers" || name === "plugins") return c.notFound();

  const skillPath = path.join(SKILLS_DIR, name, "SKILL.md");
  try {
    const content = await readFile(skillPath, "utf-8");
    const metadata = parseFrontmatter(content);
    return c.json({ name, ...metadata, content });
  } catch {
    return c.json({ error: "Not found" }, 404);
  }
});

// Create new skill
app.post("/", async (c) => {
  const body = await c.req.json<{ name: string; content: string }>();
  if (!body.name) return c.json({ error: "name is required" }, 400);

  const skillDir = path.join(SKILLS_DIR, body.name);
  await mkdir(skillDir, { recursive: true });
  const skillPath = path.join(skillDir, "SKILL.md");
  await writeFile(skillPath, body.content ?? "", "utf-8");

  const metadata = parseFrontmatter(body.content ?? "");
  return c.json({ name: body.name, ...metadata, hasContent: true }, 201);
});

// Update skill
app.put("/:name", async (c) => {
  const name = c.req.param("name");
  const skillPath = path.join(SKILLS_DIR, name, "SKILL.md");

  // Backup existing
  try {
    const existing = await readFile(skillPath, "utf-8");
    await mkdir(BACKUPS_DIR, { recursive: true });
    const ts = new Date().toISOString().replace(/[:.]/g, "-");
    await writeFile(
      path.join(BACKUPS_DIR, `SKILL.md.${name}.${ts}.bak`),
      existing
    );
  } catch {
    return c.json({ error: "Not found" }, 404);
  }

  const body = await c.req.json<{ content: string }>();
  await writeFile(skillPath, body.content, "utf-8");
  return c.json({ ok: true, name });
});

// Delete skill
app.delete("/:name", async (c) => {
  const name = c.req.param("name");
  const skillDir = path.join(SKILLS_DIR, name);
  try {
    await rm(skillDir, { recursive: true });
    return c.json({ ok: true });
  } catch {
    return c.json({ error: "Not found" }, 404);
  }
});

export default app;
