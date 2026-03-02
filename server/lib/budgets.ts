import { readFileSync, writeFileSync, mkdirSync, existsSync } from "fs";
import { getPool } from "./db.ts";

const BUDGET_PATH = "/opt/apps/dizzy-dashboard/data/budgets.json";

interface BudgetConfig {
  [project: string]: {
    dailyLimit: number;
    monthlyLimit: number;
  };
}

function readBudgets(): BudgetConfig {
  try {
    return JSON.parse(readFileSync(BUDGET_PATH, "utf-8"));
  } catch {
    return {};
  }
}

function writeBudgets(config: BudgetConfig): void {
  const dir = BUDGET_PATH.replace(/\/[^/]+$/, "");
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(BUDGET_PATH, JSON.stringify(config, null, 2) + "\n", "utf-8");
}

export async function ensureUsageTable(): Promise<void> {
  const pool = getPool();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS token_usage (
      id SERIAL PRIMARY KEY,
      project VARCHAR(100),
      task_id UUID,
      input_tokens INTEGER DEFAULT 0,
      output_tokens INTEGER DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `);
}

export async function checkBudget(project: string): Promise<{
  allowed: boolean;
  daily: { used: number; limit: number };
  monthly: { used: number; limit: number };
}> {
  const pool = getPool();
  const config = readBudgets();
  const limits = config[project] ?? { dailyLimit: 0, monthlyLimit: 0 };

  const [dailyRes, monthlyRes] = await Promise.all([
    pool.query(
      `SELECT COALESCE(SUM(input_tokens + output_tokens), 0) as total FROM token_usage WHERE project = $1 AND created_at >= CURRENT_DATE`,
      [project],
    ),
    pool.query(
      `SELECT COALESCE(SUM(input_tokens + output_tokens), 0) as total FROM token_usage WHERE project = $1 AND created_at >= date_trunc('month', CURRENT_DATE)`,
      [project],
    ),
  ]);

  const dailyUsed = Number(dailyRes.rows[0].total);
  const monthlyUsed = Number(monthlyRes.rows[0].total);

  const dailyOk = limits.dailyLimit === 0 || dailyUsed < limits.dailyLimit;
  const monthlyOk = limits.monthlyLimit === 0 || monthlyUsed < limits.monthlyLimit;

  return {
    allowed: dailyOk && monthlyOk,
    daily: { used: dailyUsed, limit: limits.dailyLimit },
    monthly: { used: monthlyUsed, limit: limits.monthlyLimit },
  };
}

export async function recordUsage(
  project: string,
  taskId: string,
  inputTokens: number,
  outputTokens: number,
): Promise<void> {
  const pool = getPool();
  await pool.query(
    `INSERT INTO token_usage (project, task_id, input_tokens, output_tokens) VALUES ($1, $2, $3, $4)`,
    [project, taskId, inputTokens, outputTokens],
  );
}

export async function getBudgetStatus(): Promise<
  { project: string; dailyUsed: number; dailyLimit: number; monthlyUsed: number; monthlyLimit: number }[]
> {
  const pool = getPool();
  const config = readBudgets();

  // Get all projects with usage records
  const usageRes = await pool.query(`
    SELECT
      project,
      COALESCE(SUM(CASE WHEN created_at >= CURRENT_DATE THEN input_tokens + output_tokens ELSE 0 END), 0) as daily_used,
      COALESCE(SUM(CASE WHEN created_at >= date_trunc('month', CURRENT_DATE) THEN input_tokens + output_tokens ELSE 0 END), 0) as monthly_used
    FROM token_usage
    GROUP BY project
  `);

  // Merge config projects and usage projects
  const projects = new Set<string>([
    ...Object.keys(config),
    ...usageRes.rows.map((r: any) => r.project),
  ]);

  const usageMap = new Map<string, { daily: number; monthly: number }>();
  for (const row of usageRes.rows) {
    usageMap.set(row.project, {
      daily: Number(row.daily_used),
      monthly: Number(row.monthly_used),
    });
  }

  return Array.from(projects).map((project) => {
    const usage = usageMap.get(project) ?? { daily: 0, monthly: 0 };
    const limits = config[project] ?? { dailyLimit: 0, monthlyLimit: 0 };
    return {
      project,
      dailyUsed: usage.daily,
      dailyLimit: limits.dailyLimit,
      monthlyUsed: usage.monthly,
      monthlyLimit: limits.monthlyLimit,
    };
  });
}

export function setBudgetLimit(project: string, dailyLimit: number, monthlyLimit: number): void {
  const config = readBudgets();
  config[project] = { dailyLimit, monthlyLimit };
  writeBudgets(config);
}
