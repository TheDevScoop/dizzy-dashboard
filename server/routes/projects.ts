import { Hono } from "hono";
import { execShell } from "../lib/exec.ts";
import { PROJECTS } from "../lib/projects.ts";
import { readFile, writeFile, exists, mkdir } from "fs/promises";
import path from "path";

const app = new Hono();

export async function getGitInfo(projectPath: string) {
  try {
    const gitDir = path.join(projectPath, ".git");
    const gitExists = await exists(gitDir);
    if (!gitExists) return null;

    const [branch, status, lastCommit] = await Promise.all([
      execShell(`git -C ${projectPath} branch --show-current 2>/dev/null`),
      execShell(`git -C ${projectPath} status --porcelain 2>/dev/null`),
      execShell(
        `git -C ${projectPath} log -1 --format="%h %s" 2>/dev/null`
      ),
    ]);

    return {
      branch: branch || "HEAD",
      dirty: status.length > 0,
      changedFiles: status ? status.split("\n").filter(Boolean).length : 0,
      lastCommit,
    };
  } catch {
    return null;
  }
}

app.get("/", async (c) => {
  const results = await Promise.all(
    PROJECTS.map(async (project) => {
      const git = await getGitInfo(project.path);
      const claudeMdPath = path.join(project.path, "CLAUDE.md");
      const hasClaudeMd = await exists(claudeMdPath);
      return { ...project, git, hasClaudeMd };
    })
  );
  return c.json(results);
});

app.get("/:name", async (c) => {
  const name = c.req.param("name");
  const project = PROJECTS.find((p) => p.name === name);
  if (!project) return c.json({ error: "Unknown project" }, 404);

  const git = await getGitInfo(project.path);
  const claudeMdPath = path.join(project.path, "CLAUDE.md");
  const hasClaudeMd = await exists(claudeMdPath);
  let claudeMd: string | null = null;
  if (hasClaudeMd) {
    claudeMd = await readFile(claudeMdPath, "utf-8");
  }

  return c.json({ ...project, git, hasClaudeMd, claudeMd });
});

app.get("/:name/claude-md", async (c) => {
  const name = c.req.param("name");
  const project = PROJECTS.find((p) => p.name === name);
  if (!project) return c.json({ error: "Unknown project" }, 404);

  const claudeMdPath = path.join(project.path, "CLAUDE.md");
  try {
    const content = await readFile(claudeMdPath, "utf-8");
    return c.json({ content });
  } catch {
    return c.json({ content: null });
  }
});

app.put("/:name/claude-md", async (c) => {
  const name = c.req.param("name");
  const project = PROJECTS.find((p) => p.name === name);
  if (!project) return c.json({ error: "Unknown project" }, 404);

  const { content } = await c.req.json<{ content: string }>();
  const claudeMdPath = path.join(project.path, "CLAUDE.md");

  // Backup existing file
  try {
    const existing = await readFile(claudeMdPath, "utf-8");
    const backupDir = "/root/.claude/backups";
    await mkdir(backupDir, { recursive: true });
    const ts = new Date().toISOString().replace(/[:.]/g, "-");
    await writeFile(
      path.join(backupDir, `CLAUDE.md.${name}.${ts}.bak`),
      existing
    );
  } catch {
    // No existing file to backup
  }

  await writeFile(claudeMdPath, content, "utf-8");
  return c.json({ ok: true });
});

export default app;
