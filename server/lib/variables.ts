import { readFile, readdir, stat } from "fs/promises";
import { existsSync } from "fs";
import path from "path";
import os from "os";
import { PROJECTS } from "./projects.ts";
import { SKILLS_DIR, MCP_PATH, AGENTS_DIR } from "./config-paths.ts";
import { execShell } from "./exec.ts";
import { getGitInfo } from "../routes/projects.ts";
import type { ProjectVariables, SmartSuggestion } from "./variable-types.ts";

const AGENT_SERVICE = "http://localhost:3100";

// Simple TTL cache
const cache = new Map<string, { data: ProjectVariables; ts: number }>();
const CACHE_TTL = 30_000; // 30s

export async function extractProjectVariables(
  projectName: string,
): Promise<ProjectVariables | null> {
  const project = PROJECTS.find((p) => p.name === projectName);
  if (!project) return null;

  // Check cache
  const cached = cache.get(projectName);
  if (cached && Date.now() - cached.ts < CACHE_TTL) {
    return cached.data;
  }

  const [git, claudeMd, skills, agents, memory, tasks, mcp, system] =
    await Promise.all([
      getGitInfo(project.path),
      loadClaudeMd(project.path),
      loadSkills(project.path),
      loadAgents(),
      loadMemory(project.path),
      loadTasks(project.path),
      loadMcp(),
      loadSystem(),
    ]);

  const vars: ProjectVariables = {
    project: {
      name: project.name,
      path: project.path,
      description: project.description,
    },
    git,
    claudeMd,
    skills,
    agents,
    memory,
    tasks,
    mcp,
    system,
  };

  cache.set(projectName, { data: vars, ts: Date.now() });
  return vars;
}

async function loadClaudeMd(projectPath: string): Promise<string | null> {
  try {
    const content = await readFile(path.join(projectPath, "CLAUDE.md"), "utf-8");
    // Truncate to ~1000 chars for context
    return content.length > 1000 ? content.slice(0, 1000) + "\n..." : content;
  } catch {
    return null;
  }
}

async function loadSkills(
  projectPath: string,
): Promise<Array<{ name: string; description?: string }>> {
  const results: Array<{ name: string; description?: string }> = [];

  // Global skills
  await collectSkills(SKILLS_DIR, results);

  // Project-specific skills
  const projectSkillsDir = path.join(projectPath, ".claude", "skills");
  await collectSkills(projectSkillsDir, results);

  return results;
}

async function collectSkills(
  dir: string,
  results: Array<{ name: string; description?: string }>,
) {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const skillFile = path.join(dir, entry.name, "SKILL.md");
      try {
        const content = await readFile(skillFile, "utf-8");
        const fmMatch = content.match(/^---\n([\s\S]*?)\n---/);
        let description: string | undefined;
        if (fmMatch) {
          const descMatch = fmMatch[1].match(/description:\s*(.+)/);
          if (descMatch) description = descMatch[1].trim();
        }
        results.push({ name: entry.name, description });
      } catch {
        results.push({ name: entry.name });
      }
    }
  } catch {
    // Directory doesn't exist
  }
}

async function loadAgents(): Promise<
  Array<{ name: string; description?: string }>
> {
  try {
    const files = await readdir(AGENTS_DIR);
    const agents: Array<{ name: string; description?: string }> = [];
    for (const file of files) {
      if (!file.endsWith(".md")) continue;
      try {
        const content = await readFile(path.join(AGENTS_DIR, file), "utf-8");
        const fmMatch = content.match(/^---\n([\s\S]*?)\n---/);
        let description: string | undefined;
        if (fmMatch) {
          const descMatch = fmMatch[1].match(/description:\s*(.+)/);
          if (descMatch) description = descMatch[1].trim();
        }
        agents.push({ name: file.replace(".md", ""), description });
      } catch {
        agents.push({ name: file.replace(".md", "") });
      }
    }
    return agents;
  } catch {
    return [];
  }
}

