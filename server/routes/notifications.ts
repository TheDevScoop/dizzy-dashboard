import { Hono } from "hono";
import { readFile, readdir, stat, writeFile, mkdir } from "fs/promises";
import { existsSync } from "fs";
import path from "path";

const app = new Hono();

const NOTIFICATIONS_DIR = "/opt/apps/dizzy-dashboard/.notifications";
const NOTIFICATIONS_FILE = path.join(NOTIFICATIONS_DIR, "feed.json");

interface Notification {
  id: string;
  type: "task" | "deploy" | "error" | "git" | "system" | "agent";
  title: string;
  message: string;
  source?: string;
  timestamp: string;
  read: boolean;
}

async function ensureDir() {
  if (!existsSync(NOTIFICATIONS_DIR)) {
    await mkdir(NOTIFICATIONS_DIR, { recursive: true });
  }
}

async function loadNotifications(): Promise<Notification[]> {
  try {
    const raw = await readFile(NOTIFICATIONS_FILE, "utf-8");
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

async function saveNotifications(notifs: Notification[]) {
  await ensureDir();
  // Keep last 500
  const trimmed = notifs.slice(-500);
  await writeFile(NOTIFICATIONS_FILE, JSON.stringify(trimmed, null, 2), "utf-8");
}

function makeId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

// Gather live activity from multiple sources
async function gatherActivity(): Promise<Notification[]> {
  const activity: Notification[] = [];
  const now = new Date();

  // 1. Recent agent tasks from agent-service
  try {
    const res = await fetch("http://localhost:3100/tasks?limit=20");
    if (res.ok) {
      const tasks = await res.json();
      for (const t of tasks) {
        const status = t.status === "completed" ? "completed" :
                       t.status === "error" ? "failed" :
                       t.status === "running" ? "running" : t.status;
        activity.push({
          id: `task-${t.id}`,
          type: status === "failed" ? "error" : "task",
          title: `Agent task ${status}`,
          message: (t.prompt || "").slice(0, 120) + ((t.prompt || "").length > 120 ? "..." : ""),
          source: t.type || "agent",
          timestamp: t.createdAt || now.toISOString(),
          read: false,
        });
      }
    }
  } catch { /* agent service not available */ }

  // 2. Recent PM2 events
  try {
    const { execShell } = await import("../lib/exec.ts");
    const raw = await execShell("pm2 jlist 2>/dev/null");
    const processes = JSON.parse(raw || "[]");
    for (const p of processes) {
      if (p.pm2_env?.restart_time > 0) {
        activity.push({
          id: `pm2-restart-${p.name}`,
          type: "system",
          title: `${p.name} restarted`,
          message: `Process ${p.name} has ${p.pm2_env.restart_time} restart(s). Status: ${p.pm2_env.status}`,
          source: "pm2",
          timestamp: new Date(p.pm2_env.pm_uptime || Date.now()).toISOString(),
          read: false,
        });
      }
    }
  } catch { /* pm2 not available */ }

  return activity;
}

// GET / — list notifications (stored + live activity)
app.get("/", async (c) => {
  const limit = Number(c.req.query("limit") ?? 50);
  const stored = await loadNotifications();
  const live = await gatherActivity();

  // Merge: stored first, then live (dedup by id)
  const seen = new Set(stored.map((n) => n.id));
  const merged = [...stored];
  for (const n of live) {
    if (!seen.has(n.id)) {
      merged.push(n);
      seen.add(n.id);
    }
  }

  // Sort newest first
  merged.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  return c.json({
    notifications: merged.slice(0, limit),
    unread: merged.filter((n) => !n.read).length,
    total: merged.length,
  });
});

// POST / — create a notification
app.post("/", async (c) => {
  const body = await c.req.json<{
    type: Notification["type"];
    title: string;
    message: string;
    source?: string;
  }>();

  const notif: Notification = {
    id: makeId(),
    type: body.type,
    title: body.title,
    message: body.message,
    source: body.source,
    timestamp: new Date().toISOString(),
    read: false,
  };

  const notifs = await loadNotifications();
  notifs.push(notif);
  await saveNotifications(notifs);

  return c.json(notif, 201);
});

// POST /read-all — mark all as read
app.post("/read-all", async (c) => {
  const notifs = await loadNotifications();
  for (const n of notifs) n.read = true;
  await saveNotifications(notifs);
  return c.json({ ok: true });
});

// POST /:id/read — mark one as read
app.post("/:id/read", async (c) => {
  const id = c.req.param("id");
  const notifs = await loadNotifications();
  const n = notifs.find((x) => x.id === id);
  if (n) {
    n.read = true;
    await saveNotifications(notifs);
  }
  return c.json({ ok: true });
});

// DELETE /clear — clear all notifications
app.delete("/clear", async (c) => {
  await saveNotifications([]);
  return c.json({ ok: true });
});

export default app;
