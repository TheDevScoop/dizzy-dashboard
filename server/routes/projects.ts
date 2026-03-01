import { Hono } from "hono";
import { execShell } from "../lib/exec.ts";
import { getProjects, findProject, addProject, removeProject } from "../lib/registry.ts";
import { readFile, writeFile, exists, mkdir } from "fs/promises";
import path from "path";

const app = new Hono();

const GIT_NAME = "Dizzy";
const GIT_EMAIL = "dizzyisnotabot@proton.me";
const SSH_CMD = "ssh -i /root/.ssh/id_ed25519_dizzy -o StrictHostKeyChecking=accept-new";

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

// GET / — list all projects
app.get("/", async (c) => {
  const results = await Promise.all(
    getProjects().map(async (project) => {
      const git = await getGitInfo(project.path);
      const claudeMdPath = path.join(project.path, "CLAUDE.md");
      const hasClaudeMd = await exists(claudeMdPath);
      return { ...project, git, hasClaudeMd };
    })
  );
  return c.json(results);
});

// POST / — register a new project
app.post("/", async (c) => {
  const { name, path: projPath, description, gitInit } = await c.req.json<{
    name: string;
    path: string;
    description: string;
    gitInit?: boolean;
  }>();

  if (!name || !projPath) {
    return c.json({ error: "name and path are required" }, 400);
  }

  // Path validation: must be under /opt/apps/ or /root/
  const resolved = path.resolve(projPath);
  if (!resolved.startsWith("/opt/apps/") && !resolved.startsWith("/root/")) {
    return c.json({ error: "Path must be under /opt/apps/ or /root/" }, 400);
  }

  try {
    await mkdir(resolved, { recursive: true });
    if (gitInit) {
      await execShell(`git init ${resolved}`);
      await execShell(`git -C ${resolved} config user.name "${GIT_NAME}"`);
      await execShell(`git -C ${resolved} config user.email "${GIT_EMAIL}"`);
    }
    addProject({ name, path: resolved, description: description || "" });
    return c.json({ ok: true, name, path: resolved });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// POST /clone — clone a repo and register it
app.post("/clone", async (c) => {
  const { url, name: overrideName, description } = await c.req.json<{
    url: string;
    name?: string;
    description?: string;
  }>();

  if (!url) {
    return c.json({ error: "url is required" }, 400);
  }

  // Derive project name from URL
  const derivedName = overrideName || url.replace(/\.git$/, "").split("/").pop() || "project";
  const targetPath = `/opt/apps/${derivedName}`;

  // Check if directory already exists
  if (await exists(targetPath)) {
    return c.json({ error: `Directory already exists: ${targetPath}` }, 409);
  }

  try {
    // Clone with Dizzy's SSH key
    await execShell(
      `GIT_SSH_COMMAND='${SSH_CMD}' git clone ${url} ${targetPath}`
    );

    // Configure git identity
    await execShell(`git -C ${targetPath} config user.name "${GIT_NAME}"`);
    await execShell(`git -C ${targetPath} config user.email "${GIT_EMAIL}"`);
    await execShell(`git -C ${targetPath} config core.sshCommand '${SSH_CMD}'`);

    // Register
    addProject({
      name: derivedName,
      path: targetPath,
      description: description || "",
    });

    return c.json({ ok: true, name: derivedName, path: targetPath });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// DELETE /:name — unregister a project (files untouched)
app.delete("/:name", async (c) => {
  const name = c.req.param("name");
  try {
    removeProject(name);
    return c.json({ ok: true });
  } catch (err: any) {
    return c.json({ error: err.message }, 404);
  }
});

// GET /:name — single project details
app.get("/:name", async (c) => {
  const name = c.req.param("name");
  const project = findProject(name);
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

// GET /:name/claude-md
app.get("/:name/claude-md", async (c) => {
  const name = c.req.param("name");
  const project = findProject(name);
  if (!project) return c.json({ error: "Unknown project" }, 404);

  const claudeMdPath = path.join(project.path, "CLAUDE.md");
  try {
    const content = await readFile(claudeMdPath, "utf-8");
    return c.json({ content });
  } catch {
    return c.json({ content: null });
  }
});

// PUT /:name/claude-md
app.put("/:name/claude-md", async (c) => {
  const name = c.req.param("name");
  const project = findProject(name);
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

// POST /:name/pull — git pull
app.post("/:name/pull", async (c) => {
  const name = c.req.param("name");
  const project = findProject(name);
  if (!project) return c.json({ error: "Unknown project" }, 404);

  try {
    const output = await execShell(
      `git -C ${project.path} pull 2>&1`
    );
    return c.json({ ok: true, output });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// POST /:name/fetch — git fetch --all
app.post("/:name/fetch", async (c) => {
  const name = c.req.param("name");
  const project = findProject(name);
  if (!project) return c.json({ error: "Unknown project" }, 404);

  try {
    const output = await execShell(
      `git -C ${project.path} fetch --all 2>&1`
    );
    return c.json({ ok: true, output });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

export default app;
