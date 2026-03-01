import { Hono } from "hono";
import { getProjects, findProject } from "../lib/registry.ts";
import { execShell } from "../lib/exec.ts";

const app = new Hono();

interface GitCommit {
  hash: string;
  shortHash: string;
  subject: string;
  author: string;
  date: string;
  relativeDate: string;
}

interface GitStatus {
  project: string;
  path: string;
  branch: string;
  upstream: string | null;
  ahead: number;
  behind: number;
  staged: number;
  unstaged: number;
  untracked: number;
  isClean: boolean;
  commits: GitCommit[];
  branches: string[];
  error?: string;
}

async function getGitStatus(projectPath: string, projectName: string): Promise<GitStatus> {
  const base: GitStatus = {
    project: projectName,
    path: projectPath,
    branch: "unknown",
    upstream: null,
    ahead: 0,
    behind: 0,
    staged: 0,
    unstaged: 0,
    untracked: 0,
    isClean: true,
    commits: [],
    branches: [],
  };

  try {
    // Branch
    const branch = await execShell(
      `git -C ${projectPath} rev-parse --abbrev-ref HEAD 2>/dev/null`
    );
    base.branch = branch || "HEAD";

    // Upstream tracking
    const upstream = await execShell(
      `git -C ${projectPath} rev-parse --abbrev-ref --symbolic-full-name @{u} 2>/dev/null || echo ""`
    );
    base.upstream = upstream || null;

    // Ahead/behind
    if (base.upstream) {
      const ab = await execShell(
        `git -C ${projectPath} rev-list --left-right --count HEAD...${base.upstream} 2>/dev/null || echo "0\t0"`
      );
      const [ahead, behind] = ab.split("\t").map(Number);
      base.ahead = ahead || 0;
      base.behind = behind || 0;
    }

    // Status (porcelain)
    const statusRaw = await execShell(
      `git -C ${projectPath} status --porcelain 2>/dev/null`
    );
    if (statusRaw) {
      const lines = statusRaw.split("\n").filter(Boolean);
      for (const line of lines) {
        const x = line[0]; // staged
        const y = line[1]; // unstaged
        if (x !== " " && x !== "?") base.staged++;
        if (y !== " " && y !== "?") base.unstaged++;
        if (x === "?" && y === "?") base.untracked++;
      }
      base.isClean = lines.length === 0;
    } else {
      base.isClean = true;
    }

    // Recent commits
    const logRaw = await execShell(
      `git -C ${projectPath} log --oneline -20 --format="%H|||%h|||%s|||%an|||%aI|||%ar" 2>/dev/null`
    );
    if (logRaw) {
      base.commits = logRaw
        .split("\n")
        .filter(Boolean)
        .map((line) => {
          const [hash, shortHash, subject, author, date, relativeDate] = line.split("|||");
          return { hash, shortHash, subject, author, date, relativeDate };
        });
    }

    // Branches (local)
    const branchRaw = await execShell(
      `git -C ${projectPath} branch --format="%(refname:short)" 2>/dev/null`
    );
    base.branches = branchRaw ? branchRaw.split("\n").filter(Boolean) : [];
  } catch (err: any) {
    base.error = err.message;
  }

  return base;
}

// GET /api/git — list all projects with quick status
app.get("/", async (c) => {
  const results = await Promise.all(
    getProjects().map((p) => getGitStatus(p.path, p.name).catch((e) => ({
      project: p.name,
      path: p.path,
      branch: "unknown",
      upstream: null,
      ahead: 0,
      behind: 0,
      staged: 0,
      unstaged: 0,
      untracked: 0,
      isClean: true,
      commits: [],
      branches: [],
      error: e.message,
    } as GitStatus)))
  );
  return c.json(results);
});

// GET /api/git/:project — detailed status for one project
app.get("/:project", async (c) => {
  const name = c.req.param("project");
  const project = findProject(name);
  if (!project) return c.json({ error: "Unknown project" }, 404);

  const status = await getGitStatus(project.path, project.name);
  return c.json(status);
});

// POST /api/git/:project/pull — git pull
app.post("/:project/pull", async (c) => {
  const name = c.req.param("project");
  const project = findProject(name);
  if (!project) return c.json({ error: "Unknown project" }, 404);

  try {
    const output = await execShell(
      `git -C ${project.path} pull --ff-only 2>&1 || git -C ${project.path} pull 2>&1`
    );
    return c.json({ output });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// POST /api/git/:project/fetch — git fetch
app.post("/:project/fetch", async (c) => {
  const name = c.req.param("project");
  const project = findProject(name);
  if (!project) return c.json({ error: "Unknown project" }, 404);

  try {
    const output = await execShell(`git -C ${project.path} fetch --all 2>&1`);
    return c.json({ output });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

export default app;
