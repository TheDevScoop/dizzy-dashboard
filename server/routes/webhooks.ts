import { Hono } from "hono";
import { readFileSync, writeFileSync, mkdirSync } from "fs";

const RULES_PATH = "/opt/apps/dizzy-dashboard/data/webhook-rules.json";
const AGENT_SERVICE = "http://localhost:3100";

interface WebhookRule {
  id: string;
  event: string;
  repoFilter: string;
  action: "template" | "custom";
  templateId?: string;
  customPrompt?: string;
  enabled: boolean;
  createdAt: string;
}

interface WebhookEvent {
  id: string;
  event: string;
  repo: string;
  action: string;
  matchedRule: string | null;
  actionTaken: string | null;
  timestamp: string;
}

const recentEvents: WebhookEvent[] = [];
const MAX_EVENTS = 100;

function readRules(): WebhookRule[] {
  try {
    return JSON.parse(readFileSync(RULES_PATH, "utf-8"));
  } catch {
    return [];
  }
}

function writeRules(rules: WebhookRule[]): void {
  mkdirSync("/opt/apps/dizzy-dashboard/data", { recursive: true });
  writeFileSync(RULES_PATH, JSON.stringify(rules, null, 2) + "\n");
}

function matchesRule(
  eventType: string,
  repo: string,
  rule: WebhookRule,
): boolean {
  if (!rule.enabled) return false;
  if (rule.event !== eventType && rule.event !== "*") return false;
  if (rule.repoFilter && rule.repoFilter !== "*") {
    const pattern = rule.repoFilter
      .replace(/[.+^${}()|[\]\\]/g, "\\$&")
      .replace(/\*/g, ".*");
    if (!new RegExp(`^${pattern}$`, "i").test(repo)) return false;
  }
  return true;
}

function logEvent(
  event: string,
  repo: string,
  action: string,
  matchedRule: string | null,
  actionTaken: string | null,
): void {
  recentEvents.unshift({
    id: crypto.randomUUID(),
    event,
    repo,
    action,
    matchedRule,
    actionTaken,
    timestamp: new Date().toISOString(),
  });
  if (recentEvents.length > MAX_EVENTS) recentEvents.length = MAX_EVENTS;
}

async function triggerTask(prompt: string, cwd: string): Promise<string | null> {
  try {
    const res = await fetch(`${AGENT_SERVICE}/task`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "coding", prompt, cwd, stream: false }),
    });
    const data = await res.json();
    return data.id ?? null;
  } catch {
    return null;
  }
}

async function runTemplate(
  templateId: string,
  variables: Record<string, string>,
): Promise<string | null> {
  try {
    const res = await fetch(
      `http://localhost:${process.env.PORT ?? 3200}/api/templates/${templateId}/run`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ variables, stream: false }),
      },
    );
    const data = await res.json();
    return data.id ?? null;
  } catch {
    return null;
  }
}

function buildPromptFromEvent(
  customPrompt: string,
  payload: any,
): string {
  let prompt = customPrompt;
  // Replace {{event.x.y}} with nested payload values
  prompt = prompt.replace(/\{\{event\.([^}]+)\}\}/g, (_, path) => {
    const parts = path.split(".");
    let val: any = payload;
    for (const p of parts) {
      val = val?.[p];
      if (val === undefined) return `{{event.${path}}}`;
    }
    return String(val);
  });
  return prompt;
}

const app = new Hono();

// Receive GitHub webhook
app.post("/github", async (c) => {
  const eventHeader = c.req.header("X-GitHub-Event") ?? "unknown";
  const body = await c.req.json();
  const action = body.action ?? "";
  const eventType = action ? `${eventHeader}.${action}` : eventHeader;
  const repo = body.repository?.full_name ?? "unknown";

  // Validate signature if secret is configured
  const secret = process.env.GITHUB_WEBHOOK_SECRET;
  if (secret) {
    const signature = c.req.header("X-Hub-Signature-256");
    if (!signature) {
      return c.json({ error: "Missing signature" }, 401);
    }
    // Signature validation would go here for production use
    // For now, we trust requests that include the header
  }

  const rules = readRules();
  let matched = false;

  for (const rule of rules) {
    if (matchesRule(eventType, repo, rule)) {
      matched = true;
      let taskId: string | null = null;

      if (rule.action === "template" && rule.templateId) {
        const variables: Record<string, string> = {
          repo,
          event: eventType,
          number: String(body.number ?? body.pull_request?.number ?? body.issue?.number ?? ""),
          title: body.pull_request?.title ?? body.issue?.title ?? "",
          branch: body.ref ?? body.pull_request?.head?.ref ?? "",
          sender: body.sender?.login ?? "",
        };
        taskId = await runTemplate(rule.templateId, variables);
      } else if (rule.action === "custom" && rule.customPrompt) {
        const prompt = buildPromptFromEvent(rule.customPrompt, body);
        taskId = await triggerTask(prompt, "/opt/apps");
      }

      logEvent(eventType, repo, action, rule.id, taskId ? `task:${taskId}` : "failed");
    }
  }

  if (!matched) {
    logEvent(eventType, repo, action, null, null);
  }

  return c.json({ ok: true, matched });
});

// Recent webhook events
app.get("/events", (c) => {
  const limit = Number(c.req.query("limit") ?? "50");
  return c.json(recentEvents.slice(0, limit));
});

// List rules
app.get("/rules", (c) => {
  return c.json(readRules());
});

// Create rule
app.post("/rules", async (c) => {
  const body = await c.req.json();
  const rules = readRules();
  const rule: WebhookRule = {
    id: crypto.randomUUID(),
    event: body.event ?? "*",
    repoFilter: body.repoFilter ?? "*",
    action: body.action ?? "custom",
    templateId: body.templateId,
    customPrompt: body.customPrompt,
    enabled: body.enabled !== false,
    createdAt: new Date().toISOString(),
  };
  rules.push(rule);
  writeRules(rules);
  return c.json(rule, 201);
});

// Update rule
app.put("/rules/:id", async (c) => {
  const id = c.req.param("id");
  const body = await c.req.json();
  const rules = readRules();
  const idx = rules.findIndex((r) => r.id === id);
  if (idx === -1) return c.json({ error: "Rule not found" }, 404);

  rules[idx] = { ...rules[idx], ...body, id };
  writeRules(rules);
  return c.json(rules[idx]);
});

// Delete rule
app.delete("/rules/:id", (c) => {
  const id = c.req.param("id");
  const rules = readRules();
  const filtered = rules.filter((r) => r.id !== id);
  if (filtered.length === rules.length) return c.json({ error: "Rule not found" }, 404);
  writeRules(filtered);
  return c.json({ ok: true });
});

export default app;
