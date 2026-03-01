import { Hono } from "hono";
import { execShell } from "../lib/exec.ts";

const app = new Hono();

const KNOWN_ACCOUNTS = [
  { login: "Dizzy-isy-is-not-a-bot", label: "Dizzy", role: "bot" },
  { login: "Dexploarer", label: "Dexploarer", role: "owner" },
];

// GET /repos — list repos for an owner
app.get("/repos", async (c) => {
  const owner = c.req.query("owner") || "Dizzy-isy-is-not-a-bot";
  const limit = c.req.query("limit") || "30";
  try {
    const raw = await execShell(
      `gh repo list ${owner} --limit ${limit} --json name,description,url,visibility,primaryLanguage,updatedAt,isArchived --no-archived`
    );
    const repos = JSON.parse(raw || "[]");
    return c.json(repos);
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// GET /search — search GitHub repos
app.get("/search", async (c) => {
  const q = c.req.query("q");
  if (!q) return c.json({ error: "Missing ?q= parameter" }, 400);
  const limit = c.req.query("limit") || "20";
  try {
    const raw = await execShell(
      `gh search repos ${JSON.stringify(q)} --limit ${limit} --json fullName,description,url,visibility,language,updatedAt`
    );
    const repos = JSON.parse(raw || "[]");
    return c.json(repos);
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// GET /accounts — return known GitHub accounts
app.get("/accounts", (c) => {
  return c.json(KNOWN_ACCOUNTS);
});

export default app;
