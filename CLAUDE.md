# Dizzy Dashboard

Monorepo for the Dizzy control plane: web dashboard + agent execution service.

## Structure

| Directory | What | Runtime | Port |
|-----------|------|---------|------|
| Root (`server/`, `src/`) | Web dashboard — React SPA + Hono API | Bun | 3200 |
| `agent-service/` | Claude Agent SDK service — task execution, streaming, CLI | Node.js | 3100 |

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

## Architecture

- Dashboard backend proxies task operations to agent-service on port 3100
- Agent service spawns `claude` CLI subprocesses with managed tool access
- Config reads/writes target `~/.claude/` filesystem directly
- Teams/tasks stored at `~/.claude/teams/` and `~/.claude/tasks/`
