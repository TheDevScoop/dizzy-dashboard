import { Hono } from "hono";
import { findProject, getProjects } from "../lib/registry.ts";
import { execShell } from "../lib/exec.ts";
import { existsSync } from "fs";
import { join } from "path";

const AGENT_SERVICE = "http://localhost:3100";

interface CheckResult {
  name: string;
  status: "pass" | "fail" | "skip";
  output: string;
  duration: number;
}

async function runCheck(
  name: string,
  cmd: string[],
  cwd: string,
  timeout = 120000,
): Promise<CheckResult> {
  const start = Date.now();
  try {
    const proc = Bun.spawn(cmd, {
      cwd,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, CI: "true", FORCE_COLOR: "0" },
    });

    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      proc.kill();
    }, timeout);

    const [stdout, stderr] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
    ]);
    const exitCode = await proc.exited;
    clearTimeout(timer);

    if (timedOut) {
      return { name, status: "fail", output: `Timed out after ${timeout / 1000}s`, duration: Date.now() - start };
    }

    const output = (stdout + stderr).slice(0, 8000);
    return {
      name,
      status: exitCode === 0 ? "pass" : "fail",
      output: output || (exitCode === 0 ? "OK" : `Exit code ${exitCode}`),
      duration: Date.now() - start,
    };
  } catch (err: any) {
    return { name, status: "fail", output: err.message, duration: Date.now() - start };
  }
}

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

// POST /api/review/:project/checks — run CI-style checks
app.post("/:project/checks", async (c) => {
  const name = c.req.param("project");
  const project = findProject(name);
  if (!project) return c.json({ error: "Unknown project" }, 404);

  const cwd = project.path;

  // Detect tooling
  const hasPkgJson = existsSync(join(cwd, "package.json"));
  const hasBiome = existsSync(join(cwd, "biome.json")) || existsSync(join(cwd, "biome.jsonc"));
  const hasTsConfig = existsSync(join(cwd, "tsconfig.json"));
  const hasBunLock = existsSync(join(cwd, "bun.lockb")) || existsSync(join(cwd, "bun.lock"));
  const pm = hasBunLock ? "bun" : "npm";

  // Read package.json scripts
  let scripts: Record<string, string> = {};
  if (hasPkgJson) {
    try {
      const pkg = JSON.parse(await Bun.file(join(cwd, "package.json")).text());
      scripts = pkg.scripts || {};
    } catch {}
  }

  const checkPromises: Promise<CheckResult>[] = [];

  // Lint
  if (scripts.lint) {
    checkPromises.push(runCheck("lint", [pm, "run", "lint"], cwd));
  } else if (hasBiome) {
    checkPromises.push(runCheck("lint", ["bunx", "@biomejs/biome", "check", "."], cwd));
  } else {
    checkPromises.push(Promise.resolve({ name: "lint", status: "skip" as const, output: "No linter configured", duration: 0 }));
  }

  // Typecheck
  if (scripts.typecheck) {
    checkPromises.push(runCheck("typecheck", [pm, "run", "typecheck"], cwd));
  } else if (hasTsConfig) {
    checkPromises.push(runCheck("typecheck", ["bunx", "tsc", "--noEmit"], cwd));
  } else {
    checkPromises.push(Promise.resolve({ name: "typecheck", status: "skip" as const, output: "No TypeScript config", duration: 0 }));
  }

  // Test
  if (scripts.test) {
    checkPromises.push(runCheck("test", [pm, "run", "test"], cwd));
  } else {
    checkPromises.push(Promise.resolve({ name: "test", status: "skip" as const, output: "No test script configured", duration: 0 }));
  }

  const checks = await Promise.all(checkPromises);
  return c.json({ checks });
});

// POST /api/review/:project/classify — auto-classify changes
app.post("/:project/classify", async (c) => {
  const name = c.req.param("project");
  const project = findProject(name);
  if (!project) return c.json({ error: "Unknown project" }, 404);

  const body = await c.req.json<{ diff: string }>();
  const diff = (body.diff || "").toLowerCase();

  // Category detection (adapted from milady auto-label patterns)
  const categories: Record<string, RegExp[]> = {
    bugfix: [/fix(es|ed)?[\s:]/i, /bug[\s:]/i, /patch/i, /hotfix/i, /resolve[ds]?/i],
    security: [/security/i, /vulnerab/i, /cve-/i, /auth(entication|orization)/i, /credential/i, /injection/i, /xss/i, /csrf/i],
    feature: [/feat(ure)?[\s:]/i, /add(s|ed|ing)?\s/i, /implement/i, /new\s/i],
    refactor: [/refactor/i, /cleanup/i, /restructur/i, /reorganiz/i, /rename/i],
    test: [/test(s|ing)?[\s:]/i, /spec[\s:]/i, /vitest/i, /jest/i, /coverage/i],
    config: [/config/i, /\.env/i, /docker/i, /nginx/i, /ci[\s/]/i, /workflow/i, /deploy/i, /package\.json/i],
    aesthetic: [/style/i, /css/i, /theme/i, /ui[\s/]/i, /design/i, /layout/i, /tailwind/i],
  };

  let category = "other";
  let maxScore = 0;
  for (const [cat, patterns] of Object.entries(categories)) {
    const score = patterns.filter((p) => p.test(diff)).length;
    if (score > maxScore) {
      maxScore = score;
      category = cat;
    }
  }

  // Label detection (from milady auto-label.yml)
  const labelPatterns: Record<string, RegExp> = {
    bug: /fix(es|ed)?|bug|patch|hotfix|error|crash|broken/i,
    security: /security|vulnerab|cve-|auth|credential|secret|injection|xss|csrf/i,
    performance: /perf(ormance)?|optimi[zs]|cache|speed|latency|memory/i,
    plugin: /plugin|extension|addon|connector/i,
    connector: /connector|integration|adapter|bridge/i,
    memory: /memory|knowledge|rag|embedding|vector/i,
  };

  const labels = Object.entries(labelPatterns)
    .filter(([, pattern]) => pattern.test(diff))
    .map(([label]) => label);

  return c.json({ category, labels });
});

