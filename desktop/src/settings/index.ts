import Electrobun, { Electroview } from "electrobun/view";
import type { SettingsRPC } from "../shared/rpc-types.ts";

const rpc = Electroview.defineRPC<SettingsRPC>({
  maxRequestTime: 30_000,
  handlers: {
    requests: {},
    messages: {},
  },
});

const electroview = new Electrobun.Electroview({ rpc });

// ---------------------------------------------------------------------------
// DOM
// ---------------------------------------------------------------------------

const $ = (id: string) => document.getElementById(id)!;
const serverUrlInput = $("server-url") as HTMLInputElement;
const btnTest = $("btn-test") as HTMLButtonElement;
const btnSaveUrl = $("btn-save-url") as HTMLButtonElement;
const urlStatus = $("url-status");

const authDisplay = $("auth-display");
const authForm = $("auth-form");
const authAccount = $("auth-account");
const authKeyPreview = $("auth-key-preview");
const btnSignout = $("btn-signout") as HTMLButtonElement;

const apiKeyInput = $("api-key") as HTMLInputElement;
const btnValidate = $("btn-validate") as HTMLButtonElement;
const keyStatus = $("key-status");

const shortcutInput = $("shortcut") as HTMLInputElement;
const btnSaveShortcut = $("btn-save-shortcut") as HTMLButtonElement;
const shortcutStatus = $("shortcut-status");

const linkDocs = $("link-docs") as HTMLAnchorElement;
const btnCopyCmd = $("btn-copy-cmd") as HTMLButtonElement;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function showMsg(el: HTMLElement, msg: string, type: "success" | "error" | "info") {
  el.textContent = msg;
  el.className = `field-msg ${type}`;
}

function clearMsg(el: HTMLElement) {
  el.textContent = "";
  el.className = "field-msg";
}

function showAuth(account: string, keyPreview: string) {
  authDisplay.style.display = "block";
  authForm.style.display = "none";
  authAccount.textContent = account || "Anthropic API";
  authKeyPreview.textContent = keyPreview;
}

function showAuthForm() {
  authDisplay.style.display = "none";
  authForm.style.display = "block";
}

// ---------------------------------------------------------------------------
// Event handlers
// ---------------------------------------------------------------------------

// Server URL
btnTest.addEventListener("click", async () => {
  const url = serverUrlInput.value.trim();
  if (!url) { showMsg(urlStatus, "Enter a URL", "error"); return; }
  showMsg(urlStatus, "Testing...", "info");
  const result = await electroview.rpc!.request.testConnection({ url });
  if (result.ok) {
    showMsg(urlStatus, "Connection successful", "success");
  } else {
    showMsg(urlStatus, result.error ?? "Connection failed", "error");
  }
});

btnSaveUrl.addEventListener("click", async () => {
  const url = serverUrlInput.value.trim();
  if (!url) { showMsg(urlStatus, "Enter a URL", "error"); return; }
  await electroview.rpc!.request.setServerUrl({ url });
  showMsg(urlStatus, "Saved", "success");
});

// API Key
btnValidate.addEventListener("click", async () => {
  const key = apiKeyInput.value.trim();
  if (!key) { showMsg(keyStatus, "Enter an API key", "error"); return; }
  showMsg(keyStatus, "Validating...", "info");
  const result = await electroview.rpc!.request.setApiKey({ key });
  if (result.ok) {
    showMsg(keyStatus, "Key validated and saved", "success");
    apiKeyInput.value = "";
    // Reload config to show auth card
    loadConfig();
  } else {
    showMsg(keyStatus, result.error ?? "Validation failed", "error");
  }
});

btnSignout.addEventListener("click", async () => {
  await electroview.rpc!.request.clearApiKey({});
  showAuthForm();
  clearMsg(keyStatus);
});

linkDocs.addEventListener("click", (e) => {
  e.preventDefault();
  electroview.rpc!.request.openExternal({ url: "https://docs.anthropic.com/en/docs/claude-code/cli-usage" });
});

btnCopyCmd.addEventListener("click", async () => {
  // Copy the command to clipboard via native Utils
  // Settings window doesn't have clipboardWrite in its RPC, so use the browser API
  try {
    await navigator.clipboard.writeText("claude setup-token");
    btnCopyCmd.textContent = "Copied!";
    setTimeout(() => { btnCopyCmd.innerHTML = 'Copy <code>claude setup-token</code> to clipboard'; }, 2000);
  } catch {
    // fallback
    const ta = document.createElement("textarea");
    ta.value = "claude setup-token";
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
    btnCopyCmd.textContent = "Copied!";
    setTimeout(() => { btnCopyCmd.innerHTML = 'Copy <code>claude setup-token</code> to clipboard'; }, 2000);
  }
});

// Global shortcut
let recordingShortcut = false;
shortcutInput.addEventListener("click", () => {
  recordingShortcut = true;
  shortcutInput.value = "Press shortcut...";
  shortcutInput.style.borderColor = "var(--blue)";
});

document.addEventListener("keydown", (e) => {
  if (!recordingShortcut) return;
  e.preventDefault();

  const parts: string[] = [];
  if (e.metaKey || e.ctrlKey) parts.push("CommandOrControl");
  if (e.shiftKey) parts.push("Shift");
  if (e.altKey) parts.push("Alt");

  const key = e.key;
  if (key && key.length === 1 && !["Control", "Shift", "Alt", "Meta"].includes(key)) {
    parts.push(key.toUpperCase());
  } else if (key && !["Control", "Shift", "Alt", "Meta"].includes(key)) {
    parts.push(key);
  }

  if (parts.length >= 2) {
    shortcutInput.value = parts.join("+");
    recordingShortcut = false;
    shortcutInput.style.borderColor = "";
  }
});

btnSaveShortcut.addEventListener("click", async () => {
  const shortcut = shortcutInput.value;
  if (!shortcut || shortcut === "Press shortcut...") {
    showMsg(shortcutStatus, "Record a shortcut first", "error");
    return;
  }
  await electroview.rpc!.request.setGlobalShortcut({ shortcut });
  showMsg(shortcutStatus, "Shortcut saved", "success");
});

// ---------------------------------------------------------------------------
// Load config
// ---------------------------------------------------------------------------

async function loadConfig() {
  const cfg = await electroview.rpc!.request.getConfig({});
  serverUrlInput.value = cfg.serverUrl;
  shortcutInput.value = cfg.globalShortcut;

  if (cfg.apiKeyValid) {
    showAuth(cfg.apiKeyAccount, cfg.apiKey);
  } else {
    showAuthForm();
  }
}

loadConfig();
