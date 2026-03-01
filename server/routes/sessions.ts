import { Hono } from "hono";
import { readFile, readdir, stat } from "fs/promises";
import { SESSIONS_DIR } from "../lib/config-paths.ts";
import path from "path";

const app = new Hono();

async function findSessionDirs(): Promise<string[]> {
  // Sessions might be in multiple project dirs
  const baseDirs = [
    "/opt/apps/milady/.dizzy/sessions",
    "/opt/apps/milady-workspace/.dizzy/sessions",
    "/opt/apps/milady-claude-plugin/.dizzy/sessions",
    "/opt/apps/polymarket-agents/.dizzy/sessions",
    "/opt/apps/claude-agent-service/.dizzy/sessions",
    "/root/.dizzy/sessions",
  ];

  const existing: string[] = [];
  for (const dir of baseDirs) {
    try {
      await stat(dir);
      existing.push(dir);
    } catch {
      // Dir doesn't exist
    }
  }
  return existing;
}

app.get("/", async (c) => {
  const sessionDirs = await findSessionDirs();
  const allSessions: any[] = [];

  for (const dir of sessionDirs) {
    try {
      const files = await readdir(dir);
      const mdFiles = files.filter((f) => f.endsWith(".md"));

      for (const file of mdFiles) {
        const filePath = path.join(dir, file);
        const fileStat = await stat(filePath);
        // Derive project name from path
        const project = dir.includes("/root/")
          ? "control"
          : path.basename(path.resolve(dir, "../.."));

        allSessions.push({
          project,
          file,
          path: filePath,
          size: fileStat.size,
          modified: fileStat.mtime.toISOString(),
        });
      }
    } catch {
      // Skip unreadable dirs
    }
  }

  // Sort newest first
  allSessions.sort(
    (a, b) => new Date(b.modified).getTime() - new Date(a.modified).getTime()
  );

  return c.json(allSessions);
});

app.get("/:project/:file", async (c) => {
  const project = c.req.param("project");
  const file = c.req.param("file");

  // Validate filename - only allow .md files, no path traversal
  if (!file.endsWith(".md") || file.includes("/") || file.includes("..")) {
    return c.json({ error: "Invalid filename" }, 400);
  }

  const sessionDirs = await findSessionDirs();
  for (const dir of sessionDirs) {
    const dirProject = dir.includes("/root/")
      ? "control"
      : path.basename(path.resolve(dir, "../.."));
    if (dirProject === project) {
      try {
        const content = await readFile(path.join(dir, file), "utf-8");
        return c.json({ content });
      } catch {
        continue;
      }
    }
  }

  return c.json({ error: "Session not found" }, 404);
});

// --- Claude Code session management ---

const CLAUDE_PROJECTS_DIR = "/root/.claude/projects";

interface ClaudeSession {
  id: string;
  project: string;
  cwd: string;
  modified: string;
  size: number;
  firstPrompt: string;
  messageCount: number;
  isActive: boolean;
}

async function getActiveSessionIds(): Promise<Set<string>> {
  const ids = new Set<string>();
  try {
    const { execSync } = await import("child_process");
    // Find .jsonl files being written to right now (modified in last 60s)
    const recent = execSync(
      `find ${CLAUDE_PROJECTS_DIR} -name "*.jsonl" -mmin -1 2>/dev/null`,
      { encoding: "utf-8" }
    ).trim();
    for (const line of recent.split("\n")) {
      if (!line) continue;
      const match = line.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/);
      if (match) ids.add(match[1]);
    }
  } catch { /* ignore */ }
  return ids;
}

