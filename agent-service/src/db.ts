import pg from "pg";

const { Pool } = pg;

let pool: pg.Pool | null = null;

export function getPool(): pg.Pool {
  if (!pool) {
    const connStr = process.env.DATABASE_URL ?? "";
    // Strip sslmode from connection string — we set ssl config explicitly
    const cleanUrl = connStr.replace(/[?&]sslmode=[^&]*/g, "");
    pool = new Pool({
      connectionString: cleanUrl,
      ssl: { rejectUnauthorized: false },
      max: 10,
      idleTimeoutMillis: 30_000,
    });
  }
  return pool;
}

export async function initDB(): Promise<void> {
  const db = getPool();

  await db.query(`
    CREATE TABLE IF NOT EXISTS agent_tasks (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      type VARCHAR(50) NOT NULL,
      status VARCHAR(20) DEFAULT 'queued',
      prompt TEXT NOT NULL,
      cwd VARCHAR(500) DEFAULT '/opt/apps',
      session_id VARCHAR(200),
      result TEXT,
      error TEXT,
      callback_url VARCHAR(500),
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS agent_task_events (
      id SERIAL PRIMARY KEY,
      task_id UUID REFERENCES agent_tasks(id) ON DELETE CASCADE,
      event_type VARCHAR(50) NOT NULL,
      payload JSONB,
      created_at TIMESTAMPTZ DEFAULT NOW()
    );
  `);

  console.log("[db] Tables initialized");
}

export interface TaskRow {
  id: string;
  type: string;
  status: string;
  prompt: string;
  cwd: string;
  session_id: string | null;
  result: string | null;
  error: string | null;
  callback_url: string | null;
  created_at: Date;
  updated_at: Date;
}

export async function createTask(
  type: string,
  prompt: string,
  cwd: string,
  callbackUrl?: string,
): Promise<TaskRow> {
  const db = getPool();
  const { rows } = await db.query<TaskRow>(
    `INSERT INTO agent_tasks (type, prompt, cwd, callback_url)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [type, prompt, cwd, callbackUrl ?? null],
  );
  return rows[0];
}

export async function updateTask(
  id: string,
  updates: Partial<Pick<TaskRow, "status" | "result" | "error" | "session_id">>,
): Promise<TaskRow> {
  const db = getPool();
  const sets: string[] = ["updated_at = NOW()"];
  const vals: unknown[] = [];
  let idx = 1;

  for (const [key, val] of Object.entries(updates)) {
    sets.push(`${key} = $${idx}`);
    vals.push(val);
    idx++;
  }
  vals.push(id);

  const { rows } = await db.query<TaskRow>(
    `UPDATE agent_tasks SET ${sets.join(", ")} WHERE id = $${idx} RETURNING *`,
    vals,
  );
  return rows[0];
}

export async function getTask(id: string): Promise<TaskRow | null> {
  const db = getPool();
  const { rows } = await db.query<TaskRow>(
    "SELECT * FROM agent_tasks WHERE id = $1",
    [id],
  );
  return rows[0] ?? null;
}

export async function listTasks(limit = 50): Promise<TaskRow[]> {
  const db = getPool();
  const { rows } = await db.query<TaskRow>(
    "SELECT * FROM agent_tasks ORDER BY created_at DESC LIMIT $1",
    [limit],
  );
  return rows;
}

export async function insertEvent(
  taskId: string,
  eventType: string,
  payload: unknown,
): Promise<void> {
  const db = getPool();
  await db.query(
    `INSERT INTO agent_task_events (task_id, event_type, payload) VALUES ($1, $2, $3)`,
    [taskId, eventType, JSON.stringify(payload)],
  );
}

export async function closeDB(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
