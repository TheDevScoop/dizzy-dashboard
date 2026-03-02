import { Hono } from "hono";
import { execShell } from "../lib/exec.ts";
import { getProjects } from "../lib/registry.ts";

const app = new Hono();

const KNOWN_ACCOUNTS = [
  { login: "Dizzy-isy-is-not-a-bot", label: "Dizzy", role: "bot" },
  { login: "Dexploarer", label: "Dexploarer", role: "owner" },
];

// GET /repos — list repos for an owner
app.get("/repos", async (c) => {
  const owner = c.req.query("owner") || "Dizzy-isy-is-not-a-bot";
  const limit = c.req.query("limit") || "30";
  try {
    const raw = await execShell(
      `gh repo list ${owner} --limit ${limit} --json name,description,url,visibility,primaryLanguage,updatedAt,isArchived --no-archived`
    );
    const repos = JSON.parse(raw || "[]");
    return c.json(repos);
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// GET /search — search GitHub repos
app.get("/search", async (c) => {
  const q = c.req.query("q");
  if (!q) return c.json({ error: "Missing ?q= parameter" }, 400);
  const limit = c.req.query("limit") || "20";
  try {
    const raw = await execShell(
      `gh search repos ${JSON.stringify(q)} --limit ${limit} --json fullName,description,url,visibility,language,updatedAt`
    );
    const repos = JSON.parse(raw || "[]");
    return c.json(repos);
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// GET /accounts — return known GitHub accounts
app.get("/accounts", (c) => {
  return c.json(KNOWN_ACCOUNTS);
});

// GET /repos/:owner/:repo/prs — list pull requests
app.get("/repos/:owner/:repo/prs", async (c) => {
  const owner = c.req.param("owner");
  const repo = c.req.param("repo");
  const state = c.req.query("state") || "all";
  const limit = c.req.query("limit") || "20";
  try {
    const raw = await execShell(
      `gh pr list --repo ${owner}/${repo} --state ${state} --limit ${limit} --json number,title,state,author,createdAt,updatedAt,labels,headRefName,baseRefName,additions,deletions,comments`
    );
    return c.json(JSON.parse(raw || "[]"));
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// GET /repos/:owner/:repo/prs/:number — PR detail with comments
app.get("/repos/:owner/:repo/prs/:number", async (c) => {
  const owner = c.req.param("owner");
  const repo = c.req.param("repo");
  const num = c.req.param("number");
  try {
    const [prRaw, commentsRaw, reviewsRaw] = await Promise.all([
      execShell(
        `gh pr view ${num} --repo ${owner}/${repo} --json number,title,state,body,author,createdAt,updatedAt,labels,headRefName,baseRefName,additions,deletions,mergeable,reviewDecision,commits`
      ),
      execShell(
        `gh api repos/${owner}/${repo}/issues/${num}/comments --jq '[.[] | {id, body, user: .user.login, createdAt: .created_at, updatedAt: .updated_at}]' 2>/dev/null`
      ).catch(() => "[]"),
      execShell(
        `gh api repos/${owner}/${repo}/pulls/${num}/reviews --jq '[.[] | {id, body, state, user: .user.login, submittedAt: .submitted_at}]' 2>/dev/null`
      ).catch(() => "[]"),
    ]);
    const pr = JSON.parse(prRaw || "{}");
    pr.comments = JSON.parse(commentsRaw || "[]");
    pr.reviews = JSON.parse(reviewsRaw || "[]");
    return c.json(pr);
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// GET /repos/:owner/:repo/issues — list issues
app.get("/repos/:owner/:repo/issues", async (c) => {
  const owner = c.req.param("owner");
  const repo = c.req.param("repo");
  const state = c.req.query("state") || "all";
  const limit = c.req.query("limit") || "20";
  try {
    const raw = await execShell(
      `gh issue list --repo ${owner}/${repo} --state ${state} --limit ${limit} --json number,title,state,author,createdAt,updatedAt,labels,comments`
    );
    return c.json(JSON.parse(raw || "[]"));
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// GET /repos/:owner/:repo/issues/:number — issue detail with comments
app.get("/repos/:owner/:repo/issues/:number", async (c) => {
  const owner = c.req.param("owner");
  const repo = c.req.param("repo");
  const num = c.req.param("number");
  try {
    const [issueRaw, commentsRaw] = await Promise.all([
      execShell(
        `gh issue view ${num} --repo ${owner}/${repo} --json number,title,state,body,author,createdAt,updatedAt,labels,assignees`
      ),
      execShell(
        `gh api repos/${owner}/${repo}/issues/${num}/comments --jq '[.[] | {id, body, user: .user.login, createdAt: .created_at, updatedAt: .updated_at}]' 2>/dev/null`
      ).catch(() => "[]"),
    ]);
    const issue = JSON.parse(issueRaw || "{}");
    issue.comments = JSON.parse(commentsRaw || "[]");
    return c.json(issue);
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// --- Auto-address: launch an agent to fix a PR or issue ---

const AGENT_SERVICE = "http://localhost:3100";

// Resolve owner/repo to a local project path by matching git remotes
async function resolveLocalPath(owner: string, repo: string): Promise<string | null> {
  const needle = `${owner}/${repo}`.toLowerCase();
  const projects = getProjects();
  for (const p of projects) {
    try {
      const remotes = await execShell(`git -C ${p.path} remote -v 2>/dev/null`);
      if (remotes.toLowerCase().includes(needle)) return p.path;
    } catch {
      // not a git repo or no remotes
    }
  }
  return null;
}

// POST /address — start an agent to address a PR or issue
app.post("/address", async (c) => {
  const body = await c.req.json<{
    type: "pr" | "issue";
    owner: string;
    repo: string;
    number: number;
  }>();

  const { type, owner, repo, number: num } = body;
  if (!type || !owner || !repo || !num) {
    return c.json({ error: "Missing required fields: type, owner, repo, number" }, 400);
  }

  const fullRepo = `${owner}/${repo}`;

  try {
    // Resolve to local path
    let cwd = await resolveLocalPath(owner, repo);
    if (!cwd) {
      return c.json({ error: `No local project found for ${fullRepo}. Clone it first.` }, 404);
    }

    let prompt: string;

    if (type === "pr") {
      // Fetch PR detail + comments + reviews + diff
      const [prRaw, commentsRaw, reviewsRaw, diffRaw] = await Promise.all([
        execShell(
          `gh pr view ${num} --repo ${fullRepo} --json number,title,state,body,author,headRefName,baseRefName,additions,deletions,reviewDecision`
        ),
        execShell(
          `gh api repos/${fullRepo}/issues/${num}/comments --jq '[.[] | {body, user: .user.login}]' 2>/dev/null`
        ).catch(() => "[]"),
        execShell(
          `gh api repos/${fullRepo}/pulls/${num}/reviews --jq '[.[] | {body, state, user: .user.login}]' 2>/dev/null`
        ).catch(() => "[]"),
        execShell(
          `gh pr diff ${num} --repo ${fullRepo} 2>/dev/null`
        ).catch(() => ""),
      ]);

      const pr = JSON.parse(prRaw || "{}");
      const comments = JSON.parse(commentsRaw || "[]");
      const reviews = JSON.parse(reviewsRaw || "[]");

      // Truncate diff if massive
      const diff = diffRaw.length > 60000
        ? diffRaw.slice(0, 60000) + "\n\n... [diff truncated]"
        : diffRaw;

      // Build review feedback summary
      const feedbackParts: string[] = [];
      for (const r of reviews) {
        if (r.body && r.state !== "APPROVED" && r.state !== "DISMISSED") {
          feedbackParts.push(`[${r.state}] ${r.user}: ${r.body}`);
        }
      }
      for (const cm of comments) {
        if (cm.body) {
          feedbackParts.push(`${cm.user}: ${cm.body}`);
        }
      }
      const feedback = feedbackParts.join("\n\n---\n\n");

      prompt = `You are addressing PR #${num} in ${fullRepo}.

## PR: ${pr.title || `#${num}`}
- **Branch**: ${pr.headRefName} → ${pr.baseRefName}
- **State**: ${pr.state} | Review: ${pr.reviewDecision || "none"}
- **Author**: ${pr.author?.login || "unknown"}
- **Changes**: +${pr.additions || 0} -${pr.deletions || 0}

## PR Description
${pr.body || "(no description)"}

## Review Feedback & Comments
${feedback || "(no feedback)"}

## Current Diff
\`\`\`diff
${diff || "(no diff available)"}
\`\`\`

## Your Task
1. First, checkout the PR branch: \`git checkout ${pr.headRefName}\` and pull latest
2. Read and understand the review feedback and comments above carefully
3. Address ALL the requested changes, fixes, and concerns raised by reviewers
4. Make the code changes needed to resolve every piece of feedback
5. Commit your changes with a clear message referencing PR #${num}
6. Push to the PR branch: \`git push\`

Be thorough — address every comment and review concern. If a reviewer requested changes, make those exact changes.`;

    } else {
      // Issue
      const [issueRaw, commentsRaw] = await Promise.all([
        execShell(
          `gh issue view ${num} --repo ${fullRepo} --json number,title,state,body,author,labels,assignees`
        ),
        execShell(
          `gh api repos/${fullRepo}/issues/${num}/comments --jq '[.[] | {body, user: .user.login}]' 2>/dev/null`
        ).catch(() => "[]"),
      ]);

      const issue = JSON.parse(issueRaw || "{}");
      const comments = JSON.parse(commentsRaw || "[]");

      const commentText = comments
        .map((cm: any) => `${cm.user}: ${cm.body}`)
        .join("\n\n---\n\n");

      const labels = (issue.labels || []).map((l: any) => l.name).join(", ");

      prompt = `You are addressing Issue #${num} in ${fullRepo}.

## Issue: ${issue.title || `#${num}`}
- **State**: ${issue.state}
- **Author**: ${issue.author?.login || "unknown"}
- **Labels**: ${labels || "none"}
- **Assignees**: ${(issue.assignees || []).map((a: any) => a.login).join(", ") || "none"}

## Issue Description
${issue.body || "(no description)"}

## Comments & Discussion
${commentText || "(no comments)"}

## Your Task
1. First, create a new branch for this fix: \`git checkout -b fix/issue-${num}\` (from the default branch)
2. Read the issue description and all comments carefully to understand what needs to be done
3. Investigate the codebase to understand the relevant code
4. Implement the fix or feature described in the issue
5. Address any additional context or requirements from the comments
6. Commit your changes with a clear message referencing Issue #${num}
7. Push the branch: \`git push -u origin fix/issue-${num}\`
8. Create a PR: \`gh pr create --repo ${fullRepo} --title "Fix #${num}: ${(issue.title || "").replace(/"/g, '\\"')}" --body "Addresses #${num}"\`

Be thorough — address the full scope of the issue and any clarifications from comments.`;
    }

    // Submit to agent-service as a coding task with streaming
    const taskRes = await fetch(`${AGENT_SERVICE}/task`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "coding",
        prompt,
        cwd,
        stream: true,
      }),
    });

    const data = await taskRes.json();
    return c.json(data, taskRes.status as any);
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

export default app;
