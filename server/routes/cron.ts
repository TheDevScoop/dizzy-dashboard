import { Hono } from "hono";
import { execShell } from "../lib/exec.ts";
import crypto from "crypto";

interface CronEntry {
  id: string;
  schedule: string;
  command: string;
  description: string;
  type: "system" | "agent";
  enabled: boolean;
}

function hashId(command: string): string {
  return crypto.createHash("md5").update(command).digest("hex").slice(0, 8);
}

function parseCrontab(raw: string): CronEntry[] {
  const lines = raw.split("\n").filter((l) => l.trim());
  const entries: CronEntry[] = [];
  let pendingComment = "";

  for (const line of lines) {
    // Collect comment as description for next entry
    if (line.startsWith("#DISABLED# ")) {
      const rest = line.slice(11).trim();
      const parts = rest.split(/\s+/);
      if (parts.length >= 6) {
        const schedule = parts.slice(0, 5).join(" ");
        const command = parts.slice(5).join(" ");
        const isAgent = command.includes("/task") && command.includes("curl");
        entries.push({
          id: hashId(command),
          schedule,
          command,
          description: pendingComment,
          type: isAgent ? "agent" : "system",
          enabled: false,
        });
        pendingComment = "";
      }
      continue;
    }

    if (line.startsWith("#")) {
      pendingComment = line.replace(/^#\s*/, "").trim();
      continue;
    }

    const parts = line.split(/\s+/);
    if (parts.length >= 6) {
      const schedule = parts.slice(0, 5).join(" ");
      const command = parts.slice(5).join(" ");
      const isAgent = command.includes("/task") && command.includes("curl");
      entries.push({
        id: hashId(command),
        schedule,
        command,
        description: pendingComment,
        type: isAgent ? "agent" : "system",
        enabled: true,
      });
      pendingComment = "";
    }
  }

  return entries;
}

function entriesToCrontab(entries: CronEntry[]): string {
  const lines: string[] = [];
  for (const entry of entries) {
    if (entry.description) {
      lines.push(`# ${entry.description}`);
    }
    if (entry.enabled) {
      lines.push(`${entry.schedule} ${entry.command}`);
    } else {
      lines.push(`#DISABLED# ${entry.schedule} ${entry.command}`);
    }
    lines.push(""); // blank line between entries
  }
  return lines.join("\n") + "\n";
}

async function getCrontab(): Promise<string> {
  try {
    const result = await execShell("crontab -l");
    return result;
  } catch {
    return "";
  }
}

async function setCrontab(content: string): Promise<void> {
  // Write to temp file and install
  const tmpFile = `/tmp/dizzy-crontab-${Date.now()}`;
  const { writeFile, unlink } = await import("fs/promises");
  await writeFile(tmpFile, content, "utf-8");
  try {
    const { exec: execArr } = await import("../lib/exec.ts");
    await execArr(["crontab", tmpFile]);
  } finally {
    await unlink(tmpFile).catch(() => {});
  }
}

const app = new Hono();

// List all cron entries
app.get("/", async (c) => {
  const raw = await getCrontab();
  const entries = parseCrontab(raw);
  return c.json(entries);
});

// Add new cron entry
app.post("/", async (c) => {
  const body = await c.req.json<{
    schedule: string;
    command: string;
    description: string;
    type: "system" | "agent";
    prompt?: string;
    cwd?: string;
  }>();

  let command = body.command;

  // For agent type, generate curl command using a payload file to avoid shell injection
  if (body.type === "agent" && body.prompt) {
    const payload = JSON.stringify({
      type: "coding",
      prompt: body.prompt,
      cwd: body.cwd || "/root",
    });
    // Write payload to a persistent file, reference it from cron
    const { writeFile: writePayload, mkdir: mkdirAsync } = await import("fs/promises");
    const payloadDir = "/opt/apps/dizzy-dashboard/.cron-payloads";
    await mkdirAsync(payloadDir, { recursive: true });
    const payloadId = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const payloadFile = `${payloadDir}/${payloadId}.json`;
    await writePayload(payloadFile, payload, "utf-8");
    command = `curl -s -X POST http://localhost:3100/task -H 'Content-Type: application/json' -d @${payloadFile}`;
  }

  const raw = await getCrontab();
  const entries = parseCrontab(raw);

  const newEntry: CronEntry = {
    id: hashId(command),
    schedule: body.schedule,
    command,
    description: body.description,
    type: body.type,
    enabled: true,
  };

  entries.push(newEntry);
  await setCrontab(entriesToCrontab(entries));

  return c.json(newEntry, 201);
});

// Update cron entry
app.put("/:id", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json<{
    schedule?: string;
    command?: string;
    enabled?: boolean;
  }>();

  const raw = await getCrontab();
  const entries = parseCrontab(raw);
  const entry = entries.find((e) => e.id === id);

  if (!entry) {
    return c.json({ error: "Entry not found" }, 404);
  }

  if (body.schedule !== undefined) entry.schedule = body.schedule;
  if (body.command !== undefined) {
    entry.command = body.command;
    entry.id = hashId(body.command);
  }
  if (body.enabled !== undefined) entry.enabled = body.enabled;

  await setCrontab(entriesToCrontab(entries));
  return c.json(entry);
});

// Delete cron entry
app.delete("/:id", async (c) => {
  const id = c.req.param("id");
  const raw = await getCrontab();
  const entries = parseCrontab(raw);
  const filtered = entries.filter((e) => e.id !== id);

  if (filtered.length === entries.length) {
    return c.json({ error: "Entry not found" }, 404);
  }

  await setCrontab(entriesToCrontab(filtered));
  return c.json({ ok: true });
});

export default app;
