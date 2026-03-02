import Electrobun, { Electroview } from "electrobun/view";
import type { DizzyRPC } from "../shared/rpc-types.ts";

// ---------------------------------------------------------------------------
// RPC
// ---------------------------------------------------------------------------

const rpc = Electroview.defineRPC<DizzyRPC>({
  maxRequestTime: 30_000,
  handlers: {
    requests: {},
    messages: {
      serverConnected: ({ url }) => setStatus("connected", url),
      serverDisconnected: ({ error }) => { setStatus("disconnected"); showConnect(error); },
      trayAction: ({ action }) => handleAction(action),
      menuAction: ({ action }) => handleAction(action),
      shortcutTriggered: ({ shortcut }) => {
        if (shortcut === "command-palette") sendToWebview("open-command-palette");
      },
      healthUpdate: ({ healthy, latencyMs }) => {
        titlebarLatency.textContent = healthy && latencyMs > 0 ? `${latencyMs}ms` : "";
        if (!healthy && isConnected) {
          setStatus("connecting");
        } else if (healthy && !isConnected) {
          setStatus("connected");
        }
      },
      deepLink: ({ url }) => {
        if (isConnected) sendToWebview("navigate", url);
      },
    },
  },
});

const electroview = new Electrobun.Electroview({ rpc });

// ---------------------------------------------------------------------------
// DOM
// ---------------------------------------------------------------------------

const $ = (id: string) => document.getElementById(id)!;
const titlebarStatus = $("titlebar-status") as HTMLSpanElement;
const titlebarUrl = $("titlebar-url") as HTMLSpanElement;
const titlebarLatency = $("titlebar-latency") as HTMLSpanElement;
const titlebarAuth = $("titlebar-auth") as HTMLSpanElement;
const connectScreen = $("connect-screen");
const dashboardContainer = $("dashboard-container");
const webview = $("dashboard-webview") as any; // electrobun-webview element

// Step 1 — Server
const stepServer = $("step-server");
const stepAuth = $("step-auth");
const serverUrlInput = $("server-url") as HTMLInputElement;
const btnConnect = $("btn-connect") as HTMLButtonElement;
const connectError = $("connect-error");
const connectStatus = $("connect-status");

// Step 2 — Auth
const apiKeyInput = $("api-key") as HTMLInputElement;
const btnAuth = $("btn-auth") as HTMLButtonElement;
const authError = $("auth-error");
const authStatus = $("auth-status");
const btnSkipAuth = $("btn-skip-auth") as HTMLButtonElement;
const btnCopyCmd = $("btn-copy-cmd") as HTMLButtonElement;
const linkDocs = $("link-docs") as HTMLAnchorElement;

// Settings + About
const btnSettings = $("btn-settings") as HTMLButtonElement;
const aboutModal = $("about-modal");
const btnCloseAbout = $("btn-close-about") as HTMLButtonElement;
const btnAboutGithub = $("btn-about-github") as HTMLButtonElement;
const aboutServer = $("about-server");
const aboutAuth = $("about-auth");
const aboutPlatform = $("about-platform");

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

let currentServerUrl = "";
let isConnected = false;
let isAuthed = false;

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------

function setStatus(state: "connected" | "disconnected" | "connecting", url?: string) {
  titlebarStatus.className = `status-dot ${state}`;
  if (url) titlebarUrl.textContent = url;
  isConnected = state === "connected";
}

function setAuthBadge(authed: boolean, account?: string) {
  isAuthed = authed;
  if (authed) {
    titlebarAuth.innerHTML = "&#128275;";
    titlebarAuth.title = `Signed in: ${account ?? "API Key"}`;
    titlebarAuth.classList.add("authed");
  } else {
    titlebarAuth.innerHTML = "&#128274;";
    titlebarAuth.title = "Not signed in";
    titlebarAuth.classList.remove("authed");
  }
}

// ---------------------------------------------------------------------------
// Connect flow
// ---------------------------------------------------------------------------

function showConnect(error?: string) {
  connectScreen.style.display = "flex";
  dashboardContainer.style.display = "none";
  stepServer.classList.add("active");
  stepAuth.classList.remove("active");
  if (error) connectError.textContent = error;
}

function showAuthStep() {
  stepServer.classList.remove("active");
  stepServer.classList.add("completed");
  stepAuth.classList.add("active");
}

function showDashboard(url: string) {
  connectScreen.style.display = "none";
  dashboardContainer.style.display = "block";
  webview.loadURL(url);
  currentServerUrl = url;
  setStatus("connected", url);
}

async function connect(url: string) {
  const cleanUrl = url.replace(/\/+$/, "");
  if (!cleanUrl) { connectError.textContent = "Please enter a server URL"; return; }

  connectError.textContent = "";
  connectStatus.textContent = "Connecting...";
  setStatus("connecting", cleanUrl);
  btnConnect.disabled = true;

  const result = await electroview.rpc!.request.testConnection({ url: cleanUrl });
  btnConnect.disabled = false;

  if (result.ok) {
    connectStatus.textContent = "";
    await electroview.rpc!.request.setServerUrl({ url: cleanUrl });

    // Check if we already have a valid API key
    const auth = await electroview.rpc!.request.getApiKey({});
    if (auth.valid) {
      setAuthBadge(true, auth.account);
      showDashboard(cleanUrl);
    } else {
      showAuthStep();
    }
  } else {
    connectStatus.textContent = "";
    connectError.textContent = result.error ?? "Connection failed";
    setStatus("disconnected");
  }
}

