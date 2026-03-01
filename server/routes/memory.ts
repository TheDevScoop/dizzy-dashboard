import { Hono } from "hono";
import { readFile, writeFile, readdir, mkdir } from "fs/promises";
import path from "path";
import { CLAUDE_DIR, BACKUPS_DIR } from "../lib/config-paths.ts";

const PROJECTS_DIR = `${CLAUDE_DIR}/projects`;

interface MemoryFile {
  project: string;
  name: string;
  path: string;
  size: number;
  isIndex: boolean;
}

interface MemoryProject {
  project: string;
  projectPath: string;
  files: MemoryFile[];
}

const app = new Hono();

// List all memory files across all projects
app.get("/", async (c) => {
  const result: MemoryProject[] = [];
  try {
    const projects = await readdir(PROJECTS_DIR, { withFileTypes: true });
    for (const proj of projects) {
      if (!proj.isDirectory()) continue;
      const memDir = path.join(PROJECTS_DIR, proj.name, "memory");
      try {
        const files = await readdir(memDir, { withFileTypes: true });
        const memFiles: MemoryFile[] = [];
        for (const f of files) {
          if (!f.isFile() || !f.name.endsWith(".md")) continue;
          const filePath = path.join(memDir, f.name);
          const content = await readFile(filePath, "utf-8");
          memFiles.push({
            project: proj.name,
            name: f.name,
            path: filePath,
            size: Buffer.byteLength(content),
            isIndex: f.name === "MEMORY.md",
          });
        }
        if (memFiles.length > 0) {
          // Sort: MEMORY.md first, then alphabetical
          memFiles.sort((a, b) => {
            if (a.isIndex) return -1;
            if (b.isIndex) return 1;
            return a.name.localeCompare(b.name);
          });
          result.push({
            project: proj.name,
            projectPath: path.join(PROJECTS_DIR, proj.name),
            files: memFiles,
          });
        }
      } catch {
        // no memory dir for this project
      }
    }
  } catch {
    // projects dir doesn't exist
  }
  return c.json(result);
});

// Get single memory file content
app.get("/:project/:file", async (c) => {
  const project = c.req.param("project");
  const file = c.req.param("file");
  if (!file.endsWith(".md") || file.includes("/") || file.includes("..")) {
    return c.json({ error: "Invalid file" }, 400);
  }
  const filePath = path.join(PROJECTS_DIR, project, "memory", file);
  try {
    const content = await readFile(filePath, "utf-8");
    return c.json({ project, file, content });
  } catch {
    return c.json({ error: "Not found" }, 404);
  }
});

// Update memory file
app.put("/:project/:file", async (c) => {
  const project = c.req.param("project");
  const file = c.req.param("file");
  if (!file.endsWith(".md") || file.includes("/") || file.includes("..")) {
    return c.json({ error: "Invalid file" }, 400);
  }

  const filePath = path.join(PROJECTS_DIR, project, "memory", file);

  // Backup existing
  try {
    const existing = await readFile(filePath, "utf-8");
    await mkdir(BACKUPS_DIR, { recursive: true });
    const ts = new Date().toISOString().replace(/[:.]/g, "-");
    await writeFile(
      path.join(BACKUPS_DIR, `${file}.${project}.${ts}.bak`),
      existing
    );
  } catch {}

  const body = await c.req.json<{ content: string }>();
  const memDir = path.join(PROJECTS_DIR, project, "memory");
  await mkdir(memDir, { recursive: true });
  await writeFile(filePath, body.content, "utf-8");
  return c.json({ ok: true });
});

// Create new memory topic file
app.post("/:project", async (c) => {
  const project = c.req.param("project");
  const body = await c.req.json<{ name: string; content: string }>();
  if (!body.name) return c.json({ error: "name is required" }, 400);

  const filename = body.name.endsWith(".md") ? body.name : `${body.name}.md`;
  if (filename.includes("/") || filename.includes("..")) {
    return c.json({ error: "Invalid name" }, 400);
  }

  const memDir = path.join(PROJECTS_DIR, project, "memory");
  await mkdir(memDir, { recursive: true });
  const filePath = path.join(memDir, filename);
  await writeFile(filePath, body.content ?? "", "utf-8");
  return c.json({ ok: true, file: filename }, 201);
});

export default app;
