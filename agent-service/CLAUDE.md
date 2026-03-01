# Claude Agent Service

Node.js service using the Anthropic Agent SDK for executing coding tasks with Claude agents.

## Stack
- TypeScript, Node.js, PostgreSQL
- `@anthropic-ai/claude-agent-sdk` + `@anthropic-ai/sdk`

## Source (`src/`)
- `index.ts` — HTTP server, DB init, ElizaOS registration
- `agent-executor.ts` — Spawns `claude` CLI with managed tool access
- `router.ts` — HTTP endpoints (task CRUD, streaming, enhance, suggest)
- `task-manager.ts` — Task lifecycle, event emitter, cancellation
- `orchestrator.ts` — Raw Anthropic API for analyze/orchestrate tasks
- `enhance.ts` — Prompt enhancement and suggestions (Haiku)
- `cli.ts` — CLI interface (`agent submit/list/status/stream/cancel`)
- `db.ts` — PostgreSQL connection pool, tables: `agent_tasks`, `agent_task_events`
- `callbacks.ts` — Webhook POST for task results
- `eliza-discovery.ts` — Optional ElizaOS service registration
- `web-ui.ts` — Embedded HTML dashboard

## Commands
- `npm run build` — Compile to `dist/`
- `npm start` — Run compiled service
- `npm run dev` — Watch mode with tsx