async function scanClaudeSessions(projectDir: string): Promise<ClaudeSession[]> {
  const sessions: ClaudeSession[] = [];
  try {
    const entries = await readdir(projectDir);
    const jsonlFiles = entries.filter(f => f.endsWith(".jsonl"));

    for (const file of jsonlFiles) {
      const id = file.replace(".jsonl", "");
      const filePath = path.join(projectDir, file);
      try {
        const fileStat = await stat(filePath);
        // Read first portion to get the first user prompt (limit to first 50 lines for speed)
        const content = await readFile(filePath, "utf-8");
        const lines = content.split("\n").filter(l => l.trim());
        let firstPrompt = "";
        let messageCount = 0;
        let sessionCwd = "";

        for (const line of lines.slice(0, 200)) {
          try {
            const msg = JSON.parse(line);
            if (msg.type === "user") {
              messageCount++;
              if (!sessionCwd && msg.cwd) sessionCwd = msg.cwd;
              if (!firstPrompt && msg.message?.content) {
                const contentVal = msg.message.content;
                let text = "";
                if (typeof contentVal === "string") {
                  text = contentVal;
                } else if (Array.isArray(contentVal)) {
                  const textBlock = contentVal.find((b: any) =>
                    b.type === "text" && b.text && !b.text.startsWith("[Request")
                  );
                  text = textBlock?.text ?? "";
                }
                if (text && !text.startsWith("[")) firstPrompt = text.slice(0, 200);
              }
            } else if (msg.type === "assistant") {
              messageCount++;
            }
          } catch { /* skip malformed lines */ }
        }
        // Count remaining messages approximately
        if (lines.length > 200) {
          for (const line of lines.slice(200)) {
            try {
              const msg = JSON.parse(line);
              if (msg.type === "user" || msg.type === "assistant") messageCount++;
            } catch { /* skip */ }
          }
        }

        // Use cwd from first user message, or derive from directory name
        const dirName = path.basename(projectDir);
        const cwd = sessionCwd || (dirName === "-root" ? "/root" : dirName.replace(/^-/, "/").replace(/-/g, "/"));
        const project = cwd === "/root" ? "control" : path.basename(cwd);

        sessions.push({
          id,
          project,
          cwd,
          modified: fileStat.mtime.toISOString(),
          size: fileStat.size,
          firstPrompt,
          messageCount,
          isActive: false,
        });
      } catch { /* skip unreadable files */ }
    }
  } catch { /* dir doesn't exist */ }
  return sessions;
}

app.get("/claude", async (c) => {
  const allSessions: ClaudeSession[] = [];
  const activeIds = await getActiveSessionIds();

  try {
    const projectDirs = await readdir(CLAUDE_PROJECTS_DIR);
    for (const dir of projectDirs) {
      const fullPath = path.join(CLAUDE_PROJECTS_DIR, dir);
      const dirStat = await stat(fullPath);
      if (dirStat.isDirectory()) {
        const sessions = await scanClaudeSessions(fullPath);
        allSessions.push(...sessions);
      }
    }
  } catch { /* no projects dir */ }

  // Mark active sessions
  for (const session of allSessions) {
    if (activeIds.has(session.id)) {
      session.isActive = true;
    }
  }

  // Sort: active first, then by modified desc
  allSessions.sort((a, b) => {
    if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
    return new Date(b.modified).getTime() - new Date(a.modified).getTime();
  });

  return c.json(allSessions);
});

app.get("/claude/:id", async (c) => {
  const id = c.req.param("id");
  // Validate UUID format
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) {
    return c.json({ error: "Invalid session ID" }, 400);
  }

  // Search all project dirs for this session
  try {
    const projectDirs = await readdir(CLAUDE_PROJECTS_DIR);
    for (const dir of projectDirs) {
      const filePath = path.join(CLAUDE_PROJECTS_DIR, dir, `${id}.jsonl`);
      try {
        const content = await readFile(filePath, "utf-8");
        const messages: any[] = [];
        for (const line of content.split("\n")) {
          if (!line.trim()) continue;
          try {
            const msg = JSON.parse(line);
            // Only return human and assistant messages
            if (msg.type === "user" || msg.type === "assistant") {
              messages.push(msg);
            }
          } catch { /* skip */ }
        }
        return c.json({ id, messages, messageCount: messages.length });
      } catch { continue; }
    }
  } catch { /* ignore */ }

  return c.json({ error: "Session not found" }, 404);
});

export default app;
