import Electrobun, {
  BrowserWindow,
  BrowserView,
  ApplicationMenu,
  GlobalShortcut,
  Tray,
  Updater,
  Utils,
  BuildConfig,
  type RPCSchema,
} from "electrobun/bun";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "fs";
import { join } from "path";
import type { DizzyRPC, SettingsRPC } from "../shared/rpc-types.ts";

// ---------------------------------------------------------------------------
// Config persistence
// ---------------------------------------------------------------------------

const DATA_DIR = Utils.paths.userData;
if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
const CONFIG_PATH = join(DATA_DIR, "config.json");

interface AppConfig {
  serverUrl: string;
  claudeToken: string;
  claudeTokenValid: boolean;
  claudeAccount: string;
  globalShortcut: string;
  window: { x: number; y: number; width: number; height: number };
}

const DEFAULT_CONFIG: AppConfig = {
  serverUrl: "http://104.236.109.83:3200",
  claudeToken: "",
  claudeTokenValid: false,
  claudeAccount: "",
  globalShortcut: "CommandOrControl+Shift+D",
  window: { x: 100, y: 100, width: 1400, height: 900 },
};

function loadConfig(): AppConfig {
  try {
    if (existsSync(CONFIG_PATH)) {
      return { ...DEFAULT_CONFIG, ...JSON.parse(readFileSync(CONFIG_PATH, "utf-8")) };
    }
  } catch {}
  return { ...DEFAULT_CONFIG };
}

function saveConfig(cfg: AppConfig) {
  writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2));
}

const config = loadConfig();

// ---------------------------------------------------------------------------
// Claude Code token validation (from `claude setup-token`)
// ---------------------------------------------------------------------------

