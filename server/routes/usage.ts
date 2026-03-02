import { Hono } from "hono";
import { readFile, readdir, stat } from "fs/promises";
import path from "path";

const app = new Hono();

const CLAUDE_PROJECTS_DIR = "/root/.claude/projects";

// Claude model pricing per 1M tokens (USD)
const MODEL_PRICING: Record<string, { input: number; output: number; cacheWrite: number; cacheRead: number }> = {
  "claude-opus-4-6":     { input: 15.00, output: 75.00, cacheWrite: 18.75, cacheRead: 1.50 },
  "claude-sonnet-4-6":   { input:  3.00, output: 15.00, cacheWrite:  3.75, cacheRead: 0.30 },
  "claude-sonnet-4-5":   { input:  3.00, output: 15.00, cacheWrite:  3.75, cacheRead: 0.30 },
  "claude-haiku-4-5":    { input:  0.80, output:  4.00, cacheWrite:  1.00, cacheRead: 0.08 },
  "claude-3-5-sonnet":   { input:  3.00, output: 15.00, cacheWrite:  3.75, cacheRead: 0.30 },
  "claude-3-5-haiku":    { input:  0.80, output:  4.00, cacheWrite:  1.00, cacheRead: 0.08 },
  "claude-3-opus":       { input: 15.00, output: 75.00, cacheWrite: 18.75, cacheRead: 1.50 },
};

function getModelPricing(model: string) {
  // Try exact match first, then prefix match
  if (MODEL_PRICING[model]) return MODEL_PRICING[model];
  for (const [key, val] of Object.entries(MODEL_PRICING)) {
    if (model.startsWith(key) || key.startsWith(model)) return val;
  }
  // Default: sonnet pricing
  return { input: 3.00, output: 15.00, cacheWrite: 3.75, cacheRead: 0.30 };
}

function calcCost(
  model: string,
  inputTokens: number,
  outputTokens: number,
  cacheWriteTokens = 0,
  cacheReadTokens = 0
): number {
  const p = getModelPricing(model);
  return (
    (inputTokens * p.input +
     outputTokens * p.output +
     cacheWriteTokens * p.cacheWrite +
     cacheReadTokens * p.cacheRead) /
    1_000_000
  );
}

function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10); // YYYY-MM-DD
}

interface DailyStats {
  date: string;
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  cost: number;
}

interface ModelStats {
  model: string;
  inputTokens: number;
  outputTokens: number;
  cost: number;
  sessions: number;
}

interface UsageResponse {
  totals: {
    inputTokens: number;
    outputTokens: number;
    cacheWriteTokens: number;
    cacheReadTokens: number;
    cost: number;
    sessions: number;
    messages: number;
  };
  daily: DailyStats[];
  byModel: ModelStats[];
  lastUpdated: string;
}

async function parseSessionUsage(filePath: string): Promise<{
  inputTokens: number;
  outputTokens: number;
  cacheWriteTokens: number;
  cacheReadTokens: number;
  cost: number;
  model: string;
  messages: number;
  modified: Date;
}> {
  const fileStat = await stat(filePath);
  const content = await readFile(filePath, "utf-8");
  const lines = content.split("\n").filter((l) => l.trim());

  let inputTokens = 0;
  let outputTokens = 0;
  let cacheWriteTokens = 0;
  let cacheReadTokens = 0;
  let cost = 0;
  let model = "claude-sonnet-4-6";
  let messages = 0;

  for (const line of lines) {
    try {
      const entry = JSON.parse(line);
      if (entry.type === "assistant" && entry.message) {
        messages++;
        const msg = entry.message;
        if (msg.model) model = msg.model;
        if (msg.usage) {
          const u = msg.usage;
          const inp = u.input_tokens ?? 0;
          const out = u.output_tokens ?? 0;
          const cw = u.cache_creation_input_tokens ?? 0;
          const cr = u.cache_read_input_tokens ?? 0;
          inputTokens += inp;
          outputTokens += out;
          cacheWriteTokens += cw;
          cacheReadTokens += cr;
          cost += calcCost(msg.model ?? model, inp, out, cw, cr);
        }
      } else if (entry.type === "user") {
        messages++;
      }
    } catch { /* skip malformed */ }
  }

  return {
    inputTokens,
    outputTokens,
    cacheWriteTokens,
    cacheReadTokens,
    cost,
    model,
    messages,
    modified: fileStat.mtime,
  };
}

