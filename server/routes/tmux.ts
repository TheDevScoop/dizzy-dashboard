import { Hono } from "hono";
import { execShell } from "../lib/exec.ts";
import { PROJECTS } from "../lib/projects.ts";

const app = new Hono();

app.get("/status", async (c) => {
  try {
    const raw = await execShell(
      "tmux list-windows -t dizzy -F '#{window_index}|#{window_name}|#{pane_current_path}|#{window_active}' 2>/dev/null || echo ''"
    );
    if (!raw) return c.json({ active: false, windows: [] });

    const windows = raw
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const [index, name, path, active] = line.split("|");
        return { index: Number(index), name, path, active: active === "1" };
      });

    return c.json({ active: true, windows });
  } catch {
    return c.json({ active: false, windows: [] });
  }
});

app.post("/open/:project", async (c) => {
  const name = c.req.param("project");
  const project = PROJECTS.find((p) => p.name === name);
  if (!project) return c.json({ error: "Unknown project" }, 404);

  try {
    // Check if session exists
    const hasSession = await execShell(
      "tmux has-session -t dizzy 2>/dev/null && echo yes || echo no"
    );

    if (hasSession === "no") {
      await execShell(
        `tmux new-session -d -s dizzy -n ${name} -c ${project.path}`
      );
      await execShell(`tmux send-keys -t dizzy:${name} "claude" Enter`);
    } else {
      // Check if window already exists
      const windowExists = await execShell(
        `tmux list-windows -t dizzy 2>/dev/null | grep -q "^[0-9]*: ${name}" && echo yes || echo no`
      );
      if (windowExists === "yes") {
        return c.json({ status: "already_open" });
      }
      await execShell(
        `tmux new-window -t dizzy -n ${name} -c ${project.path}`
      );
      await execShell(`tmux send-keys -t dizzy:${name} "claude" Enter`);
    }

    return c.json({ status: "opened" });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

app.post("/close/:project", async (c) => {
  const name = c.req.param("project");
  try {
    await execShell(`tmux kill-window -t dizzy:${name} 2>/dev/null`);
    return c.json({ status: "closed" });
  } catch {
    return c.json({ error: "Window not found" }, 404);
  }
});

export default app;
