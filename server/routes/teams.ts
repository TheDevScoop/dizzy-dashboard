import { Hono } from "hono";
import { readdir, readFile, writeFile, mkdir, rm, stat } from "fs/promises";
import path from "path";
import { TEAMS_DIR, TASKS_BASE_DIR } from "../lib/config-paths.ts";

const app = new Hono();

// Helpers
async function exists(p: string): Promise<boolean> {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

async function readJson(p: string) {
  const raw = await readFile(p, "utf-8");
  return JSON.parse(raw);
}

async function readTeamConfig(name: string) {
  const configPath = path.join(TEAMS_DIR, name, "config.json");
  return readJson(configPath);
}

async function readTasks(taskDir: string) {
  if (!(await exists(taskDir))) return [];
  const entries = await readdir(taskDir);
  const tasks = [];
  for (const entry of entries) {
    if (entry.startsWith(".") || !entry.endsWith(".json")) continue;
    try {
      const task = await readJson(path.join(taskDir, entry));
      tasks.push(task);
    } catch {}
  }
  return tasks.sort((a: any, b: any) => Number(a.id) - Number(b.id));
}

async function readInboxes(teamDir: string) {
  const inboxDir = path.join(teamDir, "inboxes");
  if (!(await exists(inboxDir))) return [];
  const entries = await readdir(inboxDir);
  const messages: any[] = [];
  for (const entry of entries) {
    if (!entry.endsWith(".json")) continue;
    try {
      const data = await readJson(path.join(inboxDir, entry));
      const agentName = entry.replace(/\.json$/, "");
      if (Array.isArray(data)) {
        for (const msg of data) {
          messages.push({ ...msg, _inbox: agentName });
        }
      } else {
        messages.push({ ...data, _inbox: agentName });
      }
    } catch {}
  }
  return messages.sort(
    (a: any, b: any) =>
      new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime()
  );
}

// GET / — list all teams with task stats
app.get("/", async (c) => {
  if (!(await exists(TEAMS_DIR))) return c.json([]);

  const entries = await readdir(TEAMS_DIR);
  const teams = [];

  for (const name of entries) {
    const teamDir = path.join(TEAMS_DIR, name);
    const configPath = path.join(teamDir, "config.json");
    if (!(await exists(configPath))) continue;

    try {
      const config = await readJson(configPath);
      // Find associated task dir
      const taskDir = path.join(TASKS_BASE_DIR, name);
      const tasks = await readTasks(taskDir);

      const taskStats = {
        total: tasks.length,
        pending: tasks.filter((t: any) => t.status === "pending").length,
        in_progress: tasks.filter((t: any) => t.status === "in_progress").length,
        completed: tasks.filter((t: any) => t.status === "completed").length,
      };

      teams.push({
        name,
        ...config,
        taskStats,
        memberCount: config.members?.length ?? 0,
      });
    } catch {}
  }

  return c.json(teams);
});

// GET /:name — full team detail
app.get("/:name", async (c) => {
  const name = c.req.param("name");
  const teamDir = path.join(TEAMS_DIR, name);
  const configPath = path.join(teamDir, "config.json");

  if (!(await exists(configPath))) {
    return c.json({ error: "Team not found" }, 404);
  }

  const config = await readJson(configPath);
  const taskDir = path.join(TASKS_BASE_DIR, name);
  const tasks = await readTasks(taskDir);
  const messages = await readInboxes(teamDir);

  return c.json({ name, ...config, tasks, messages });
});

// GET /:name/tasks — just task list
app.get("/:name/tasks", async (c) => {
  const name = c.req.param("name");
  const taskDir = path.join(TASKS_BASE_DIR, name);
  const tasks = await readTasks(taskDir);
  return c.json(tasks);
});

// GET /:name/inboxes — all inbox messages
app.get("/:name/inboxes", async (c) => {
  const name = c.req.param("name");
  const teamDir = path.join(TEAMS_DIR, name);
  const messages = await readInboxes(teamDir);
  return c.json(messages);
});

// POST / — create team
app.post("/", async (c) => {
  const body = await c.req.json();
  const { name, description } = body;
  if (!name) return c.json({ error: "name is required" }, 400);

  const teamDir = path.join(TEAMS_DIR, name);
  const taskDir = path.join(TASKS_BASE_DIR, name);

  await mkdir(teamDir, { recursive: true });
  await mkdir(path.join(teamDir, "inboxes"), { recursive: true });
  await mkdir(taskDir, { recursive: true });

  const config = {
    name,
    description: description || "",
    members: [],
    createdAt: new Date().toISOString(),
  };

  await writeFile(path.join(teamDir, "config.json"), JSON.stringify(config, null, 2));
  await writeFile(path.join(taskDir, ".highwatermark"), "1");
  await writeFile(path.join(taskDir, ".lock"), "");

  return c.json(config, 201);
});

// POST /:name/tasks — create task
app.post("/:name/tasks", async (c) => {
  const name = c.req.param("name");
  const body = await c.req.json();
  const taskDir = path.join(TASKS_BASE_DIR, name);

  if (!(await exists(taskDir))) {
    await mkdir(taskDir, { recursive: true });
    await writeFile(path.join(taskDir, ".highwatermark"), "1");
    await writeFile(path.join(taskDir, ".lock"), "");
  }

  const hwPath = path.join(taskDir, ".highwatermark");
  const hwRaw = await readFile(hwPath, "utf-8");
  const id = parseInt(hwRaw.trim()) || 1;

  const task = {
    id: String(id),
    subject: body.subject || "",
    description: body.description || "",
    status: "pending",
    owner: body.owner || "",
    activeForm: body.activeForm || "",
    blocks: [],
    blockedBy: [],
    metadata: body.metadata || {},
    createdAt: new Date().toISOString(),
  };

  await writeFile(path.join(taskDir, `${id}.json`), JSON.stringify(task, null, 2));
  await writeFile(hwPath, String(id + 1));

  return c.json(task, 201);
});

// PATCH /:name/tasks/:id — update task
app.patch("/:name/tasks/:id", async (c) => {
  const name = c.req.param("name");
  const id = c.req.param("id");
  const body = await c.req.json();
  const taskPath = path.join(TASKS_BASE_DIR, name, `${id}.json`);

  if (!(await exists(taskPath))) {
    return c.json({ error: "Task not found" }, 404);
  }

  const task = await readJson(taskPath);

  if (body.status !== undefined) task.status = body.status;
  if (body.owner !== undefined) task.owner = body.owner;
  if (body.subject !== undefined) task.subject = body.subject;
  if (body.description !== undefined) task.description = body.description;
  if (body.activeForm !== undefined) task.activeForm = body.activeForm;
  if (body.addBlocks) task.blocks = [...(task.blocks || []), ...body.addBlocks];
  if (body.addBlockedBy) task.blockedBy = [...(task.blockedBy || []), ...body.addBlockedBy];

  task.updatedAt = new Date().toISOString();

  await writeFile(taskPath, JSON.stringify(task, null, 2));
  return c.json(task);
});

// DELETE /:name — delete team
app.delete("/:name", async (c) => {
  const name = c.req.param("name");
  const teamDir = path.join(TEAMS_DIR, name);
  const taskDir = path.join(TASKS_BASE_DIR, name);

  if (!(await exists(teamDir))) {
    return c.json({ error: "Team not found" }, 404);
  }

  await rm(teamDir, { recursive: true, force: true });
  await rm(taskDir, { recursive: true, force: true }).catch(() => {});

  return c.json({ ok: true });
});

export default app;
