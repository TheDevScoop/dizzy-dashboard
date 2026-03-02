# Dizzy Dashboard

Monorepo for the Dizzy control plane: web dashboard + agent execution service.

## Structure

| Directory | What | Runtime | Port |
|-----------|------|---------|------|
| Root (`server/`, `src/`) | Web dashboard — React SPA + Hono API | Bun | 3200 |
| `agent-service/` | Claude Agent SDK service — task execution, streaming, CLI | Node.js | 3100 |
| `desktop/` | Native desktop client — Electrobun app | Bun | — |

## Dashboard

- **Frontend**: React 19, Vite 7, Tailwind CSS 4, React Router 7
- **Backend**: Hono (served by Bun)
- **Theme**: Tokyonight Storm
- **Pages**: Dashboard, Projects, Tasks, Teams, Chat, Tools, Settings, Sessions

### Commands
- `bun run dev` — Vite dev server
- `bun run build` — Build frontend to `dist/`
- `bun run serve` — Start Hono backend

## Agent Service

- **Stack**: TypeScript, Node.js, Anthropic Agent SDK
- **DB**: PostgreSQL (DO Managed, SSL required)
- **Modes**: Claude Code CLI (coding/deploy) or raw API (orchestrate/analyze)

### Commands
- `cd agent-service && npm run build` — Compile TypeScript
- `cd agent-service && npm start` — Start service
- `node agent-service/dist/cli.js` — CLI interface

## Production

- `pm2 start ecosystem.config.cjs` — Start both services
- `ecosystem.config.cjs` is gitignored (contains DB credentials)
- Copy `ecosystem.config.example.cjs` and fill in secrets

## Desktop App (Electrobun)

Native desktop client at `desktop/`. Full Electrobun feature coverage:

**Native Features:**
- `<electrobun-webview>` with partition isolation (not iframe)
- Multi-window: main window + dedicated settings window
- System tray with health status, quick nav, auth indicator
- Application menu with Cmd+1–6 page shortcuts, fullscreen, command palette
- GlobalShortcut (configurable, default Cmd+Shift+D to summon)
- URL scheme: `dizzy://` deep linking
- Updater: silent auto-update check on startup
- ASAR packaging for compressed app archives
- Utils: native notifications, openExternal, file dialog, clipboard read/write
- Window state persistence, fullscreen toggle, always-on-top
- Graceful shutdown with config save

**Authentication (Claude Code):**
- Two-step connect: server URL → optional `claude setup-token`
- User runs `claude setup-token` in terminal, pastes the OAuth token
- Token validated against Anthropic API with Bearer auth
- Stored locally, masked in UI, sent as `Authorization: Bearer` on proxied requests

### Commands
- `bun run desktop` — Run desktop app in dev mode
- `bun run desktop:build` — Build for current platform
- `bun run desktop:release` — Stable release build
- Cross-platform: `cd desktop && electrobun build --targets macos-arm64,macos-x64,win-x64,linux-x64`

### Architecture
- `desktop/src/bun/index.ts` — Main process (windows, tray, menu, shortcuts, auth, health, updater)
- `desktop/src/mainview/` — App shell with connect screen + `<electrobun-webview>` dashboard
- `desktop/src/settings/` — Settings window (server URL, API key management, shortcut recorder)
- `desktop/src/shared/rpc-types.ts` — DizzyRPC + SettingsRPC typed schemas
- `src/components/layout/Shell.tsx` listens for `postMessage({ source: "dizzy-desktop" })` from native shell

## Architecture

- Dashboard backend proxies task operations to agent-service on port 3100
- Agent service spawns `claude` CLI subprocesses with managed tool access
- Config reads/writes target `~/.claude/` filesystem directly
- Teams/tasks stored at `~/.claude/teams/` and `~/.claude/tasks/`
