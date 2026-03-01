import { Hono } from "hono";
import { exec, execShell } from "../lib/exec.ts";
import os from "os";

const app = new Hono();

app.get("/stats", async (c) => {
  const [diskRaw, uptimeRaw, loadAvg] = await Promise.all([
    execShell("df -h / | tail -1"),
    execShell("uptime -s"),
    execShell("cat /proc/loadavg"),
  ]);

  const diskParts = diskRaw.split(/\s+/);
  const cpus = os.cpus();
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const usedMem = totalMem - freeMem;
  const loadParts = loadAvg.split(/\s+/);

  return c.json({
    hostname: os.hostname(),
    platform: `${os.type()} ${os.release()}`,
    uptime: uptimeRaw,
    uptimeSeconds: os.uptime(),
    cpu: {
      model: cpus[0]?.model ?? "unknown",
      cores: cpus.length,
      load: loadParts.slice(0, 3).map(Number),
    },
    memory: {
      total: totalMem,
      used: usedMem,
      free: freeMem,
      percent: Math.round((usedMem / totalMem) * 100),
    },
    disk: {
      total: diskParts[1],
      used: diskParts[2],
      available: diskParts[3],
      percent: diskParts[4],
    },
  });
});

app.get("/pm2", async (c) => {
  try {
    const raw = await exec(["pm2", "jlist"]);
    const processes = JSON.parse(raw);
    return c.json(
      processes.map((p: any) => ({
        name: p.name,
        pid: p.pid,
        status: p.pm2_env?.status,
        cpu: p.monit?.cpu,
        memory: p.monit?.memory,
        uptime: p.pm2_env?.pm_uptime,
        restarts: p.pm2_env?.restart_time,
      }))
    );
  } catch {
    return c.json([]);
  }
});

// PM2 process actions
app.post("/pm2/:name/restart", async (c) => {
  const name = c.req.param("name");
  try {
    await exec(["pm2", "restart", name]);
    return c.json({ ok: true });
  } catch (e: any) {
    return c.json({ ok: false, error: e.message }, 500);
  }
});

app.post("/pm2/:name/stop", async (c) => {
  const name = c.req.param("name");
  try {
    await exec(["pm2", "stop", name]);
    return c.json({ ok: true });
  } catch (e: any) {
    return c.json({ ok: false, error: e.message }, 500);
  }
});

app.post("/pm2/:name/start", async (c) => {
  const name = c.req.param("name");
  try {
    await exec(["pm2", "start", name]);
    return c.json({ ok: true });
  } catch (e: any) {
    return c.json({ ok: false, error: e.message }, 500);
  }
});

app.delete("/pm2/:name", async (c) => {
  const name = c.req.param("name");
  try {
    await exec(["pm2", "delete", name]);
    return c.json({ ok: true });
  } catch (e: any) {
    return c.json({ ok: false, error: e.message }, 500);
  }
});

export default app;