async function authenticate(key: string) {
  if (!key) { authError.textContent = "Please enter an API key"; return; }

  authError.textContent = "";
  authStatus.textContent = "Validating key...";
  btnAuth.disabled = true;

  const result = await electroview.rpc!.request.setApiKey({ key });
  btnAuth.disabled = false;

  if (result.ok) {
    authStatus.textContent = "";
    setAuthBadge(true, result.account);
    showDashboard(currentServerUrl || serverUrlInput.value.trim());
  } else {
    authStatus.textContent = "";
    authError.textContent = result.error ?? "Validation failed";
  }
}

// ---------------------------------------------------------------------------
// Event listeners
// ---------------------------------------------------------------------------

btnConnect.addEventListener("click", () => connect(serverUrlInput.value.trim()));
serverUrlInput.addEventListener("keydown", (e) => { if (e.key === "Enter") connect(serverUrlInput.value.trim()); });

btnAuth.addEventListener("click", () => authenticate(apiKeyInput.value.trim()));
apiKeyInput.addEventListener("keydown", (e) => { if (e.key === "Enter") authenticate(apiKeyInput.value.trim()); });

btnSkipAuth.addEventListener("click", () => {
  const url = currentServerUrl || serverUrlInput.value.trim();
  if (url) showDashboard(url);
});

btnCopyCmd.addEventListener("click", async () => {
  await electroview.rpc!.request.clipboardWrite({ text: "claude setup-token" });
  btnCopyCmd.textContent = "Copied!";
  setTimeout(() => { btnCopyCmd.textContent = "Copy command to clipboard"; }, 2000);
});

linkDocs.addEventListener("click", (e) => {
  e.preventDefault();
  electroview.rpc!.request.openExternal({ url: "https://docs.anthropic.com/en/docs/claude-code/cli-usage" });
});

btnSettings.addEventListener("click", () => {
  electroview.rpc!.request.openSettings({});
});

btnCloseAbout.addEventListener("click", () => { aboutModal.style.display = "none"; });
btnAboutGithub.addEventListener("click", () => {
  electroview.rpc!.request.openExternal({ url: "https://github.com/Dizzy-isy-is-not-a-bot/dizzy-dashboard" });
});
aboutModal.addEventListener("click", (e) => { if (e.target === aboutModal) aboutModal.style.display = "none"; });

// ---------------------------------------------------------------------------
// Actions from menu / tray / deep links
// ---------------------------------------------------------------------------

function handleAction(action: string) {
  if (action.startsWith("nav:")) {
    if (isConnected) sendToWebview("navigate", action.slice(4));
  } else if (action === "reload") {
    if (webview.reload) webview.reload();
  } else if (action === "command-palette") {
    sendToWebview("open-command-palette");
  } else if (action === "about") {
    showAbout();
  }
}

async function showAbout() {
  const info = await electroview.rpc!.request.getAppInfo({});
  aboutServer.textContent = info.serverUrl;
  aboutAuth.textContent = info.hasApiKey ? "Signed in (Claude Code)" : "Not signed in";
  aboutPlatform.textContent = info.platform;
  aboutModal.style.display = "flex";
}

// ---------------------------------------------------------------------------
// Webview communication (postMessage into the dashboard)
// ---------------------------------------------------------------------------

function sendToWebview(type: string, data?: any) {
  try {
    webview.callAsyncJavaScript({
      script: `window.postMessage(${JSON.stringify({ source: "dizzy-desktop", type, data })}, "*")`,
    });
  } catch {
    // webview not ready yet
  }
}

// ---------------------------------------------------------------------------
// Keyboard shortcuts
// ---------------------------------------------------------------------------

document.addEventListener("keydown", (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === "k") {
    e.preventDefault();
    sendToWebview("open-command-palette");
  }
  if ((e.metaKey || e.ctrlKey) && e.key === "r") {
    e.preventDefault();
    if (webview.reload) webview.reload();
  }
  if ((e.metaKey || e.ctrlKey) && e.key === ",") {
    e.preventDefault();
    electroview.rpc!.request.openSettings({});
  }
  if (e.key === "Escape") {
    aboutModal.style.display = "none";
  }
});

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------

async function init() {
  const savedUrl = await electroview.rpc!.request.getServerUrl({});
  serverUrlInput.value = savedUrl;

  // Check existing auth
  const auth = await electroview.rpc!.request.getApiKey({});
  if (auth.valid) {
    setAuthBadge(true, auth.account);
  }

  // Auto-connect
  if (savedUrl) {
    connectStatus.textContent = "Connecting to saved server...";
    setStatus("connecting", savedUrl);
    currentServerUrl = savedUrl;

    const result = await electroview.rpc!.request.testConnection({ url: savedUrl });

    if (result.ok) {
      connectStatus.textContent = "";
      showDashboard(savedUrl);
    } else {
      connectStatus.textContent = "";
      connectError.textContent = `Could not reach server: ${result.error}`;
      setStatus("disconnected");
    }
  }
}

init();
