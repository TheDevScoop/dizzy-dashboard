import { Hono } from "hono";
import { cors } from "hono/cors";
import { serveStatic } from "hono/bun";
import { readFileSync } from "fs";
import path from "path";
import systemRoutes from "./routes/system.ts";
import projectRoutes from "./routes/projects.ts";
import taskRoutes from "./routes/tasks.ts";
import tmuxRoutes from "./routes/tmux.ts";
import configRoutes from "./routes/config.ts";
import skillRoutes from "./routes/skills.ts";
import sessionRoutes from "./routes/sessions.ts";
import hookRoutes from "./routes/hooks.ts";
import cronRoutes from "./routes/cron.ts";
import mcpRoutes from "./routes/mcp.ts";
import agentRoutes from "./routes/agents.ts";
import generateRoutes from "./routes/generate.ts";
import memoryRoutes from "./routes/memory.ts";
import rulesRoutes from "./routes/rules.ts";
import pluginRoutes from "./routes/plugins.ts";
import variableRoutes from "./routes/variables.ts";
import teamRoutes from "./routes/teams.ts";
import usageRoutes from "./routes/usage.ts";
import gitRoutes from "./routes/git.ts";
import filesRoutes from "./routes/files.ts";
import terminalRoutes from "./routes/terminal.ts";
import githubRoutes from "./routes/github.ts";
import reviewRoutes from "./routes/review.ts";
import contextRoutes from "./routes/context.ts";
import notificationRoutes from "./routes/notifications.ts";
import logRoutes from "./routes/logs.ts";
import databaseRoutes from "./routes/database.ts";
import dockerRoutes from "./routes/docker.ts";
import deployRoutes from "./routes/deploys.ts";
import nginxRoutes from "./routes/nginx.ts";
import runsRoutes from "./routes/runs.ts";
import traceRoutes from "./routes/traces.ts";
import templateRoutes from "./routes/templates.ts";
import webhookRoutes from "./routes/webhooks.ts";
import analyticsRoutes from "./routes/analytics.ts";
import pipelineRoutes from "./routes/pipelines.ts";
import { migrateIfNeeded } from "./lib/registry.ts";

// Ensure projects.json exists on first startup
migrateIfNeeded();

const DIST = path.resolve(import.meta.dir, "../dist");
const indexHtml = readFileSync(path.join(DIST, "index.html"), "utf-8");

const app = new Hono();

app.use("*", cors());

// API routes
app.route("/api/system", systemRoutes);
app.route("/api/projects", projectRoutes);
app.route("/api/tasks", taskRoutes);
app.route("/api/tmux", tmuxRoutes);
app.route("/api/config", configRoutes);
app.route("/api/skills", skillRoutes);
app.route("/api/sessions", sessionRoutes);
app.route("/api/hooks", hookRoutes);
app.route("/api/cron", cronRoutes);
app.route("/api/mcp", mcpRoutes);
app.route("/api/agents", agentRoutes);
app.route("/api/generate", generateRoutes);
app.route("/api/memory", memoryRoutes);
app.route("/api/rules", rulesRoutes);
app.route("/api/plugins", pluginRoutes);
app.route("/api/variables", variableRoutes);
app.route("/api/teams", teamRoutes);
app.route("/api/usage", usageRoutes);
app.route("/api/git", gitRoutes);
app.route("/api/files", filesRoutes);
app.route("/api/terminal", terminalRoutes);
app.route("/api/github", githubRoutes);
app.route("/api/review", reviewRoutes);
app.route("/api/context", contextRoutes);
app.route("/api/notifications", notificationRoutes);
app.route("/api/logs", logRoutes);
app.route("/api/database", databaseRoutes);
app.route("/api/docker", dockerRoutes);
app.route("/api/deploys", deployRoutes);
app.route("/api/nginx", nginxRoutes);
app.route("/api/runs", runsRoutes);
app.route("/api/traces", traceRoutes);
app.route("/api/templates", templateRoutes);
app.route("/api/webhooks", webhookRoutes);
app.route("/api/analytics", analyticsRoutes);
app.route("/api/pipelines", pipelineRoutes);

// Static assets
app.use("/assets/*", serveStatic({ root: "./dist" }));
app.all("/assets/*", (c) => c.notFound());

// SPA fallback
app.get("*", (c) => c.html(indexHtml));

const port = Number(process.env.PORT ?? 3200);

Bun.serve({
  port,
  fetch: app.fetch,
  idleTimeout: 120, // seconds — allow long-running AI calls (suggest, enhance)
});

console.log(`Dizzy Dashboard running at http://104.236.109.83:${port}`);
