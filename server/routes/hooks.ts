import { Hono } from "hono";
import { readFile, writeFile, readdir, mkdir, unlink } from "fs/promises";
import { existsSync } from "fs";
import path from "path";
import { PLUGINS_DIR, HOOKS_STATE_PATH, CUSTOM_HOOKS_DIR } from "../lib/config-paths.ts";

interface Hook {
  plugin: string;
  name: string;
  event: string;
  description: string;
  enabled: boolean;
}

interface HooksState {
  [name: string]: boolean;
}

async function loadHooksState(): Promise<HooksState> {
  try {
    const content = await readFile(HOOKS_STATE_PATH, "utf-8");
    return JSON.parse(content);
  } catch {
    return {};
  }
}

async function saveHooksState(state: HooksState): Promise<void> {
  await writeFile(HOOKS_STATE_PATH, JSON.stringify(state, null, 2) + "\n", "utf-8");
}

async function scanHooks(): Promise<Hook[]> {
  const hooks: Hook[] = [];
  let plugins: string[];

  try {
    plugins = await readdir(PLUGINS_DIR);
  } catch {
    return hooks;
  }

  const state = await loadHooksState();

  for (const plugin of plugins) {
    const hooksFile = path.join(PLUGINS_DIR, plugin, "hooks", "hooks.json");
    if (!existsSync(hooksFile)) continue;

    try {
      const content = await readFile(hooksFile, "utf-8");
      const parsed = JSON.parse(content);

      // Format 1: flat hooks array (milady style)
      if (Array.isArray(parsed.hooks)) {
        for (const h of parsed.hooks) {
          const name = h.name || `${plugin}-${h.event}`;
          hooks.push({
            plugin,
            name,
            event: h.event,
            description: h.description || "",
            enabled: state[name] !== false,
          });
        }
        continue;
      }

      // Format 2: nested event-keyed object (hookify/security style)
      if (typeof parsed.hooks === "object") {
        for (const [event, _entries] of Object.entries(parsed.hooks)) {
          const name = `${plugin}-${event}`;
          hooks.push({
            plugin,
            name,
            event,
            description: parsed.description || "",
            enabled: state[name] !== false,
          });
        }
        continue;
      }
    } catch {
      // Skip malformed hooks.json
    }
  }

  return hooks;
}

const app = new Hono();

app.get("/", async (c) => {
  const hooks = await scanHooks();
  return c.json(hooks);
});

app.put("/:name/toggle", async (c) => {
  const name = c.req.param("name");
  const { enabled } = await c.req.json<{ enabled: boolean }>();
  const state = await loadHooksState();
  state[name] = enabled;
  await saveHooksState(state);
  return c.json({ ok: true, name, enabled });
});

// Create a custom hook in dizzy-custom plugin
app.post("/", async (c) => {
  const body = await c.req.json<{
    name: string;
    event: string;
    description: string;
    script: string;
  }>();
  if (!body.name || !body.event) {
    return c.json({ error: "name and event are required" }, 400);
  }

  await mkdir(CUSTOM_HOOKS_DIR, { recursive: true });

  // Write script file
  const scriptPath = path.join(CUSTOM_HOOKS_DIR, `${body.name}.sh`);
  await writeFile(scriptPath, body.script, { mode: 0o755 });

  // Update hooks.json
  const hooksJsonPath = path.join(CUSTOM_HOOKS_DIR, "hooks.json");
  let hooksConfig: { hooks: any[]; description?: string } = { hooks: [] };
  try {
    const existing = await readFile(hooksJsonPath, "utf-8");
    hooksConfig = JSON.parse(existing);
  } catch {
    // fresh config
  }

  hooksConfig.hooks.push({
    name: body.name,
    event: body.event,
    description: body.description ?? "",
    command: scriptPath,
  });

  await writeFile(hooksJsonPath, JSON.stringify(hooksConfig, null, 2) + "\n", "utf-8");
  return c.json({ ok: true, name: body.name }, 201);
});

// Delete a custom hook (only dizzy-custom)
app.delete("/:name", async (c) => {
  const name = c.req.param("name");

  // Only allow deleting from dizzy-custom
  const hooksJsonPath = path.join(CUSTOM_HOOKS_DIR, "hooks.json");
  try {
    const content = await readFile(hooksJsonPath, "utf-8");
    const config = JSON.parse(content);
    const idx = config.hooks.findIndex((h: any) => h.name === name);
    if (idx < 0) {
      return c.json({ error: "Hook not found in dizzy-custom (can only delete custom hooks)" }, 403);
    }

    config.hooks.splice(idx, 1);
    await writeFile(hooksJsonPath, JSON.stringify(config, null, 2) + "\n", "utf-8");

    // Try to remove script file
    try {
      await unlink(path.join(CUSTOM_HOOKS_DIR, `${name}.sh`));
    } catch {
      // script may not exist
    }

    // Clean up state
    const state = await loadHooksState();
    delete state[name];
    await saveHooksState(state);

    return c.json({ ok: true });
  } catch {
    return c.json({ error: "Hook not found in dizzy-custom (can only delete custom hooks)" }, 403);
  }
});

export default app;
