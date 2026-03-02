import { Hono } from "hono";
import { getPool } from "../lib/db.ts";
import { getBudgetStatus, setBudgetLimit, ensureUsageTable } from "../lib/budgets.ts";

const app = new Hono();

// Ensure table exists on module load
ensureUsageTable().catch(() => {});

// GET /usage — Token usage over time
app.get("/usage", async (c) => {
  await ensureUsageTable();
  const pool = getPool();
  const period = c.req.query("period") ?? "daily";
  const project = c.req.query("project");
  const days = Number(c.req.query("days") ?? 30);

  let sql: string;
  const params: any[] = [];

  if (period === "weekly") {
    sql = `SELECT date_trunc('week', created_at)::date as date,
           COALESCE(SUM(input_tokens), 0) as input,
           COALESCE(SUM(output_tokens), 0) as output
           FROM token_usage
           WHERE created_at >= NOW() - INTERVAL '${days} days'`;
  } else if (period === "monthly") {
    sql = `SELECT date_trunc('month', created_at)::date as date,
           COALESCE(SUM(input_tokens), 0) as input,
           COALESCE(SUM(output_tokens), 0) as output
           FROM token_usage
           WHERE created_at >= NOW() - INTERVAL '${days} days'`;
  } else {
    sql = `SELECT DATE(created_at) as date,
           COALESCE(SUM(input_tokens), 0) as input,
           COALESCE(SUM(output_tokens), 0) as output
           FROM token_usage
           WHERE created_at >= NOW() - INTERVAL '${days} days'`;
  }

  if (project) {
    params.push(project);
    sql += ` AND project = $1`;
  }

  if (period === "weekly") {
    sql += ` GROUP BY date_trunc('week', created_at)::date ORDER BY date`;
  } else if (period === "monthly") {
    sql += ` GROUP BY date_trunc('month', created_at)::date ORDER BY date`;
  } else {
    sql += ` GROUP BY DATE(created_at) ORDER BY date`;
  }

  const result = await pool.query(sql, params);

  return c.json({
    data: result.rows.map((r: any) => ({
      date: r.date,
      inputTokens: Number(r.input),
      outputTokens: Number(r.output),
      totalTokens: Number(r.input) + Number(r.output),
    })),
  });
});

// GET /costs — Cost breakdown by project
app.get("/costs", async (c) => {
  await ensureUsageTable();
  const pool = getPool();

  const result = await pool.query(`
    SELECT project, SUM(input_tokens) as input, SUM(output_tokens) as output
    FROM token_usage
    WHERE created_at >= date_trunc('month', CURRENT_DATE)
    GROUP BY project
    ORDER BY (SUM(input_tokens) + SUM(output_tokens)) DESC
  `);

  return c.json({
    costs: result.rows.map((r: any) => {
      const inputTokens = Number(r.input);
      const outputTokens = Number(r.output);
      const estimatedCost = inputTokens * 0.003 / 1000 + outputTokens * 0.015 / 1000;
      return { project: r.project, inputTokens, outputTokens, estimatedCost };
    }),
  });
});

// GET /budgets — Budget status per project
app.get("/budgets", async (c) => {
  await ensureUsageTable();
  const budgets = await getBudgetStatus();
  return c.json(budgets);
});

// PUT /budgets/:project — Set budget limits
app.put("/budgets/:project", async (c) => {
  const project = c.req.param("project");
  const body = await c.req.json<{ dailyLimit: number; monthlyLimit: number }>();
  setBudgetLimit(project, body.dailyLimit, body.monthlyLimit);
  const budgets = await getBudgetStatus();
  return c.json(budgets);
});

// GET /top-tasks — Most expensive tasks this month
app.get("/top-tasks", async (c) => {
  await ensureUsageTable();
  const pool = getPool();

  // Try join with agent_tasks if it exists, fallback to token_usage only
  let tasks: any[];
  try {
    const result = await pool.query(`
      SELECT t.task_id, t.project, at.prompt, t.input_tokens, t.output_tokens, t.created_at
      FROM token_usage t
      LEFT JOIN agent_tasks at ON t.task_id::text = at.id::text
      WHERE t.created_at >= date_trunc('month', CURRENT_DATE)
      ORDER BY (t.input_tokens + t.output_tokens) DESC
      LIMIT 10
    `);
    tasks = result.rows;
  } catch {
    const result = await pool.query(`
      SELECT task_id, project, input_tokens, output_tokens, created_at
      FROM token_usage
      WHERE created_at >= date_trunc('month', CURRENT_DATE)
      ORDER BY (input_tokens + output_tokens) DESC
      LIMIT 10
    `);
    tasks = result.rows;
  }

  return c.json({
    tasks: tasks.map((r: any) => ({
      taskId: r.task_id,
      project: r.project,
      prompt: r.prompt ? String(r.prompt).slice(0, 100) : null,
      inputTokens: Number(r.input_tokens),
      outputTokens: Number(r.output_tokens),
      createdAt: r.created_at,
    })),
  });
});

export default app;
