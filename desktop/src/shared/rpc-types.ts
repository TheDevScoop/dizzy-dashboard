import type { RPCSchema } from "electrobun/bun";

// ---------------------------------------------------------------------------
// Main window RPC
// ---------------------------------------------------------------------------

export type DizzyRPC = {
  bun: RPCSchema<{
    requests: {
      // Server connection
      getServerUrl: { params: {}; response: string };
      setServerUrl: { params: { url: string }; response: { ok: boolean } };
      testConnection: {
        params: { url: string };
        response: { ok: boolean; error?: string; system?: any };
      };

      // API key authentication (BYOK)
      getApiKey: { params: {}; response: { key: string; valid: boolean; account?: string } };
      setApiKey: { params: { key: string }; response: { ok: boolean; error?: string; account?: string } };
      clearApiKey: { params: {}; response: { ok: boolean } };

      // Native actions
      showNotification: {
        params: { title: string; body: string };
        response: { ok: boolean };
      };
      getWindowState: {
        params: {};
        response: { x: number; y: number; width: number; height: number };
      };

      // Navigation
      navigate: { params: { path: string }; response: { ok: boolean } };

      // API Proxy — fetch from the server on behalf of the webview
      proxyFetch: {
        params: { path: string; method?: string; body?: string };
        response: { status: number; data: any; error?: string };
      };

      // SSE proxy — returns the full SSE URL for direct connection
      getSseUrl: {
        params: { path: string };
        response: string;
      };

      // Native utils
      openExternal: { params: { url: string }; response: { ok: boolean } };
      openFileDialog: {
        params: { allowedFileTypes?: string; canChooseDirectory?: boolean };
        response: { paths: string[] };
      };
      clipboardWrite: { params: { text: string }; response: { ok: boolean } };
      clipboardRead: { params: {}; response: string };

      // Window control
      toggleFullscreen: { params: {}; response: boolean };
      toggleAlwaysOnTop: { params: {}; response: boolean };

      // Updater
      checkForUpdate: {
        params: {};
        response: { available: boolean; version?: string; error?: string };
      };

      // Settings window
      openSettings: { params: {}; response: { ok: boolean } };

      // App info
      getAppInfo: {
        params: {};
        response: {
          version: string;
          platform: string;
          serverUrl: string;
          hasApiKey: boolean;
          connected: boolean;
        };
      };
    };
    messages: {
      log: { msg: string };
    };
  }>;
  webview: RPCSchema<{
    requests: {};
    messages: {
      serverConnected: { url: string };
      serverDisconnected: { error: string };
      trayAction: { action: string };
      menuAction: { action: string };
      shortcutTriggered: { shortcut: string };
      healthUpdate: { healthy: boolean; latencyMs: number };
      deepLink: { url: string };
    };
  }>;
};

// ---------------------------------------------------------------------------
// Settings window RPC
// ---------------------------------------------------------------------------

export type SettingsRPC = {
  bun: RPCSchema<{
    requests: {
      getConfig: {
        params: {};
        response: {
          serverUrl: string;
          apiKey: string;
          apiKeyValid: boolean;
          apiKeyAccount: string;
          globalShortcut: string;
          launchAtLogin: boolean;
        };
      };
      setServerUrl: { params: { url: string }; response: { ok: boolean } };
      setApiKey: { params: { key: string }; response: { ok: boolean; error?: string; account?: string } };
      clearApiKey: { params: {}; response: { ok: boolean } };
      setGlobalShortcut: { params: { shortcut: string }; response: { ok: boolean } };
      testConnection: {
        params: { url: string };
        response: { ok: boolean; error?: string };
      };
      openExternal: { params: { url: string }; response: { ok: boolean } };
    };
    messages: {};
  }>;
  webview: RPCSchema<{
    requests: {};
    messages: {};
  }>;
};
