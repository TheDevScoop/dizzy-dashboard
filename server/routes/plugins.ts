import { Hono } from "hono";
import { readFile, writeFile, readdir } from "fs/promises";
import { existsSync } from "fs";
import path from "path";
import { PLUGINS_DIR, SETTINGS_PATH, BACKUPS_DIR } from "../lib/config-paths.ts";
import { mkdir } from "fs/promises";

interface PluginInfo {
  name: string;
  description: string;
  version: string;
  author: string;
  hasHooks: boolean;
  hasMcp: boolean;
  hasSkills: boolean;
  enabled: boolean;
}

const app = new Hono();

async function getSettings(): Promise<any> {
  try {
    return JSON.parse(await readFile(SETTINGS_PATH, "utf-8"));
  } catch {
    return {};
  }
}

async function saveSettings(settings: any): Promise<void> {
  try {
    const existing = await readFile(SETTINGS_PATH, "utf-8");
    await mkdir(BACKUPS_DIR, { recursive: true });
    const ts = new Date().toISOString().replace(/[:.]/g, "-");
    await writeFile(
      path.join(BACKUPS_DIR, `settings.local.json.${ts}.bak`),
      existing
    );
  } catch {}
  await writeFile(SETTINGS_PATH, JSON.stringify(settings, null, 2) + "\n", "utf-8");
}

// List all plugins with their status
app.get("/", async (c) => {
  const plugins: PluginInfo[] = [];
  const settings = await getSettings();
  const enabledPlugins = settings.enabledPlugins ?? {};

  try {
    const dirs = await readdir(PLUGINS_DIR, { withFileTypes: true });
    for (const d of dirs) {
      if (!d.isDirectory()) continue;

      const pluginDir = path.join(PLUGINS_DIR, d.name);
      let info: any = {};

      // Try to read plugin.json manifest
      const manifestPath = path.join(pluginDir, ".claude-plugin", "plugin.json");
      if (existsSync(manifestPath)) {
        try {
          info = JSON.parse(await readFile(manifestPath, "utf-8"));
        } catch {}
      }

      const hasHooks = existsSync(path.join(pluginDir, "hooks", "hooks.json"));
      const hasMcp = existsSync(path.join(pluginDir, ".mcp.json"));
      const hasSkills = existsSync(path.join(pluginDir, "skills"));

      // Default to enabled unless explicitly disabled
      const enabled = enabledPlugins[d.name] !== false;

      plugins.push({
        name: d.name,
        description: info.description ?? "",
        version: info.version ?? "",
        author: info.author ?? "",
        hasHooks,
        hasMcp,
        hasSkills,
        enabled,
      });
    }
  } catch {}

  plugins.sort((a, b) => a.name.localeCompare(b.name));
  return c.json(plugins);
});

// Toggle plugin enable/disable
app.put("/:name/toggle", async (c) => {
  const name = c.req.param("name");
  const { enabled } = await c.req.json<{ enabled: boolean }>();

  const settings = await getSettings();
  if (!settings.enabledPlugins) settings.enabledPlugins = {};
  settings.enabledPlugins[name] = enabled;
  await saveSettings(settings);

  return c.json({ ok: true, name, enabled });
});

export default app;
