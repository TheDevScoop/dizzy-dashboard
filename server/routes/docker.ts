import { Hono } from "hono";
import { exec, execShell } from "../lib/exec.ts";

const app = new Hono();

// Validate docker ID — hex string or name (alphanumeric, dash, underscore, dot, slash)
function isValidDockerRef(id: string): boolean {
  return /^[a-zA-Z0-9][a-zA-Z0-9_.\-/: ]*$/.test(id) && id.length < 200;
}

function isNumeric(val: string): boolean {
  return /^\d+$/.test(val);
}

// GET /containers — list containers
app.get("/containers", async (c) => {
  const all = c.req.query("all") !== "false";
  try {
    const args = ["docker", "ps", "--format", "{{json .}}"];
    if (all) args.splice(2, 0, "-a");
    const raw = await exec(args);
    const containers = raw
      .split("\n")
      .filter((l) => l.trim())
      .map((l) => {
        const d = JSON.parse(l);
        return {
          id: d.ID,
          name: d.Names,
          image: d.Image,
          status: d.Status,
          state: d.State,
          ports: d.Ports,
          created: d.CreatedAt,
          size: d.Size,
        };
      });
    return c.json(containers);
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// GET /images — list images
app.get("/images", async (c) => {
  try {
    const raw = await exec(["docker", "images", "--format", "{{json .}}"]);
    const images = raw
      .split("\n")
      .filter((l) => l.trim())
      .map((l) => {
        const d = JSON.parse(l);
        return {
          id: d.ID,
          repository: d.Repository,
          tag: d.Tag,
          size: d.Size,
          created: d.CreatedAt,
        };
      });
    return c.json(images);
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// GET /stats — container resource usage
app.get("/stats", async (c) => {
  try {
    const raw = await exec(["docker", "stats", "--no-stream", "--format", "{{json .}}"]);
    const stats = raw
      .split("\n")
      .filter((l) => l.trim())
      .map((l) => JSON.parse(l));
    return c.json(stats);
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// GET /compose — list compose stacks
app.get("/compose", async (c) => {
  try {
    const raw = await exec(["docker", "compose", "ls", "--format", "json"]);
    return c.json(JSON.parse(raw || "[]"));
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// GET /containers/:id/logs — container logs
app.get("/containers/:id/logs", async (c) => {
  const id = c.req.param("id");
  const lines = c.req.query("lines") || "100";
  if (!isValidDockerRef(id)) return c.json({ error: "Invalid container ID" }, 400);
  if (!isNumeric(lines)) return c.json({ error: "Invalid lines param" }, 400);
  try {
    const output = await exec(["docker", "logs", "--tail", lines, id]);
    return c.json({ id, logs: output.split("\n") });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// POST /containers/:id/:action — start/stop/restart/pause/unpause
app.post("/containers/:id/:action", async (c) => {
  const id = c.req.param("id");
  const action = c.req.param("action");
  const allowed = ["start", "stop", "restart", "pause", "unpause"];

  if (!allowed.includes(action)) {
    return c.json({ error: `Invalid action: ${action}. Allowed: ${allowed.join(", ")}` }, 400);
  }
  if (!isValidDockerRef(id)) return c.json({ error: "Invalid container ID" }, 400);

  try {
    await exec(["docker", action, id]);
    return c.json({ ok: true, action, container: id });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// DELETE /containers/:id — remove container
app.delete("/containers/:id", async (c) => {
  const id = c.req.param("id");
  const force = c.req.query("force") === "true";
  if (!isValidDockerRef(id)) return c.json({ error: "Invalid container ID" }, 400);
  try {
    const args = ["docker", "rm"];
    if (force) args.push("-f");
    args.push(id);
    await exec(args);
    return c.json({ ok: true, removed: id });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// DELETE /images/:id — remove image
app.delete("/images/:id", async (c) => {
  const id = c.req.param("id");
  if (!isValidDockerRef(id)) return c.json({ error: "Invalid image ID" }, 400);
  try {
    await exec(["docker", "rmi", id]);
    return c.json({ ok: true, removed: id });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// POST /prune — system prune
app.post("/prune", async (c) => {
  try {
    const output = await exec(["docker", "system", "prune", "-f"]);
    return c.json({ output });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// GET /info — docker system info summary
app.get("/info", async (c) => {
  try {
    const raw = await exec(["docker", "system", "df", "--format", "{{json .}}"]);
    const items = raw.split("\n").filter((l) => l.trim()).map((l) => JSON.parse(l));
    const version = await exec(["docker", "--version"]);
    return c.json({ version: version.trim(), usage: items });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

export default app;
