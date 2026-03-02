import { Hono } from "hono";
import { getPool } from "../lib/db.ts";

const AGENT_SERVICE = "http://localhost:3100";

const app = new Hono();

app.get("/", async (c) => {
  const pool = getPool();
  const status = c.req.query("status");
  const type = c.req.query("type");
  const project = c.req.query("project");
  const search = c.req.query("search");
  const limit = parseInt(c.req.query("limit") ?? "50", 10);
  const offset = parseInt(c.req.query("offset") ?? "0", 10);

  const conditions: string[] = [];
  const params: any[] = [];
  let idx = 1;

  if (status) {
    conditions.push(`status = $${idx++}`);
    params.push(status);
  }
  if (type) {
    conditions.push(`type = $${idx++}`);
    params.push(type);
  }
  if (project) {
    conditions.push(`cwd ILIKE $${idx++}`);
    params.push(`%${project}%`);
  }
  if (search) {
    conditions.push(`prompt ILIKE $${idx++}`);
    params.push(`%${search}%`);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

  const countResult = await pool.query(
    `SELECT COUNT(*) FROM agent_tasks ${where}`,
    params
  );
  const total = parseInt(countResult.rows[0].count, 10);

  const rows = await pool.query(
    `SELECT id, type, status, prompt, cwd, session_id, result, error, created_at, updated_at,
       CASE WHEN status IN ('completed', 'failed')
         THEN EXTRACT(EPOCH FROM (updated_at - created_at))
         ELSE NULL
       END AS duration
     FROM agent_tasks ${where}
     ORDER BY created_at DESC
     LIMIT $${idx++} OFFSET $${idx++}`,
    [...params, limit, offset]
  );

  return c.json({ runs: rows.rows, total });
});

app.get("/stats", async (c) => {
  const pool = getPool();

  const summary = await pool.query(`
    SELECT
      COUNT(*)::int AS "totalRuns",
      COUNT(*) FILTER (WHERE status = 'completed')::int AS "completed",
      COUNT(*) FILTER (WHERE status = 'failed')::int AS "failed",
      COUNT(*) FILTER (WHERE status = 'running')::int AS "running",
      COUNT(*) FILTER (WHERE status = 'queued')::int AS "queued",
      CASE WHEN COUNT(*) FILTER (WHERE status IN ('completed', 'failed')) > 0
        THEN ROUND(
          COUNT(*) FILTER (WHERE status = 'completed')::numeric * 100.0
          / COUNT(*) FILTER (WHERE status IN ('completed', 'failed')),
          1
        )
        ELSE 0
      END AS "successRate",
      COALESCE(
        ROUND(AVG(EXTRACT(EPOCH FROM (updated_at - created_at)))
          FILTER (WHERE status IN ('completed', 'failed')), 1),
        0
      ) AS "avgDuration"
    FROM agent_tasks
  `);

  const daily = await pool.query(`
    SELECT
      d::date AS date,
      COALESCE(COUNT(t.id), 0)::int AS total,
      COALESCE(COUNT(t.id) FILTER (WHERE t.status = 'completed'), 0)::int AS completed,
      COALESCE(COUNT(t.id) FILTER (WHERE t.status = 'failed'), 0)::int AS failed,
      COALESCE(
        ROUND(AVG(EXTRACT(EPOCH FROM (t.updated_at - t.created_at)))
          FILTER (WHERE t.status IN ('completed', 'failed')), 1),
        0
      ) AS "avgDuration"
    FROM generate_series(
      CURRENT_DATE - INTERVAL '29 days',
      CURRENT_DATE,
      '1 day'
    ) AS d
    LEFT JOIN agent_tasks t
      ON t.created_at::date = d::date
    GROUP BY d
    ORDER BY d
  `);

  const errors = await pool.query(`
    SELECT
      LEFT(error, 100) AS error,
      COUNT(*)::int AS count
    FROM agent_tasks
    WHERE status = 'failed' AND error IS NOT NULL AND error != ''
    GROUP BY LEFT(error, 100)
    ORDER BY count DESC
    LIMIT 10
  `);

  const byProject = await pool.query(`
    SELECT
      CASE
        WHEN cwd = '/root' THEN 'control'
        ELSE SPLIT_PART(RTRIM(cwd, '/'), '/', -1)
      END AS project,
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE status = 'completed')::int AS completed,
      COUNT(*) FILTER (WHERE status = 'failed')::int AS failed
    FROM agent_tasks
    WHERE cwd IS NOT NULL
    GROUP BY project
    ORDER BY total DESC
  `);

  const byType = await pool.query(`
    SELECT
      type,
      COUNT(*)::int AS total,
      COALESCE(
        ROUND(AVG(EXTRACT(EPOCH FROM (updated_at - created_at)))
          FILTER (WHERE status IN ('completed', 'failed')), 1),
        0
      ) AS "avgDuration"
    FROM agent_tasks
    GROUP BY type
    ORDER BY total DESC
  `);

  return c.json({
    ...summary.rows[0],
    dailyStats: daily.rows,
    topErrors: errors.rows,
    byProject: byProject.rows,
    byType: byType.rows,
  });
});

app.get("/:id", async (c) => {
  const pool = getPool();
  const id = c.req.param("id");

  const taskResult = await pool.query(
    `SELECT id, type, status, prompt, cwd, session_id, result, error,
       callback_url, created_at, updated_at,
       CASE WHEN status IN ('completed', 'failed')
         THEN EXTRACT(EPOCH FROM (updated_at - created_at))
         ELSE NULL
       END AS duration
     FROM agent_tasks WHERE id = $1`,
    [id]
  );

  if (taskResult.rows.length === 0) {
    return c.json({ error: "Run not found" }, 404);
  }

  const eventsResult = await pool.query(
    `SELECT id, event_type AS "eventType", payload, created_at AS "createdAt"
     FROM agent_task_events
     WHERE task_id = $1
     ORDER BY created_at ASC`,
    [id]
  );

  return c.json({
    ...taskResult.rows[0],
    events: eventsResult.rows,
  });
});

app.post("/:id/cancel", async (c) => {
  const id = c.req.param("id");
  const res = await fetch(`${AGENT_SERVICE}/task/${id}/cancel`, {
    method: "POST",
  });
  return c.json(await res.json());
});

export default app;
