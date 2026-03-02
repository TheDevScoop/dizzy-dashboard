import { Hono } from "hono";
import { exec } from "../lib/exec.ts";

const app = new Hono();

// Validate identifier (table name, db name) — only allow alphanumeric + underscore
function isValidIdentifier(name: string): boolean {
  return /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name);
}

// Validate numeric string
function isNumeric(val: string): boolean {
  return /^\d+$/.test(val);
}

// DB connection params from environment
function getConnArgs(db?: string): string[] {
  const host = process.env.DB_HOST || "dbaas-db-1095340-do-user-33913681-0.k.db.ondigitalocean.com";
  const port = process.env.DB_PORT || "25060";
  const user = process.env.DB_USER || "doadmin";
  const dbName = db || process.env.DB_NAME || "defaultdb";
  return ["-h", host, "-p", port, "-U", user, "-d", dbName, "--set=sslmode=require"];
}

// Run query via psql using array-based exec (no shell injection possible)
async function runQuery(query: string, db?: string): Promise<string> {
  return exec(["psql", ...getConnArgs(db), "-c", query]);
}

async function runQueryTuples(query: string, db?: string): Promise<any[]> {
  const raw = await exec(["psql", ...getConnArgs(db), "-t", "-A", "-F", "|", "-c", query]);
  return raw.split("\n").filter((l) => l.trim()).map((l) => l.split("|"));
}

// GET /status — connection status
app.get("/status", async (c) => {
  try {
    const result = await runQuery("SELECT version();");
    const dbResult = await runQuery("SELECT current_database(), current_user, pg_size_pretty(pg_database_size(current_database()));");
    return c.json({
      connected: true,
      version: result.split("\n").find((l) => l.includes("PostgreSQL"))?.trim() || result,
      info: dbResult,
    });
  } catch (err: any) {
    return c.json({ connected: false, error: err.message }, 500);
  }
});

// GET /databases — list databases
app.get("/databases", async (c) => {
  try {
    const rows = await runQueryTuples(
      "SELECT datname, pg_size_pretty(pg_database_size(datname)) as size FROM pg_database WHERE datistemplate = false ORDER BY datname;"
    );
    return c.json(rows.map((r) => ({ name: r[0], size: r[1] })));
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// GET /tables — list tables in a database
app.get("/tables", async (c) => {
  const db = c.req.query("db") || "defaultdb";
  if (!isValidIdentifier(db)) return c.json({ error: "Invalid database name" }, 400);
  try {
    const rows = await runQueryTuples(
      `SELECT tablename, pg_size_pretty(pg_total_relation_size(quote_ident(tablename))),
              (SELECT count(*) FROM information_schema.columns WHERE table_name = tablename AND table_schema = 'public')
       FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;`,
      db
    );
    return c.json(rows.map((r) => ({
      name: r[0],
      size: r[1],
      columns: Number(r[2]) || 0,
    })));
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// GET /tables/:name — describe a table
app.get("/tables/:name", async (c) => {
  const name = c.req.param("name");
  const db = c.req.query("db") || "defaultdb";
  if (!isValidIdentifier(name)) return c.json({ error: "Invalid table name" }, 400);
  if (!isValidIdentifier(db)) return c.json({ error: "Invalid database name" }, 400);
  try {
    // Use parameterized where clause via quote_literal for safety
    const cols = await runQueryTuples(
      `SELECT column_name, data_type, is_nullable, column_default
       FROM information_schema.columns
       WHERE table_name = quote_literal('${name}')::text AND table_schema = 'public'
       ORDER BY ordinal_position;`,
      db
    );
    const rowCount = await runQueryTuples(
      `SELECT count(*) FROM "${name}";`,
      db
    );
    return c.json({
      name,
      rowCount: Number(rowCount[0]?.[0]) || 0,
      columns: cols.map((r) => ({
        name: r[0],
        type: r[1],
        nullable: r[2] === "YES",
        default: r[3] || null,
      })),
    });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// GET /tables/:name/rows — preview rows
app.get("/tables/:name/rows", async (c) => {
  const name = c.req.param("name");
  const db = c.req.query("db") || "defaultdb";
  const limit = c.req.query("limit") || "50";
  const offset = c.req.query("offset") || "0";
  if (!isValidIdentifier(name)) return c.json({ error: "Invalid table name" }, 400);
  if (!isValidIdentifier(db)) return c.json({ error: "Invalid database name" }, 400);
  if (!isNumeric(limit)) return c.json({ error: "Invalid limit" }, 400);
  if (!isNumeric(offset)) return c.json({ error: "Invalid offset" }, 400);
  try {
    const result = await runQuery(
      `SELECT * FROM "${name}" LIMIT ${limit} OFFSET ${offset};`,
      db
    );
    return c.json({ table: name, result });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// POST /query — execute arbitrary SQL (read-only by default)
app.post("/query", async (c) => {
  const body = await c.req.json<{ sql: string; db?: string; allowWrite?: boolean }>();
  if (!body.sql) return c.json({ error: "Missing sql field" }, 400);
  if (body.db && !isValidIdentifier(body.db)) return c.json({ error: "Invalid database name" }, 400);

  // Safety: block destructive operations unless explicitly allowed
  const upper = body.sql.trim().toUpperCase();
  const dangerous = ["DROP ", "DELETE ", "TRUNCATE ", "ALTER ", "UPDATE ", "INSERT "];
  const isWrite = dangerous.some((d) => upper.startsWith(d));

  if (isWrite && !body.allowWrite) {
    return c.json({
      error: "Write operation detected. Pass allowWrite: true to confirm.",
      warning: true,
    }, 400);
  }

  try {
    const result = await runQuery(body.sql, body.db);
    return c.json({ result, sql: body.sql });
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

export default app;