async function loadMemory(
  projectPath: string,
): Promise<Array<{ name: string; preview: string }>> {
  // Encode project path for memory directory lookup
  const encoded = projectPath.replace(/\//g, "-");
  const memoryDir = path.join(
    "/root/.claude/projects",
    encoded,
    "memory",
  );

  try {
    const files = await readdir(memoryDir);
    const results: Array<{ name: string; preview: string }> = [];
    for (const file of files) {
      if (!file.endsWith(".md")) continue;
      try {
        const content = await readFile(path.join(memoryDir, file), "utf-8");
        // First 200 chars as preview
        const preview =
          content.length > 200 ? content.slice(0, 200) + "..." : content;
        results.push({ name: file, preview });
      } catch {
        results.push({ name: file, preview: "" });
      }
    }
    return results;
  } catch {
    return [];
  }
}

async function loadTasks(projectPath: string): Promise<ProjectVariables["tasks"]> {
  try {
    const res = await fetch(`${AGENT_SERVICE}/tasks?limit=50`);
    if (!res.ok) throw new Error("Failed to fetch tasks");
    const allTasks: any[] = await res.json();

    // Filter tasks by project cwd
    const projectTasks = allTasks.filter(
      (t: any) => t.cwd && t.cwd.startsWith(projectPath),
    );

    const total = projectTasks.length;
    const errors = projectTasks.filter((t: any) => t.status === "error").length;
    const errorRate = total > 0 ? errors / total : 0;

    // Count common types
    const typeCounts = new Map<string, number>();
    for (const t of projectTasks) {
      const type = t.type || "unknown";
      typeCounts.set(type, (typeCounts.get(type) || 0) + 1);
    }
    const commonTypes = [...typeCounts.entries()]
      .map(([type, count]) => ({ type, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    // Recent 5 tasks
    const recent = projectTasks.slice(0, 5).map((t: any) => ({
      type: t.type || "unknown",
      prompt: (t.prompt || "").slice(0, 100),
      status: t.status || "unknown",
      error: t.error,
      created_at: t.created_at || t.createdAt || "",
    }));

    return { total, recent, errorRate, commonTypes };
  } catch {
    return { total: 0, recent: [], errorRate: 0, commonTypes: [] };
  }
}

async function loadMcp(): Promise<Array<{ name: string; type?: string }>> {
  try {
    const content = await readFile(MCP_PATH, "utf-8");
    const config = JSON.parse(content);
    const servers = config.mcpServers ?? config;
    return Object.entries(servers).map(([name, cfg]: [string, any]) => ({
      name,
      type: cfg.type || (cfg.command ? "stdio" : cfg.url ? "sse" : undefined),
    }));
  } catch {
    return [];
  }
}

async function loadSystem(): Promise<ProjectVariables["system"]> {
  const cpus = os.cpus();
  const cpuLoad =
    cpus.reduce((acc, cpu) => {
      const total = Object.values(cpu.times).reduce((a, b) => a + b, 0);
      return acc + (1 - cpu.times.idle / total);
    }, 0) / cpus.length;

  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const memoryPercent = ((totalMem - freeMem) / totalMem) * 100;

  let diskPercent = "N/A";
  try {
    const { execShell } = await import("./exec.ts");
    const dfOutput = await execShell("df -h / | awk 'NR==2 {print $5}'");
    diskPercent = dfOutput.trim();
  } catch {}

  return {
    cpuLoad: Math.round(cpuLoad * 100),
    memoryPercent: Math.round(memoryPercent),
    diskPercent,
  };
}

export function variablesToContext(vars: ProjectVariables): string {
  const lines: string[] = [];
  lines.push("<project_context>");

  // Project info
  lines.push(`  <project name="${vars.project.name}" path="${vars.project.path}">`);
  lines.push(`    ${vars.project.description}`);
  lines.push("  </project>");

  // Git
  if (vars.git) {
    lines.push(
      `  <git branch="${vars.git.branch}" dirty="${vars.git.dirty}" changed_files="${vars.git.changedFiles}">`,
    );
    lines.push(`    Last commit: ${vars.git.lastCommit}`);
    lines.push("  </git>");
  }

  // CLAUDE.md
  if (vars.claudeMd) {
    lines.push("  <claude_md>");
    lines.push(`    ${vars.claudeMd.split("\n").join("\n    ")}`);
    lines.push("  </claude_md>");
  }

  // Skills
  if (vars.skills.length > 0) {
    lines.push("  <skills>");
    for (const s of vars.skills) {
      lines.push(
        `    <skill name="${s.name}"${s.description ? ` description="${s.description}"` : ""} />`,
      );
    }
    lines.push("  </skills>");
  }

  // Agents
  if (vars.agents.length > 0) {
    lines.push("  <agents>");
    for (const a of vars.agents) {
      lines.push(
        `    <agent name="${a.name}"${a.description ? ` description="${a.description}"` : ""} />`,
      );
    }
    lines.push("  </agents>");
  }

  // Memory
  if (vars.memory.length > 0) {
    lines.push("  <memory>");
    for (const m of vars.memory) {
      lines.push(`    <file name="${m.name}">${m.preview}</file>`);
    }
    lines.push("  </memory>");
  }

  // Tasks
  if (vars.tasks.total > 0) {
    lines.push(
      `  <tasks total="${vars.tasks.total}" error_rate="${(vars.tasks.errorRate * 100).toFixed(0)}%">`,
    );
    for (const t of vars.tasks.recent) {
      lines.push(
        `    <task type="${t.type}" status="${t.status}">${t.prompt}${t.error ? ` [error: ${t.error}]` : ""}</task>`,
      );
    }
    if (vars.tasks.commonTypes.length > 0) {
      lines.push(
        `    <common_types>${vars.tasks.commonTypes.map((t) => `${t.type}(${t.count})`).join(", ")}</common_types>`,
      );
    }
    lines.push("  </tasks>");
  }

  // MCP
  if (vars.mcp.length > 0) {
    lines.push("  <mcp_servers>");
    for (const m of vars.mcp) {
      lines.push(
        `    <server name="${m.name}"${m.type ? ` type="${m.type}"` : ""} />`,
      );
    }
    lines.push("  </mcp_servers>");
  }

  // System
  lines.push(
    `  <system cpu="${vars.system.cpuLoad}%" memory="${vars.system.memoryPercent}%" disk="${vars.system.diskPercent}" />`,
  );

  lines.push("</project_context>");
  return lines.join("\n");
}

// --- Deep context for AI-powered suggestions ---

export interface AISuggestion {
  label: string;
  prompt: string;
  reason: string;
}

async function getLocalChanges(projectPath: string): Promise<string> {
  try {
    const [log, diff, status] = await Promise.all([
      execShell(`git -C ${projectPath} log --oneline -10 2>/dev/null`),
      execShell(`git -C ${projectPath} diff --stat 2>/dev/null`),
      execShell(`git -C ${projectPath} status --short 2>/dev/null`),
    ]);
    const parts: string[] = [];
    if (log) parts.push(`Recent commits:\n${log}`);
    if (status) parts.push(`Working tree:\n${status}`);
    if (diff) parts.push(`Diff summary:\n${diff}`);
    return parts.join("\n\n") || "No local changes.";
  } catch {
    return "Unable to read local git state.";
  }
}

async function getGitHubActivity(projectPath: string): Promise<string> {
  try {
    // Detect the GitHub remote (prefer 'dizzy', fall back to 'origin')
    let remote = "";
    try {
      remote = await execShell(`git -C ${projectPath} remote get-url dizzy 2>/dev/null`);
    } catch {}
    if (!remote) {
      try {
        remote = await execShell(`git -C ${projectPath} remote get-url origin 2>/dev/null`);
      } catch {}
    }
    if (!remote) return "No GitHub remote configured.";

    // Extract owner/repo from SSH or HTTPS URL
    const match = remote.match(/github\.com[:/]([^/]+\/[^/.]+)/);
    if (!match) return "Could not parse GitHub remote.";
    const repo = match[1];

    const [commits, prs, issues, branches] = await Promise.all([
      execShell(`gh api repos/${repo}/commits?per_page=5 --jq '.[].commit | "\\(.committer.date | split("T")[0]) \\(.message | split("\\n")[0])"' 2>/dev/null`).catch(() => ""),
      execShell(`gh pr list --repo ${repo} --limit 5 --json number,title,state --jq '.[] | "#\\(.number) [\\(.state)] \\(.title)"' 2>/dev/null`).catch(() => ""),
      execShell(`gh issue list --repo ${repo} --limit 5 --json number,title,state --jq '.[] | "#\\(.number) [\\(.state)] \\(.title)"' 2>/dev/null`).catch(() => ""),
      execShell(`gh api repos/${repo}/branches?per_page=10 --jq '.[].name' 2>/dev/null`).catch(() => ""),
    ]);

    const parts: string[] = [`Repository: ${repo}`];
    if (commits) parts.push(`Recent GitHub commits:\n${commits}`);
    if (prs) parts.push(`Open PRs:\n${prs}`);
    else parts.push("No open PRs.");
    if (issues) parts.push(`Open issues:\n${issues}`);
    else parts.push("No open issues.");
    if (branches) parts.push(`Active branches:\n${branches}`);
    return parts.join("\n\n");
  } catch {
    return "Unable to fetch GitHub activity.";
  }
}

export async function generateAISuggestions(
  projectName: string,
): Promise<AISuggestion[]> {
  const project = PROJECTS.find((p) => p.name === projectName);
  if (!project) return [];

  // Gather all context in parallel
  const [vars, localChanges, githubActivity] = await Promise.all([
    extractProjectVariables(projectName),
    getLocalChanges(project.path),
    getGitHubActivity(project.path),
  ]);

  if (!vars) return [];

  // Build the full context block
  const contextXml = variablesToContext(vars);
  const fullContext = `${contextXml}

<local_changes>
${localChanges}
</local_changes>

<github_activity>
${githubActivity}
</github_activity>`;

  // Delegate to agent service (Node.js) which handles Claude CLI spawning reliably
  try {
    const res = await fetch(`${AGENT_SERVICE}/suggest`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ context: fullContext }),
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data.slice(0, 3) : [];
  } catch (err) {
    console.error("[suggest] agent service error:", err);
    return [];
  }
}

export function buildSmartSuggestions(vars: ProjectVariables): SmartSuggestion[] {
  const suggestions: SmartSuggestion[] = [];

  // Git dirty → suggest commit
  if (vars.git?.dirty) {
    suggestions.push({
      label: "Commit changes",
      prompt: `Review and commit the ${vars.git.changedFiles} uncommitted change${vars.git.changedFiles !== 1 ? "s" : ""} with a descriptive message`,
      reason: `${vars.git.changedFiles} uncommitted file${vars.git.changedFiles !== 1 ? "s" : ""} on ${vars.git.branch}`,
    });
  }

  // Recent failed tasks → suggest debug
  const failedTasks = vars.tasks.recent.filter((t) => t.status === "error");
  if (failedTasks.length > 0) {
    const lastFailed = failedTasks[0];
    suggestions.push({
      label: "Debug last error",
      prompt: `Debug the recent error: ${lastFailed.prompt}${lastFailed.error ? ` — Error: ${lastFailed.error}` : ""}`,
      reason: `${failedTasks.length} recent task${failedTasks.length !== 1 ? "s" : ""} failed`,
    });
  }

  // Has CLAUDE.md → suggest review
  if (vars.claudeMd) {
    suggestions.push({
      label: "Review CLAUDE.md",
      prompt: "Review the CLAUDE.md project instructions and suggest any improvements or missing information",
      reason: "Project has CLAUDE.md configuration",
    });
  }

  // High error rate
  if (vars.tasks.errorRate > 0.3 && vars.tasks.total >= 5) {
    suggestions.push({
      label: "Investigate failures",
      prompt: `Investigate why ${(vars.tasks.errorRate * 100).toFixed(0)}% of recent tasks are failing and suggest fixes`,
      reason: `High error rate: ${(vars.tasks.errorRate * 100).toFixed(0)}%`,
    });
  }

  // System health
  if (vars.system.memoryPercent > 85) {
    suggestions.push({
      label: "Check memory usage",
      prompt: "Check what's consuming the most memory and suggest ways to free up resources",
      reason: `Memory usage at ${vars.system.memoryPercent}%`,
    });
  }

  // Git branch not main → suggest PR
  if (vars.git && vars.git.branch !== "main" && vars.git.branch !== "master") {
    suggestions.push({
      label: "Create PR",
      prompt: `Review changes on branch '${vars.git.branch}' and create a pull request`,
      reason: `Working on branch: ${vars.git.branch}`,
    });
  }

  // No tasks yet → suggest exploration
  if (vars.tasks.total === 0) {
    suggestions.push({
      label: "Explore project",
      prompt: `Explore the ${vars.project.name} project structure, understand the architecture, and summarize key components`,
      reason: "No task history for this project",
    });
  }

  return suggestions.slice(0, 6); // Max 6 suggestions
}