app.get("/", async (c) => {
  const days = Number(c.req.query("days") ?? 7);
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);

  const dailyMap = new Map<string, DailyStats>();
  const modelMap = new Map<string, ModelStats>();

  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalCacheWriteTokens = 0;
  let totalCacheReadTokens = 0;
  let totalCost = 0;
  let totalSessions = 0;
  let totalMessages = 0;

  // Pre-populate daily slots
  for (let i = 0; i < days; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = dayKey(d);
    dailyMap.set(key, {
      date: key,
      inputTokens: 0,
      outputTokens: 0,
      cacheWriteTokens: 0,
      cacheReadTokens: 0,
      cost: 0,
    });
  }

  try {
    const projectDirs = await readdir(CLAUDE_PROJECTS_DIR);
    for (const dir of projectDirs) {
      const fullPath = path.join(CLAUDE_PROJECTS_DIR, dir);
      const dirStat = await stat(fullPath);
      if (!dirStat.isDirectory()) continue;

      const files = await readdir(fullPath);
      for (const file of files) {
        if (!file.endsWith(".jsonl")) continue;
        const filePath = path.join(fullPath, file);
        try {
          const fileStat = await stat(filePath);
          // Only parse files modified within the window (+ 1 day buffer for timezone)
          const bufferCutoff = new Date(cutoff);
          bufferCutoff.setDate(bufferCutoff.getDate() - 1);
          if (fileStat.mtime < bufferCutoff) continue;

          const usage = await parseSessionUsage(filePath);
          const key = dayKey(usage.modified);

          if (dailyMap.has(key)) {
            const day = dailyMap.get(key)!;
            day.inputTokens += usage.inputTokens;
            day.outputTokens += usage.outputTokens;
            day.cacheWriteTokens += usage.cacheWriteTokens;
            day.cacheReadTokens += usage.cacheReadTokens;
            day.cost += usage.cost;
          }

          // Model stats
          const mkey = usage.model;
          if (!modelMap.has(mkey)) {
            modelMap.set(mkey, {
              model: mkey,
              inputTokens: 0,
              outputTokens: 0,
              cost: 0,
              sessions: 0,
            });
          }
          const ms = modelMap.get(mkey)!;
          ms.inputTokens += usage.inputTokens;
          ms.outputTokens += usage.outputTokens;
          ms.cost += usage.cost;
          ms.sessions++;

          totalInputTokens += usage.inputTokens;
          totalOutputTokens += usage.outputTokens;
          totalCacheWriteTokens += usage.cacheWriteTokens;
          totalCacheReadTokens += usage.cacheReadTokens;
          totalCost += usage.cost;
          totalSessions++;
          totalMessages += usage.messages;
        } catch { /* skip */ }
      }
    }
  } catch { /* no projects dir */ }

  const result: UsageResponse = {
    totals: {
      inputTokens: totalInputTokens,
      outputTokens: totalOutputTokens,
      cacheWriteTokens: totalCacheWriteTokens,
      cacheReadTokens: totalCacheReadTokens,
      cost: totalCost,
      sessions: totalSessions,
      messages: totalMessages,
    },
    daily: Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
    byModel: Array.from(modelMap.values()).sort((a, b) => b.cost - a.cost),
    lastUpdated: new Date().toISOString(),
  };

  return c.json(result);
});

// GET /by-project — per-project token/cost breakdown
app.get("/by-project", async (c) => {
  const days = Number(c.req.query("days") ?? 7);
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - days);
  const bufferCutoff = new Date(cutoff);
  bufferCutoff.setDate(bufferCutoff.getDate() - 1);

  const projectMap = new Map<string, {
    project: string;
    inputTokens: number;
    outputTokens: number;
    cost: number;
    sessions: number;
    messages: number;
  }>();

  try {
    const projectDirs = await readdir(CLAUDE_PROJECTS_DIR);
    for (const dir of projectDirs) {
      const fullPath = path.join(CLAUDE_PROJECTS_DIR, dir);
      const dirStat = await stat(fullPath);
      if (!dirStat.isDirectory()) continue;

      // Decode project dir name to something readable
      const projectName = dir.replace(/^-/, "/").replace(/-/g, "/");

      const files = await readdir(fullPath);
      for (const file of files) {
        if (!file.endsWith(".jsonl")) continue;
        const filePath = path.join(fullPath, file);
        try {
          const fileStat = await stat(filePath);
          if (fileStat.mtime < bufferCutoff) continue;

          const usage = await parseSessionUsage(filePath);

          if (!projectMap.has(dir)) {
            projectMap.set(dir, {
              project: projectName,
              inputTokens: 0,
              outputTokens: 0,
              cost: 0,
              sessions: 0,
              messages: 0,
            });
          }
          const p = projectMap.get(dir)!;
          p.inputTokens += usage.inputTokens;
          p.outputTokens += usage.outputTokens;
          p.cost += usage.cost;
          p.sessions++;
          p.messages += usage.messages;
        } catch { /* skip */ }
      }
    }
  } catch { /* no projects dir */ }

  const byProject = Array.from(projectMap.values()).sort((a, b) => b.cost - a.cost);
  return c.json(byProject);
});

export default app;
