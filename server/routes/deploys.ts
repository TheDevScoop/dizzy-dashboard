import { Hono } from "hono";
import { exec, execShell } from "../lib/exec.ts";
import { getProjects } from "../lib/registry.ts";
import { readFile, writeFile, mkdir } from "fs/promises";
import { existsSync } from "fs";
import path from "path";

// Validate git SHA — hex only
function isValidSha(sha: string): boolean {
  return /^[0-9a-fA-F]{4,40}$/.test(sha);
}

const app = new Hono();

const DEPLOYS_DIR = "/opt/apps/dizzy-dashboard/.deploys";

interface DeployRecord {
  id: string;
  project: string;
  sha: string;
  shortSha: string;
  branch: string;
  message: string;
  author: string;
  timestamp: string;
  status: "success" | "failed" | "rolled_back";
}

async function ensureDir() {
  if (!existsSync(DEPLOYS_DIR)) {
    await mkdir(DEPLOYS_DIR, { recursive: true });
  }
}

async function loadDeploys(project: string): Promise<DeployRecord[]> {
  try {
    const raw = await readFile(path.join(DEPLOYS_DIR, `${project}.json`), "utf-8");
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

async function saveDeploys(project: string, deploys: DeployRecord[]) {
  await ensureDir();
  await writeFile(
    path.join(DEPLOYS_DIR, `${project}.json`),
    JSON.stringify(deploys.slice(-200), null, 2),
    "utf-8"
  );
}

// GET / — list projects with deploy info
app.get("/", async (c) => {
  const projects = getProjects();
  const result = [];

  for (const p of projects) {
    try {
      const branch = await execShell(`git -C ${p.path} rev-parse --abbrev-ref HEAD 2>/dev/null`).catch(() => "unknown");
      const sha = await execShell(`git -C ${p.path} rev-parse --short HEAD 2>/dev/null`).catch(() => "unknown");
      const lastCommit = await execShell(
        `git -C ${p.path} log -1 --format="%s|%an|%ai" 2>/dev/null`
      ).catch(() => "");
      const [message, author, date] = lastCommit.split("|");
      const deploys = await loadDeploys(p.name);

      result.push({
        name: p.name,
        path: p.path,
        branch: branch.trim(),
        sha: sha.trim(),
        lastCommit: { message: message?.trim(), author: author?.trim(), date: date?.trim() },
        deployCount: deploys.length,
        lastDeploy: deploys[deploys.length - 1] || null,
      });
    } catch {
      result.push({ name: p.name, path: p.path, branch: "unknown", sha: "unknown", deployCount: 0, lastDeploy: null });
    }
  }

  return c.json(result);
});

// GET /:project — deploy history for a project
app.get("/:project", async (c) => {
  const project = c.req.param("project");
  const deploys = await loadDeploys(project);

  // Also get recent git log
  const proj = getProjects().find((p) => p.name === project);
  let gitLog: any[] = [];
  if (proj) {
    try {
      const raw = await execShell(
        `git -C ${proj.path} log -20 --format="${"%H|%h|%s|%an|%ai|%D"}" 2>/dev/null`
      );
      gitLog = raw.split("\n").filter((l) => l.trim()).map((l) => {
        const [sha, shortSha, message, author, date, refs] = l.split("|");
        return { sha, shortSha, message, author, date, refs };
      });
    } catch {}
  }

  return c.json({ deploys: deploys.reverse(), gitLog });
});

// POST /:project/deploy — record a deploy (pull + restart)
app.post("/:project/deploy", async (c) => {
  const project = c.req.param("project");
  const proj = getProjects().find((p) => p.name === project);
  if (!proj) return c.json({ error: `Project "${project}" not found` }, 404);

  try {
    // Pull latest
    await execShell(`git -C ${proj.path} pull 2>&1`);

    // Get current HEAD
    const sha = (await execShell(`git -C ${proj.path} rev-parse HEAD 2>/dev/null`)).trim();
    const shortSha = (await execShell(`git -C ${proj.path} rev-parse --short HEAD 2>/dev/null`)).trim();
    const branch = (await execShell(`git -C ${proj.path} rev-parse --abbrev-ref HEAD 2>/dev/null`)).trim();
    const message = (await execShell(`git -C ${proj.path} log -1 --format="%s" 2>/dev/null`)).trim();
    const author = (await execShell(`git -C ${proj.path} log -1 --format="%an" 2>/dev/null`)).trim();

    // Try to restart PM2 process with same name
    try {
      await execShell(`pm2 restart ${project} 2>/dev/null`);
    } catch {
      // Not a PM2 managed project, that's ok
    }

    const record: DeployRecord = {
      id: Date.now().toString(36),
      project,
      sha,
      shortSha,
      branch,
      message,
      author,
      timestamp: new Date().toISOString(),
      status: "success",
    };

    const deploys = await loadDeploys(project);
    deploys.push(record);
    await saveDeploys(project, deploys);

    return c.json(record);
  } catch (err: any) {
    // Record failed deploy
    const record: DeployRecord = {
      id: Date.now().toString(36),
      project,
      sha: "unknown",
      shortSha: "unknown",
      branch: "unknown",
      message: err.message,
      author: "system",
      timestamp: new Date().toISOString(),
      status: "failed",
    };
    const deploys = await loadDeploys(project);
    deploys.push(record);
    await saveDeploys(project, deploys);
    return c.json({ error: err.message, record }, 500);
  }
});

// POST /:project/rollback — rollback to a specific SHA
app.post("/:project/rollback", async (c) => {
  const project = c.req.param("project");
  const body = await c.req.json<{ sha: string }>();
  if (!body.sha) return c.json({ error: "Missing sha field" }, 400);
  if (!isValidSha(body.sha)) return c.json({ error: "Invalid SHA format" }, 400);

  const proj = getProjects().find((p) => p.name === project);
  if (!proj) return c.json({ error: `Project "${project}" not found` }, 404);

  try {
    // Create a branch from the SHA instead of detached HEAD
    const branchName = `rollback-${body.sha.slice(0, 7)}-${Date.now().toString(36)}`;
    await exec(["git", "-C", proj.path, "checkout", "-b", branchName, body.sha]);

    // Try PM2 restart
    try { await exec(["pm2", "restart", project]); } catch {}

    const record: DeployRecord = {
      id: Date.now().toString(36),
      project,
      sha: body.sha,
      shortSha: body.sha.slice(0, 7),
      branch: branchName,
      message: `Rolled back to ${body.sha.slice(0, 7)}`,
      author: "system",
      timestamp: new Date().toISOString(),
      status: "rolled_back",
    };

    const deploys = await loadDeploys(project);
    deploys.push(record);
    await saveDeploys(project, deploys);

    return c.json(record);
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

export default app;
