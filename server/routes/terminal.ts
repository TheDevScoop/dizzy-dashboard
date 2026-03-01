import { Hono } from "hono";
import { getProjects } from "../lib/registry.ts";
import path from "path";

const app = new Hono();

// Allowed base paths for security
const STATIC_BASES = ["/opt", "/var/log", "/tmp"];

function getAllowedBases(): string[] {
  return getProjects().map((p) => p.path).concat(STATIC_BASES);
}

function isAllowedCwd(cwd: string): boolean {
  const resolved = path.resolve(cwd);
  const bases = getAllowedBases();
  return bases.some((base) => resolved === base || resolved.startsWith(base + "/"));
}

// Blocked commands for safety
const BLOCKED_PATTERNS = [
  /rm\s+-rf\s+\//,
  /dd\s+if=/,
  /mkfs/,
  />\s*\/dev\/(sd|hd|nvme)/,
  /shutdown/,
  /reboot/,
  /halt/,
  /:\(\)\s*\{.*\}/,  // fork bomb
];

function isBlocked(cmd: string): boolean {
  return BLOCKED_PATTERNS.some((p) => p.test(cmd));
}

// POST /api/terminal/exec — run a command and return output
app.post("/exec", async (c) => {
  let body: { cmd: string; cwd?: string };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON" }, 400);
  }

  const { cmd, cwd = "/root" } = body;

  if (!cmd || typeof cmd !== "string" || cmd.length > 2000) {
    return c.json({ error: "Invalid command" }, 400);
  }

  if (!isAllowedCwd(cwd)) {
    return c.json({ error: "Working directory not allowed" }, 403);
  }

  if (isBlocked(cmd)) {
    return c.json({ error: "Command blocked for safety" }, 403);
  }

  try {
    const { spawn } = Bun;
    const proc = spawn(["bash", "-c", cmd], {
      cwd,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, TERM: "xterm-256color" },
    });

    const [stdout, stderr] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
    ]);

    const exitCode = await proc.exited;

    return c.json({
      stdout,
      stderr,
      exitCode,
      cwd,
      cmd,
    });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// GET /api/terminal/projects — list project paths for cwd picker
app.get("/projects", (c) => {
  return c.json(
    getProjects().map((p) => ({ name: p.name, path: p.path, description: p.description }))
  );
});

export default app;