// POST /api/review/:project — submit diff for full agent review
app.post("/:project", async (c) => {
  const name = c.req.param("project");
  const project = findProject(name);
  if (!project) return c.json({ error: "Unknown project" }, 404);

  const body = await c.req.json<{
    diff: string;
    stat: string;
    branch: string;
    base: string;
    log: string;
    checks?: CheckResult[];
    category?: string;
  }>();

  if (!body.diff) {
    return c.json({ error: "No diff to review" }, 400);
  }

  // Truncate very large diffs to avoid token limits
  const maxDiffLen = 80000;
  const truncatedDiff = body.diff.length > maxDiffLen
    ? body.diff.slice(0, maxDiffLen) + "\n\n... [diff truncated — too large for review]"
    : body.diff;

  // CI check results section
  let checksSection = "";
  if (body.checks?.length) {
    const checkLines = body.checks.map((ch) => {
      const icon = ch.status === "pass" ? "PASS" : ch.status === "fail" ? "FAIL" : "SKIP";
      return `- ${icon}: ${ch.name}${ch.status === "fail" ? ` — ${ch.output.slice(0, 300)}` : ""}`;
    }).join("\n");
    checksSection = `\n## CI Check Results\n${checkLines}\n`;
  }

  // Auto-classification hint
  let classifySection = "";
  if (body.category) {
    classifySection = `\n## Auto-Classification\nChanges auto-detected as: **${body.category}**\nVerify this independently in your review.\n`;
  }

  const systemPrompt = `You are a senior code reviewer performing a thorough, security-aware review of the ${name} project.
You have read-only access to project files at ${project.path} — you may read any file for additional context, but you MUST NOT create, modify, or delete any files.
Do not use any tools that write or edit files. Only use file-reading tools to gather context about the changes being reviewed.`;

  const reviewPrompt = `Review the following changes to the **${name}** project at \`${project.path}\`.

## Change Context
- **Branch**: ${body.branch}
- **Comparing against**: ${body.base}
- **Recent commits**:
${body.log || "(no commits)"}
${classifySection}${checksSection}
## Diff Stats
${body.stat || "(no stats)"}

## Full Diff
\`\`\`diff
${truncatedDiff}
\`\`\`

## Review Protocol

### 1. Classification
Determine the type of change: bug fix, feature, refactor, security, config, aesthetic, or other.
Consider any auto-classification above as a hint, but verify independently.

### 2. Scope Check
Evaluate change coherence using trust-calibrated depth:
- **In-scope**: Changes are focused and purposeful
- **Requires deep review**: Mixed concerns or large surface area — read related source files for context
- **Out of scope**: Unrelated modifications bundled together

### 3. Code Quality
- TypeScript strict mode compliance — no implicit \`any\`, proper typing
- Clean variable names, brief comments only on non-obvious logic
- Files should stay under ~500 LOC
- No committed secrets, credentials, API keys, or live config values
- Dependencies: are new ones justified? Check for known vulnerabilities
- No dead code, unused imports, or commented-out blocks in new code

### 4. Security Review (Dark Forest Awareness)
Treat every change as potentially adversarial:
- **Prompt injection**: Could any string input manipulate AI behavior?
- **Credential exposure**: Are secrets, tokens, or keys exposed in code or logs?
- **Supply chain**: New dependencies with postinstall scripts? Typosquatting risk?
- **Data exfiltration**: Could changes leak data through logs, errors, or network calls?
- **Auth/permissions**: Any changes to authentication, authorization, or access control?
- **Input validation**: Are user inputs properly sanitized at system boundaries?

### 5. Test Assessment
- Bug fixes MUST include regression tests
- New features should include unit tests
- Are existing tests impacted by these changes?
- Would integration tests catch edge cases?

### 6. Risk Assessment
- What could break that isn't obvious from the diff?
- Hidden side effects in seemingly innocent changes?
- Subtle behavior changes that could cause issues downstream?
- Race conditions, memory leaks, or resource exhaustion risks?

## Required Output Format

Structure your review EXACTLY as follows:

**Classification:** [bug fix / feature / refactor / security / config / aesthetic / other]

**Scope:** [in-scope / requires deep review / out of scope] — [brief explanation]

**Quality:** [pass / issues found]
[If issues: bulleted list of specific issues with file:line references]

**Security:** [clear / concerns]
[If concerns: bulleted list of specific security issues]

**Tests:** [adequate / missing]
[If missing: specify what tests are needed]

**Decision:** [APPROVE / REQUEST CHANGES / CLOSE]
[Brief rationale for decision]

[Additional notes or recommendations if any]`;

  try {
    const res = await fetch(`${AGENT_SERVICE}/task`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "coding",
        prompt: reviewPrompt,
        systemPrompt,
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
