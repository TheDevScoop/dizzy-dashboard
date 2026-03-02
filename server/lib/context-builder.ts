import { readFile, readdir, mkdir, writeFile, unlink } from "fs/promises";
import { existsSync } from "fs";
import path from "path";
import { findProject } from "./registry.ts";
import { CLAUDE_DIR } from "./config-paths.ts";
import {
  extractProjectVariables,
  variablesToContext,
  getLocalChanges,
  getGitHubActivity,
} from "./variables.ts";
import { execShell } from "./exec.ts";

const AGENT_SERVICE = "http://localhost:3100";

// --- Types ---

export interface ContextDoc {
  name: string;
  type: "main" | "compaction" | "custom";
  content: string;
  generatedAt: string;
  stale: boolean;
  sources: string[];
  tokenEstimate: number;
}

// --- Storage helpers ---

function encodePath(projectPath: string): string {
  return projectPath.replace(/\//g, "-");
}

function contextsDir(projectPath: string): string {
  return path.join(CLAUDE_DIR, "projects", encodePath(projectPath), "contexts");
}

async function ensureContextsDir(projectPath: string): Promise<string> {
  const dir = contextsDir(projectPath);
  if (!existsSync(dir)) {
    await mkdir(dir, { recursive: true });
  }
  return dir;
}

function estimateTokens(text: string): number {
  // Rough estimate: ~4 chars per token for English text
  return Math.ceil(text.length / 4);
}

export async function listContexts(projectName: string): Promise<ContextDoc[]> {
  const project = findProject(projectName);
  if (!project) return [];

  const dir = contextsDir(project.path);
  if (!existsSync(dir)) return [];

  try {
    const files = await readdir(dir);
    const docs: ContextDoc[] = [];
    for (const file of files) {
      if (!file.endsWith(".json")) continue;
      try {
        const raw = await readFile(path.join(dir, file), "utf-8");
        docs.push(JSON.parse(raw));
      } catch {
        // Skip corrupt files
      }
    }
    return docs.sort((a, b) => {
      // main first, compaction second, custom alphabetical
      const order = { main: 0, compaction: 1, custom: 2 };
      return (order[a.type] ?? 2) - (order[b.type] ?? 2) || a.name.localeCompare(b.name);
    });
  } catch {
    return [];
  }
}

export async function getContext(projectName: string, contextName: string): Promise<ContextDoc | null> {
  const project = findProject(projectName);
  if (!project) return null;

  const filePath = path.join(contextsDir(project.path), `${contextName}.json`);
  try {
    const raw = await readFile(filePath, "utf-8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function saveContext(projectPath: string, doc: ContextDoc): Promise<void> {
  const dir = await ensureContextsDir(projectPath);
  await writeFile(path.join(dir, `${doc.name}.json`), JSON.stringify(doc, null, 2) + "\n", "utf-8");
}

export async function deleteContext(projectName: string, contextName: string): Promise<boolean> {
  const project = findProject(projectName);
  if (!project) return false;

  const filePath = path.join(contextsDir(project.path), `${contextName}.json`);
  try {
    await unlink(filePath);
    return true;
  } catch {
    return false;
  }
}

// --- Gathering helpers ---

async function loadFullClaudeMd(projectPath: string): Promise<string | null> {
  try {
    return await readFile(path.join(projectPath, "CLAUDE.md"), "utf-8");
  } catch {
    return null;
  }
}

async function loadDirectoryTree(projectPath: string): Promise<string> {
  try {
    return await execShell(
      `find ${projectPath} -maxdepth 3 -not -path '*/node_modules/*' -not -path '*/.git/*' -not -path '*/dist/*' -not -path '*/.next/*' | head -200`
    );
  } catch {
    return "";
  }
}

async function loadPackageJson(projectPath: string): Promise<string> {
  try {
    const raw = await readFile(path.join(projectPath, "package.json"), "utf-8");
    const pkg = JSON.parse(raw);
    const parts: string[] = [];
    if (pkg.name) parts.push(`Name: ${pkg.name}`);
    if (pkg.description) parts.push(`Description: ${pkg.description}`);
    if (pkg.scripts) {
      parts.push(`Scripts: ${Object.keys(pkg.scripts).join(", ")}`);
    }
    if (pkg.dependencies) {
      parts.push(`Dependencies: ${Object.keys(pkg.dependencies).join(", ")}`);
    }
    if (pkg.devDependencies) {
      parts.push(`Dev deps: ${Object.keys(pkg.devDependencies).join(", ")}`);
    }
    return parts.join("\n");
  } catch {
    return "";
  }
}

async function loadFullMemory(projectPath: string): Promise<string> {
  const encoded = projectPath.replace(/\//g, "-");
  const memoryDir = path.join("/root/.claude/projects", encoded, "memory");

  try {
    const files = await readdir(memoryDir);
    const parts: string[] = [];
    for (const file of files) {
      if (!file.endsWith(".md")) continue;
      try {
        const content = await readFile(path.join(memoryDir, file), "utf-8");
        parts.push(`--- ${file} ---\n${content}`);
      } catch {
        // skip
      }
    }
    return parts.join("\n\n") || "No memory files.";
  } catch {
    return "No memory directory.";
  }
}

// --- Generation ---

async function gatherRawContext(
  projectName: string,
  projectPath: string,
): Promise<{ content: string; sources: string[] }> {
  const sources: string[] = [];

  const [vars, fullClaudeMd, dirTree, packageInfo, localChanges, githubActivity, fullMemory] =
    await Promise.all([
      extractProjectVariables(projectName),
      loadFullClaudeMd(projectPath),
      loadDirectoryTree(projectPath),
      loadPackageJson(projectPath),
      getLocalChanges(projectPath),
      getGitHubActivity(projectPath),
      loadFullMemory(projectPath),
    ]);

  const sections: string[] = [];

  if (vars) {
    sections.push(`<project_variables>\n${variablesToContext(vars)}\n</project_variables>`);
    sources.push("variables");
  }

  if (fullClaudeMd) {
    sections.push(`<claude_md_full>\n${fullClaudeMd}\n</claude_md_full>`);
    sources.push("claude-md");
  }

  if (dirTree) {
    sections.push(`<directory_tree>\n${dirTree}\n</directory_tree>`);
    sources.push("directory");
  }

  if (packageInfo) {
    sections.push(`<package_json>\n${packageInfo}\n</package_json>`);
    sources.push("package-json");
  }

  sections.push(`<local_changes>\n${localChanges}\n</local_changes>`);
  sources.push("git");

  sections.push(`<github_activity>\n${githubActivity}\n</github_activity>`);
  sources.push("github");

  sections.push(`<memory_files>\n${fullMemory}\n</memory_files>`);
  sources.push("memory");

  return { content: sections.join("\n\n"), sources };
}

export async function generateMainContext(projectName: string): Promise<ContextDoc> {
  const project = findProject(projectName);
  if (!project) throw new Error(`Unknown project: ${projectName}`);

  const { content, sources } = await gatherRawContext(projectName, project.path);

  const doc: ContextDoc = {
    name: "main",
    type: "main",
    content,
    generatedAt: new Date().toISOString(),
    stale: false,
    sources,
    tokenEstimate: estimateTokens(content),
  };

  await saveContext(project.path, doc);
  return doc;
}

export async function generateCompactionContext(projectName: string): Promise<ContextDoc> {
  const project = findProject(projectName);
  if (!project) throw new Error(`Unknown project: ${projectName}`);

  // Build compaction from live variables (lean, no AI needed)
  const vars = await extractProjectVariables(projectName);

  const lines: string[] = [];
  lines.push(`<compaction_context>`);
  lines.push(`  <project name="${project.name}" path="${project.path}">${project.description}</project>`);

  if (vars?.git) {
    lines.push(`  <git branch="${vars.git.branch}" dirty="${vars.git.dirty}" changed_files="${vars.git.changedFiles}">`);
    lines.push(`    Last commit: ${vars.git.lastCommit}`);
    lines.push(`  </git>`);
  }

  if (vars?.claudeMd) {
    // Include CLAUDE.md but cap at 1500 chars for compaction
    const md = vars.claudeMd.length > 1500 ? vars.claudeMd.slice(0, 1500) + "\n..." : vars.claudeMd;
    lines.push(`  <claude_md>${md}</claude_md>`);
  }

  // Recent tasks and errors
  if (vars?.tasks && vars.tasks.total > 0) {
    const failed = vars.tasks.recent.filter((t) => t.status === "error");
    lines.push(`  <tasks total="${vars.tasks.total}" error_rate="${(vars.tasks.errorRate * 100).toFixed(0)}%">`);
    for (const t of vars.tasks.recent.slice(0, 3)) {
      lines.push(`    <task type="${t.type}" status="${t.status}">${t.prompt}${t.error ? ` [error: ${t.error}]` : ""}</task>`);
    }
    lines.push(`  </tasks>`);
  }

  // Memory summaries
  if (vars?.memory && vars.memory.length > 0) {
    lines.push(`  <memory>`);
    for (const m of vars.memory) {
      lines.push(`    <file name="${m.name}">${m.preview}</file>`);
    }
    lines.push(`  </memory>`);
  }

  // Available skills (names only)
  if (vars?.skills && vars.skills.length > 0) {
    lines.push(`  <skills>${vars.skills.map((s) => s.name).join(", ")}</skills>`);
  }

  // MCP servers (names only)
  if (vars?.mcp && vars.mcp.length > 0) {
    lines.push(`  <mcp>${vars.mcp.map((m) => m.name).join(", ")}</mcp>`);
  }

  // System
  if (vars?.system) {
    lines.push(`  <system cpu="${vars.system.cpuLoad}%" memory="${vars.system.memoryPercent}%" disk="${vars.system.diskPercent}" />`);
  }

  lines.push(`</compaction_context>`);
  const content = lines.join("\n");

  const doc: ContextDoc = {
    name: "compaction",
    type: "compaction",
    content,
    generatedAt: new Date().toISOString(),
    stale: false,
    sources: ["variables", "claude-md", "git", "memory"],
    tokenEstimate: estimateTokens(content),
  };

  await saveContext(project.path, doc);
  return doc;
}

export async function generateCustomContext(
  projectName: string,
  name: string,
  instructions: string,
): Promise<ContextDoc> {
  const project = findProject(projectName);
  if (!project) throw new Error(`Unknown project: ${projectName}`);

  // Load or generate main context for reference
  let mainDoc = await getContext(projectName, "main");
  if (!mainDoc) {
    mainDoc = await generateMainContext(projectName);
  }

  // Use agent-service task endpoint to generate custom context with AI
  let content: string;
  try {
    const taskRes = await fetch(`${AGENT_SERVICE}/task`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "analyze",
        prompt: `Generate a custom context document for the "${projectName}" project.

Instructions: ${instructions}

Using the full project context below, create a targeted context document that follows the instructions above. Include only what's relevant. Format with clear XML structure.

Full project context:
${mainDoc.content}`,
        cwd: project.path,
      }),
    });

    if (!taskRes.ok) throw new Error("Task submission failed");
    const { id } = await taskRes.json();

    // Poll for task completion
    content = await waitForTask(id);
  } catch {
    // Fallback: include main context with a note about the instructions
    content = `<custom_context name="${name}">\n  <instructions>${instructions}</instructions>\n  <source>\n${mainDoc.content}\n  </source>\n</custom_context>`;
  }

  const doc: ContextDoc = {
    name,
    type: "custom",
    content,
    generatedAt: new Date().toISOString(),
    stale: false,
    sources: ["main-context", "custom-instructions"],
    tokenEstimate: estimateTokens(content),
  };

  await saveContext(project.path, doc);
  return doc;
}

async function waitForTask(taskId: string, timeoutMs = 120_000): Promise<string> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const res = await fetch(`${AGENT_SERVICE}/task/${taskId}`);
    if (!res.ok) throw new Error("Task fetch failed");
    const task = await res.json();

    if (task.status === "completed") {
      return task.result || "";
    }
    if (task.status === "error" || task.status === "cancelled") {
      throw new Error(task.error || "Task failed");
    }

    // Wait before polling again
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error("Task timed out");
}