async function validateClaudeToken(token: string): Promise<{ ok: boolean; error?: string; account?: string }> {
  // setup-token produces OAuth access tokens (sk-ant-oat01-...)
  // or refresh tokens (sk-ant-ort01-...)
  if (!token) {
    return { ok: false, error: "No token provided" };
  }
  if (!token.startsWith("sk-ant-")) {
    return { ok: false, error: 'Invalid token format. Run "claude setup-token" and paste the output.' };
  }

  try {
    // Validate the token against Anthropic's API
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${token}`,
        "anthropic-version": "2023-06-01",
        "anthropic-beta": "oauth-2025-04-20",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 1,
        messages: [{ role: "user", content: "." }],
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (res.ok || res.status === 200) {
      return { ok: true, account: "Claude Code" };
    }
    if (res.status === 429) {
      // Rate limited means the token IS valid
      return { ok: true, account: "Claude Code (rate limited)" };
    }
    if (res.status === 401 || res.status === 403) {
      return { ok: false, error: "Token expired or invalid. Run claude setup-token again." };
    }
    // 400 with a valid token structure likely means the token works
    if (res.status === 400) {
      return { ok: true, account: "Claude Code" };
    }
    return { ok: false, error: `Unexpected response: ${res.status}` };
  } catch (e: any) {
    return { ok: false, error: e.message ?? "Validation failed" };
  }
}

// ---------------------------------------------------------------------------
// Main window RPC
// ---------------------------------------------------------------------------

const mainRpc = BrowserView.defineRPC<DizzyRPC>({
  maxRequestTime: 30_000,
  handlers: {
    requests: {
      getServerUrl: () => config.serverUrl,

      setServerUrl: ({ url }) => {
        config.serverUrl = url.replace(/\/+$/, "");
        saveConfig(config);
        return { ok: true };
      },

      testConnection: async ({ url }) => {
        try {
          const cleanUrl = url.replace(/\/+$/, "");
          const res = await fetch(`${cleanUrl}/api/system/stats`, {
            signal: AbortSignal.timeout(5000),
          });
          if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
          const system = await res.json();
          return { ok: true, system };
        } catch (e: any) {
          return { ok: false, error: e.message ?? "Connection failed" };
        }
      },

      // Claude Code token auth (via `claude setup-token`)
      getApiKey: () => ({
        key: config.claudeToken ? `${config.claudeToken.slice(0, 14)}...${config.claudeToken.slice(-4)}` : "",
        valid: config.claudeTokenValid,
        account: config.claudeAccount,
      }),

      setApiKey: async ({ key }) => {
        const result = await validateClaudeToken(key);
        if (result.ok) {
          config.claudeToken = key;
          config.claudeTokenValid = true;
          config.claudeAccount = result.account ?? "";
          saveConfig(config);
          updateTrayMenu();
          return { ok: true, account: result.account };
        }
        return { ok: false, error: result.error };
      },

      clearApiKey: () => {
        config.claudeToken = "";
        config.claudeTokenValid = false;
        config.claudeAccount = "";
        saveConfig(config);
        updateTrayMenu();
        return { ok: true };
      },

      // Native actions
      showNotification: ({ title, body }) => {
        Utils.showNotification({ title, body });
        return { ok: true };
      },

      getWindowState: () => mainWindow.getFrame(),

      navigate: ({ path }) => {
        mainWindow.webview.rpc?.send.menuAction({ action: `nav:${path}` });
        return { ok: true };
      },

      proxyFetch: async ({ path, method, body }) => {
        try {
          const url = `${config.serverUrl}${path}`;
          const headers: Record<string, string> = { "Content-Type": "application/json" };
          if (config.claudeToken) headers["Authorization"] = `Bearer ${config.claudeToken}`;
          const res = await fetch(url, {
            method: method ?? "GET",
            headers,
            body: body ?? undefined,
            signal: AbortSignal.timeout(30_000),
          });
          const data = await res.json().catch(() => null);
          return { status: res.status, data };
        } catch (e: any) {
          return { status: 0, data: null, error: e.message };
        }
      },

      getSseUrl: ({ path }) => `${config.serverUrl}${path}`,

      // Native utils
      openExternal: ({ url }) => {
        Utils.openExternal(url);
        return { ok: true };
      },

      openFileDialog: async ({ allowedFileTypes, canChooseDirectory }) => {
        const paths = await Utils.openFileDialog({
          allowedFileTypes: allowedFileTypes ?? "",
          canChooseFiles: !canChooseDirectory,
          canChooseDirectory: canChooseDirectory ?? false,
          allowsMultipleSelection: false,
        });
        return { paths: paths ?? [] };
      },

      clipboardWrite: ({ text }) => {
        Utils.clipboardWriteText(text);
        return { ok: true };
      },

      clipboardRead: () => Utils.clipboardReadText(),

      // Window control
      toggleFullscreen: () => {
        const isFull = mainWindow.isFullScreen();
        mainWindow.setFullScreen(!isFull);
        return !isFull;
      },

      toggleAlwaysOnTop: () => {
        const isTop = mainWindow.isAlwaysOnTop();
        mainWindow.setAlwaysOnTop(!isTop);
        return !isTop;
      },

      // Updater
      checkForUpdate: async () => {
        try {
          const info = await Updater.checkForUpdate();
          if (info.updateAvailable) {
            return { available: true, version: info.version };
          }
          return { available: false };
        } catch (e: any) {
          return { available: false, error: e.message };
        }
      },

      // Settings window
      openSettings: () => {
        openSettingsWindow();
        return { ok: true };
      },

      // App info
      getAppInfo: () => ({
        version: "1.0.0",
        platform: process.platform,
        serverUrl: config.serverUrl,
        hasApiKey: config.claudeTokenValid,
        connected: healthy,
      }),
    },
    messages: {
      log: ({ msg }) => console.log("[view]", msg),
    },
  },
});

// ---------------------------------------------------------------------------
// Main window
// ---------------------------------------------------------------------------

const mainWindow = new BrowserWindow({
  title: "Dizzy — Control Plane",
  url: "views://mainview/index.html",
  rpc: mainRpc,
  frame: config.window,
  titleBarStyle: "hiddenInset",
});

// Persist window state
let saveTimer: ReturnType<typeof setTimeout> | null = null;
const persistFrame = () => {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    config.window = mainWindow.getFrame();
    saveConfig(config);
  }, 500);
};
mainWindow.on("resize", persistFrame);
mainWindow.on("move", persistFrame);

// ---------------------------------------------------------------------------
// Settings window
// ---------------------------------------------------------------------------

let settingsWindow: BrowserWindow | null = null;

function openSettingsWindow() {
  if (settingsWindow) {
    settingsWindow.focus();
    return;
  }

  const settingsRpc = BrowserView.defineRPC<SettingsRPC>({
    maxRequestTime: 30_000,
    handlers: {
      requests: {
        getConfig: () => ({
          serverUrl: config.serverUrl,
          apiKey: config.claudeToken ? `${config.claudeToken.slice(0, 14)}...${config.claudeToken.slice(-4)}` : "",
          apiKeyValid: config.claudeTokenValid,
          apiKeyAccount: config.claudeAccount,
          globalShortcut: config.globalShortcut,
          launchAtLogin: false,
        }),

        setServerUrl: ({ url }) => {
          config.serverUrl = url.replace(/\/+$/, "");
          saveConfig(config);
          return { ok: true };
        },

        setApiKey: async ({ key }) => {
          const result = await validateClaudeToken(key);
          if (result.ok) {
            config.claudeToken = key;
            config.claudeTokenValid = true;
            config.claudeAccount = result.account ?? "";
            saveConfig(config);
            updateTrayMenu();
            return { ok: true, account: result.account };
          }
          return { ok: false, error: result.error };
        },

        clearApiKey: () => {
          config.claudeToken = "";
          config.claudeTokenValid = false;
          config.claudeAccount = "";
          saveConfig(config);
          updateTrayMenu();
          return { ok: true };
        },

        setGlobalShortcut: ({ shortcut }) => {
          GlobalShortcut.unregister(config.globalShortcut);
          config.globalShortcut = shortcut;
          registerGlobalShortcut();
          saveConfig(config);
          return { ok: true };
        },

        testConnection: async ({ url }) => {
          try {
            const cleanUrl = url.replace(/\/+$/, "");
            const res = await fetch(`${cleanUrl}/api/system/stats`, {
              signal: AbortSignal.timeout(5000),
            });
            if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
            return { ok: true };
          } catch (e: any) {
            return { ok: false, error: e.message };
          }
        },

        openExternal: ({ url }) => {
          Utils.openExternal(url);
          return { ok: true };
        },
      },
      messages: {},
    },
  });

  const mainFrame = mainWindow.getFrame();
  settingsWindow = new BrowserWindow({
    title: "Dizzy — Settings",
    url: "views://settings/index.html",
    rpc: settingsRpc,
    frame: {
      width: 520,
      height: 620,
      x: mainFrame.x + 100,
      y: mainFrame.y + 80,
    },
  });

  settingsWindow.on("close", () => {
    settingsWindow = null;
  });
}

// ---------------------------------------------------------------------------
// Application menu
// ---------------------------------------------------------------------------

ApplicationMenu.setApplicationMenu([
  {
    submenu: [
      { label: "About Dizzy", action: "about" },
      { type: "separator" },
      { label: "Settings...", action: "settings", accelerator: "," },
      { type: "separator" },
      { label: "Quit Dizzy", role: "quit", accelerator: "q" },
    ],
  },
  {
    label: "Edit",
    submenu: [
      { role: "undo" },
      { role: "redo" },
      { type: "separator" },
      { role: "cut" },
      { role: "copy" },
      { role: "paste" },
      { role: "selectAll" },
    ],
  },
  {
    label: "View",
    submenu: [
      { label: "Reload", action: "reload", accelerator: "r" },
      { type: "separator" },
      { label: "Toggle Full Screen", action: "fullscreen", accelerator: "f" },
      { type: "separator" },
      { label: "Command Palette", action: "command-palette", accelerator: "k" },
      { type: "separator" },
      { label: "Dashboard", action: "nav:/", accelerator: "1" },
      { label: "Projects", action: "nav:/projects", accelerator: "2" },
      { label: "Tasks", action: "nav:/tasks", accelerator: "3" },
      { label: "Runs", action: "nav:/runs", accelerator: "4" },
      { label: "Chat", action: "nav:/chat", accelerator: "5" },
      { label: "Analytics", action: "nav:/analytics", accelerator: "6" },
    ],
  },
  {
    label: "Navigate",
    submenu: [
      { label: "Templates", action: "nav:/templates" },
      { label: "Pipelines", action: "nav:/pipelines" },
      { label: "Teams", action: "nav:/teams" },
      { label: "Automations", action: "nav:/automations" },
      { label: "Sessions", action: "nav:/sessions" },
      { label: "Activity", action: "nav:/activity" },
      { type: "separator" },
      { label: "Logs", action: "nav:/logs" },
      { label: "Database", action: "nav:/database" },
      { label: "Docker", action: "nav:/docker" },
      { label: "Deploys", action: "nav:/deploys" },
      { label: "Nginx", action: "nav:/nginx" },
      { type: "separator" },
      { label: "Tools", action: "nav:/tools" },
      { label: "Settings", action: "nav:/settings" },
    ],
  },
  {
    label: "Window",
    submenu: [
      { role: "minimize" },
      { role: "zoom" },
      { type: "separator" },
      { label: "Always on Top", action: "toggle-always-on-top" },
      { label: "Enter Full Screen", action: "fullscreen" },
    ],
  },
]);

Electrobun.events.on("application-menu-clicked", (e) => {
  const action = e.data.action;
  if (!action) return;

  if (action.startsWith("nav:")) {
    mainWindow.webview.rpc?.send.menuAction({ action });
  } else if (action === "reload") {
    mainWindow.webview.rpc?.send.menuAction({ action: "reload" });
  } else if (action === "command-palette") {
    mainWindow.webview.rpc?.send.menuAction({ action: "command-palette" });
  } else if (action === "settings") {
    openSettingsWindow();
  } else if (action === "about") {
    mainWindow.webview.rpc?.send.menuAction({ action: "about" });
  } else if (action === "toggle-always-on-top") {
    const current = mainWindow.isAlwaysOnTop();
    mainWindow.setAlwaysOnTop(!current);
  } else if (action === "fullscreen") {
    const isFull = mainWindow.isFullScreen();
    mainWindow.setFullScreen(!isFull);
  }
});

// ---------------------------------------------------------------------------
// System tray
// ---------------------------------------------------------------------------

const tray = new Tray({
  title: "Dizzy",
  image: "views://mainview/logo.svg",
  template: true,
  width: 18,
  height: 18,
});

function updateTrayMenu() {
  const authLabel = config.claudeTokenValid
    ? `Signed in (${config.claudeAccount || "Claude Code"})`
    : "Not signed in";

  tray.setMenu([
    { type: "normal", label: "Open Dizzy", action: "show" },
    { type: "divider" },
    { type: "normal", label: authLabel, action: "auth-status" },
    { type: "divider" },
    { type: "normal", label: "Dashboard", action: "nav:/" },
    { type: "normal", label: "Runs", action: "nav:/runs" },
    { type: "normal", label: "Chat", action: "nav:/chat" },
    { type: "normal", label: "Analytics", action: "nav:/analytics" },
    { type: "divider" },
    { type: "normal", label: "Settings...", action: "open-settings" },
    { type: "normal", label: "Quit", action: "quit" },
  ]);
}

updateTrayMenu();

tray.on("tray-clicked", (e) => {
  const action = e.data.action;
  if (action === "show") {
    mainWindow.focus();
  } else if (action === "quit") {
    tray.remove();
    Utils.quit();
  } else if (action === "open-settings") {
    mainWindow.focus();
    openSettingsWindow();
  } else if (action === "auth-status") {
    mainWindow.focus();
    openSettingsWindow();
  } else if (action?.startsWith("nav:")) {
    mainWindow.focus();
    mainWindow.webview.rpc?.send.trayAction({ action });
  }
});

// ---------------------------------------------------------------------------
// Global shortcut — summon the app from anywhere
// ---------------------------------------------------------------------------

function registerGlobalShortcut() {
  try {
    GlobalShortcut.register(config.globalShortcut, () => {
      mainWindow.focus();
    });
  } catch (e) {
    console.warn("Failed to register global shortcut:", e);
  }
}

registerGlobalShortcut();

// ---------------------------------------------------------------------------
// URL scheme handler — dizzy:// deep links
// ---------------------------------------------------------------------------

Electrobun.events.on("open-url", (e) => {
  const url = e.data.url;
  if (url?.startsWith("dizzy://")) {
    const path = url.replace("dizzy://", "/");
    mainWindow.focus();
    mainWindow.webview.rpc?.send.deepLink({ url: path });
  }
});

// ---------------------------------------------------------------------------
// Graceful shutdown
// ---------------------------------------------------------------------------

Electrobun.events.on("before-quit", async () => {
  config.window = mainWindow.getFrame();
  saveConfig(config);
  GlobalShortcut.unregister(config.globalShortcut);
});

// ---------------------------------------------------------------------------
// Health check — poll server + report latency
// ---------------------------------------------------------------------------

let healthy = false;

async function checkHealth() {
  const start = Date.now();
  try {
    const res = await fetch(`${config.serverUrl}/api/system/stats`, {
      signal: AbortSignal.timeout(5000),
    });
    const latencyMs = Date.now() - start;
    if (res.ok) {
      if (!healthy) {
        healthy = true;
        tray.setTitle("Dizzy");
      }
      mainWindow.webview.rpc?.send.healthUpdate({ healthy: true, latencyMs });
    } else {
      healthy = false;
      tray.setTitle("Dizzy (!)");
      mainWindow.webview.rpc?.send.healthUpdate({ healthy: false, latencyMs });
    }
  } catch {
    healthy = false;
    tray.setTitle("Dizzy (!)");
    mainWindow.webview.rpc?.send.healthUpdate({ healthy: false, latencyMs: -1 });
  }
}

checkHealth();
setInterval(checkHealth, 30_000);

// ---------------------------------------------------------------------------
// Auto-update check (silent, on startup)
// ---------------------------------------------------------------------------

async function checkUpdates() {
  try {
    const info = await Updater.checkForUpdate();
    if (info.updateAvailable) {
      Utils.showNotification({
        title: "Dizzy Update Available",
        body: `Version ${info.version} is available. Open Settings to update.`,
      });
    }
  } catch {}
}

setTimeout(checkUpdates, 5_000);

// ---------------------------------------------------------------------------
// Startup
// ---------------------------------------------------------------------------

console.log("Dizzy Desktop v1.0.0");
console.log(`Server: ${config.serverUrl}`);
console.log(`Claude token: ${config.claudeTokenValid ? "configured" : "not set"}`);
console.log(`Global shortcut: ${config.globalShortcut}`);
console.log(`Config: ${CONFIG_PATH}`);
