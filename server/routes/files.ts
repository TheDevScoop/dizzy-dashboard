import { Hono } from "hono";
import { readdir, readFile, stat } from "fs/promises";
import { findProject } from "../lib/registry.ts";
import path from "path";

const app = new Hono();

// Extensions allowed for content viewing
const VIEWABLE_EXTENSIONS = new Set([
  ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs",
  ".json", ".jsonl", ".yaml", ".yml", ".toml",
  ".md", ".mdx", ".txt", ".env", ".env.example",
  ".sh", ".bash", ".zsh",
  ".css", ".scss", ".less",
  ".html", ".xml",
  ".py", ".rb", ".go", ".rs", ".java", ".c", ".cpp", ".h",
  ".sql",
  ".gitignore", ".dockerignore", ".editorconfig",
  "Dockerfile", "Makefile",
]);

const MAX_FILE_SIZE = 512 * 1024; // 512KB

// Directories to skip
const SKIP_DIRS = new Set([
  "node_modules", ".git", "dist", ".turbo", "build", ".cache",
  "__pycache__", ".venv", "venv", ".next", ".svelte-kit",
  "coverage", ".nyc_output", "out",
]);

interface FileEntry {
  name: string;
  path: string;        // relative to project root
  type: "file" | "dir";
  size?: number;
  ext?: string;
  modified?: string;
}

function safePath(projectPath: string, relPath: string): string | null {
  // Resolve and ensure it stays within the project root
  const resolved = path.resolve(projectPath, relPath);
  if (!resolved.startsWith(projectPath)) return null;
  return resolved;
}

// GET /api/files/:project?path=relative/path  — list directory
app.get("/:project", async (c) => {
  const name = c.req.param("project");
  const project = findProject(name);
  if (!project) return c.json({ error: "Unknown project" }, 404);

  const rel = c.req.query("path") ?? "";
  const absPath = safePath(project.path, rel);
  if (!absPath) return c.json({ error: "Invalid path" }, 400);

  try {
    const entries = await readdir(absPath, { withFileTypes: true });
    const items: FileEntry[] = [];

    for (const entry of entries) {
      // Skip hidden files at root level (but allow in subdirs)
      if (rel === "" && entry.name.startsWith(".") && !entry.name.startsWith(".dizzy") && !entry.name.startsWith(".env")) {
        if (!["CLAUDE.md", ".gitignore", ".dockerignore", ".editorconfig"].includes(entry.name)) continue;
      }
      if (SKIP_DIRS.has(entry.name)) continue;

      const entryPath = path.join(absPath, entry.name);
      const relEntryPath = path.relative(project.path, entryPath);

      if (entry.isDirectory()) {
        items.push({ name: entry.name, path: relEntryPath, type: "dir" });
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name);
        let size: number | undefined;
        let modified: string | undefined;
        try {
          const s = await stat(entryPath);
          size = s.size;
          modified = s.mtime.toISOString();
        } catch { /* ignore */ }
        items.push({ name: entry.name, path: relEntryPath, type: "file", size, ext, modified });
      }
    }

    // Sort: dirs first, then files, both alphabetical
    items.sort((a, b) => {
      if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

    return c.json({ project: name, path: rel, entries: items });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// GET /api/files/:project/content?path=relative/file  — read file content
app.get("/:project/content", async (c) => {
  const name = c.req.param("project");
  const project = findProject(name);
  if (!project) return c.json({ error: "Unknown project" }, 404);

  const rel = c.req.query("path");
  if (!rel) return c.json({ error: "path required" }, 400);

  const absPath = safePath(project.path, rel);
  if (!absPath) return c.json({ error: "Invalid path" }, 400);

  try {
    const s = await stat(absPath);
    if (!s.isFile()) return c.json({ error: "Not a file" }, 400);
    if (s.size > MAX_FILE_SIZE) {
      return c.json({ error: `File too large (${Math.round(s.size / 1024)}KB, max 512KB)` }, 413);
    }

    const ext = path.extname(absPath);
    const basename = path.basename(absPath);
    const canView = VIEWABLE_EXTENSIONS.has(ext) || VIEWABLE_EXTENSIONS.has(basename);

    if (!canView) {
      return c.json({ error: "Binary or unsupported file type" }, 415);
    }

    const content = await readFile(absPath, "utf-8");
    return c.json({
      path: rel,
      name: path.basename(absPath),
      ext,
      size: s.size,
      modified: s.mtime.toISOString(),
      content,
      lines: content.split("\n").length,
    });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

export default app;
