import { Hono } from "hono";
import { execShell } from "../lib/exec.ts";
import { readdir } from "fs/promises";
import path from "path";

const app = new Hono();

interface LogSource {
  id: string;
  name: string;
  type: "pm2" | "nginx" | "system" | "app";
  path?: string;
}

const STATIC_SOURCES: LogSource[] = [
  { id: "syslog", name: "System Log", type: "system", path: "/var/log/syslog" },
  { id: "auth", name: "Auth Log", type: "system", path: "/var/log/auth.log" },
  { id: "nginx-access", name: "Nginx Access", type: "nginx", path: "/var/log/nginx/access.log" },
  { id: "nginx-error", name: "Nginx Error", type: "nginx", path: "/var/log/nginx/error.log" },
  { id: "ufw", name: "UFW Firewall", type: "system", path: "/var/log/ufw.log" },
];

// Shared: resolve all log sources (static + PM2 + app logs)
async function getAllSources(): Promise<LogSource[]> {
  const sources: LogSource[] = [...STATIC_SOURCES];

  // PM2 process logs
  try {
    const raw = await execShell("pm2 jlist 2>/dev/null");
    const processes = JSON.parse(raw || "[]");
    for (const p of processes) {
      if (p.pm2_env?.pm_out_log_path) {
        sources.push({
          id: `pm2-${p.name}-out`,
          name: `${p.name} (stdout)`,
          type: "pm2",
          path: p.pm2_env.pm_out_log_path,
        });
      }
      if (p.pm2_env?.pm_err_log_path) {
        sources.push({
          id: `pm2-${p.name}-err`,
          name: `${p.name} (stderr)`,
          type: "pm2",
          path: p.pm2_env.pm_err_log_path,
        });
      }
    }
  } catch { /* pm2 not available */ }

  // App logs
  try {
    const logDir = "/opt/logs";
    const files = await readdir(logDir);
    for (const f of files) {
      if (f.endsWith(".log")) {
        sources.push({
          id: `app-${f}`,
          name: f,
          type: "app",
          path: path.join(logDir, f),
        });
      }
    }
  } catch { /* no logs dir */ }

  return sources;
}

function findSource(sources: LogSource[], id: string): LogSource | undefined {
  return sources.find((s) => s.id === id);
}

// Stream timeout: kill tail -f after 10 minutes to prevent zombie processes
const STREAM_TIMEOUT_MS = 10 * 60 * 1000;

// GET /sources — list available log sources
app.get("/sources", async (c) => {
  return c.json(await getAllSources());
});

// GET /tail — tail a log file
app.get("/tail", async (c) => {
  const source = c.req.query("source");
  const lines = c.req.query("lines") || "100";
  const filter = c.req.query("filter") || "";

  if (!source) return c.json({ error: "Missing ?source= parameter" }, 400);
  if (!/^\d+$/.test(lines)) return c.json({ error: "Invalid lines param" }, 400);

  const allSources = await getAllSources();
  const found = findSource(allSources, source);
  if (!found?.path) return c.json({ error: `Source "${source}" not found` }, 404);

  try {
    let cmd = `tail -n ${lines} ${JSON.stringify(found.path)} 2>/dev/null`;
    if (filter) {
      cmd += ` | grep -i ${JSON.stringify(filter)}`;
    }
    const output = await execShell(cmd);
    return c.json({
      source: found,
      lines: output.split("\n"),
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// GET /stream — SSE stream of a log file (with timeout)
app.get("/stream", async (c) => {
  const source = c.req.query("source");
  if (!source) return c.json({ error: "Missing ?source= parameter" }, 400);

  const allSources = await getAllSources();
  const found = findSource(allSources, source);
  if (!found?.path) return c.json({ error: "Source not found" }, 404);

  const proc = Bun.spawn(["tail", "-f", "-n", "20", found.path], {
    stdout: "pipe",
    stderr: "pipe",
  });

  // Auto-kill after timeout to prevent zombie processes
  const timeout = setTimeout(() => {
    proc.kill();
  }, STREAM_TIMEOUT_MS);

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const reader = proc.stdout.getReader();
      const decoder = new TextDecoder();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const text = decoder.decode(value);
          const lines = text.split("\n").filter((l) => l);
          for (const line of lines) {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ line, ts: new Date().toISOString() })}\n\n`));
          }
        }
      } catch {
        // stream closed
      } finally {
        clearTimeout(timeout);
        controller.close();
        proc.kill();
      }
    },
    cancel() {
      clearTimeout(timeout);
      proc.kill();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
});

// GET /search — search across ALL log sources (including app logs)
app.get("/search", async (c) => {
  const q = c.req.query("q");
  if (!q) return c.json({ error: "Missing ?q= parameter" }, 400);
  const limit = c.req.query("limit") || "50";
  if (!/^\d+$/.test(limit)) return c.json({ error: "Invalid limit" }, 400);

  // Gather paths from all sources
  const allSources = await getAllSources();
  const logPaths = allSources
    .filter((s) => s.path)
    .map((s) => s.path!);

  const results: { file: string; line: string; lineNumber: number }[] = [];
  for (const lp of logPaths) {
    try {
      const output = await execShell(
        `grep -n -i ${JSON.stringify(q)} ${JSON.stringify(lp)} 2>/dev/null | tail -n ${limit}`
      );
      for (const match of output.split("\n").filter((l) => l)) {
        const colonIdx = match.indexOf(":");
        if (colonIdx > 0) {
          results.push({
            file: lp,
            lineNumber: Number(match.slice(0, colonIdx)),
            line: match.slice(colonIdx + 1),
          });
        }
      }
    } catch { /* file not found or no matches */ }
  }

  return c.json({ query: q, results: results.slice(0, Number(limit)) });
});

export default app;
