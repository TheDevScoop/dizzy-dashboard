import { Hono } from "hono";
import { findProject, getProjects } from "../lib/registry.ts";
import { execShell } from "../lib/exec.ts";

const AGENT_SERVICE = "http://localhost:3100";

const app = new Hono();

// GET /api/review/projects — list projects with change counts
// MUST be registered before parameterized routes
app.get("/", async (c) => {
  const projects = getProjects();
  const results = await Promise.all(
    projects.map(async (p) => {
      try {
        const status = await execShell(`git -C ${p.path} status --porcelain 2>/dev/null`);
        const lines = status ? status.split("\n").filter(Boolean) : [];
        const branch = await execShell(`git -C ${p.path} rev-parse --abbrev-ref HEAD 2>/dev/null`);
        return {
          name: p.name,
          path: p.path,
          branch,
          changedFiles: lines.length,
          hasChanges: lines.length > 0,
        };
      } catch {
        return { name: p.name, path: p.path, branch: "unknown", changedFiles: 0, hasChanges: false };
      }
    })
  );
  return c.json(results);
});

// GET /api/review/:project/diff — get uncommitted + staged diff for a project
app.get("/:project/diff", async (c) => {
  const name = c.req.param("project");
  const project = findProject(name);
  if (!project) return c.json({ error: "Unknown project" }, 404);

  const base = c.req.query("base"); // optional: compare against branch

  try {
    // Staged + unstaged changes
    const diff = base
      ? await execShell(`git -C ${project.path} diff ${base}...HEAD 2>/dev/null || git -C ${project.path} diff ${base} 2>/dev/null`)
      : await execShell(`git -C ${project.path} diff HEAD 2>/dev/null || git -C ${project.path} diff 2>/dev/null`);

    const stagedDiff = base
      ? ""
      : await execShell(`git -C ${project.path} diff --cached 2>/dev/null`);

    const status = await execShell(`git -C ${project.path} status --porcelain 2>/dev/null`);
    const branch = await execShell(`git -C ${project.path} rev-parse --abbrev-ref HEAD 2>/dev/null`);

    // Recent commits (for context)
    const logCmd = base
      ? `git -C ${project.path} log ${base}...HEAD --oneline 2>/dev/null`
      : `git -C ${project.path} log -10 --oneline 2>/dev/null`;
    const log = await execShell(logCmd);

    // Stat summary
    const statCmd = base
      ? `git -C ${project.path} diff ${base}...HEAD --stat 2>/dev/null || git -C ${project.path} diff ${base} --stat 2>/dev/null`
      : `git -C ${project.path} diff HEAD --stat 2>/dev/null || git -C ${project.path} diff --stat 2>/dev/null`;
    const stat = await execShell(statCmd);

    // List branches for the base selector
    const branches = await execShell(`git -C ${project.path} branch -a --format="%(refname:short)" 2>/dev/null`);

    const combined = [stagedDiff, diff].filter(Boolean).join("\n");

    return c.json({
      project: name,
      branch,
      base: base || "HEAD (working tree)",
      diff: combined,
      stat,
      status,
      log,
      branches: branches ? branches.split("\n").filter(Boolean) : [],
      hasChanges: combined.length > 0,
    });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// POST /api/review/:project — submit diff for agent review
app.post("/:project", async (c) => {
  const name = c.req.param("project");
  const project = findProject(name);
  if (!project) return c.json({ error: "Unknown project" }, 404);

  const body = await c.req.json<{ diff: string; stat: string; branch: string; base: string; log: string }>();

  if (!body.diff) {
    return c.json({ error: "No diff to review" }, 400);
  }

  // Truncate very large diffs to avoid token limits
  const maxDiffLen = 80000;
  const truncatedDiff = body.diff.length > maxDiffLen
    ? body.diff.slice(0, maxDiffLen) + "\n\n... [diff truncated — too large for review]"
    : body.diff;

  const reviewPrompt = `You are a code reviewer for the ${name} project at ${project.path}.

## Changes to Review
- **Branch**: ${body.branch}
- **Comparing against**: ${body.base}
- **Recent commits**:
${body.log || "(no commits)"}

## Diff Stats
${body.stat || "(no stats)"}

## Full Diff
\`\`\`diff
${truncatedDiff}
\`\`\`

## Review Protocol

### 1. Scope Check
Evaluate whether the changes are coherent and purposeful:
- Do the changes address a single concern or are they scattered?
- Is there scope creep or unrelated modifications?

### 2. Code Quality
- TypeScript strict mode compliance (no implicit \`any\`)
- Clean variable names, brief comments on non-obvious logic
- Files should stay under ~500 LOC
- No committed secrets, credentials, or live config values
- Dependencies: are new ones justified?

### 3. Security Review
- Check for prompt injection vectors
- Check for credential exposure
- Check for supply chain risks (new dependencies, postinstall scripts)
- Check for data exfiltration patterns
- Flag any changes to auth, permissions, or secret handling

### 4. Test Assessment
- Bug fixes should include regression tests
- New features should include unit tests
- Are existing tests impacted by these changes?

### 5. Risk Assessment
- What could break that isn't obvious?
- Are there hidden side effects in seemingly innocent changes?
- Does this introduce subtle behavior changes?

## Output Format
Your review MUST include this structured format:
1. **Classification:** bug fix / feature / refactor / security / config / other
2. **Scope verdict:** focused / mixed concerns / scope creep
3. **Code quality:** pass / issues found (list them)
4. **Security:** clear / concerns (list them)
5. **Tests:** adequate / missing (specify what's needed)
6. **Decision:** APPROVE / REQUEST CHANGES (with reason)

Be direct and opinionated. Focus on what matters.`;

  try {
    const res = await fetch(`${AGENT_SERVICE}/task`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "analyze",
        prompt: reviewPrompt,
        cwd: project.path,
        stream: true,
      }),
    });

    const data = await res.json();
    return c.json(data, res.status as any);
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

export default app;
