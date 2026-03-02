import { Hono } from "hono";
import {
  listContexts,
  getContext,
  deleteContext,
  generateMainContext,
  generateCompactionContext,
  generateCustomContext,
} from "../lib/context-builder.ts";

const app = new Hono();

// GET /api/context/:project — List all context docs for a project
app.get("/:project", async (c) => {
  const name = c.req.param("project");
  const docs = await listContexts(name);
  return c.json(docs);
});

// GET /api/context/:project/:name — Get a single context doc
app.get("/:project/:name", async (c) => {
  const projectName = c.req.param("project");
  const contextName = c.req.param("name");

  // Handle /inject sub-path
  if (contextName === "inject") return c.notFound();

  const doc = await getContext(projectName, contextName);
  if (!doc) return c.json({ error: "Context not found" }, 404);
  return c.json(doc);
});

// GET /api/context/:project/:name/inject — Get raw content string for injection
app.get("/:project/:name/inject", async (c) => {
  const projectName = c.req.param("project");
  const contextName = c.req.param("name");

  const doc = await getContext(projectName, contextName);
  if (!doc) return c.json({ error: "Context not found" }, 404);
  return c.text(doc.content);
});

// POST /api/context/:project/generate — Generate/regenerate a context
app.post("/:project/generate", async (c) => {
  const projectName = c.req.param("project");
  const body = await c.req.json<{
    type: "main" | "compaction" | "custom";
    name?: string;
    instructions?: string;
  }>();

  try {
    let doc;
    switch (body.type) {
      case "main":
        doc = await generateMainContext(projectName);
        break;
      case "compaction":
        doc = await generateCompactionContext(projectName);
        break;
      case "custom":
        if (!body.name || !body.instructions) {
          return c.json({ error: "Custom contexts require name and instructions" }, 400);
        }
        doc = await generateCustomContext(projectName, body.name, body.instructions);
        break;
      default:
        return c.json({ error: "Invalid type. Use: main, compaction, custom" }, 400);
    }
    return c.json(doc);
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

// DELETE /api/context/:project/:name — Delete a context doc
app.delete("/:project/:name", async (c) => {
  const projectName = c.req.param("project");
  const contextName = c.req.param("name");

  const deleted = await deleteContext(projectName, contextName);
  if (!deleted) return c.json({ error: "Context not found" }, 404);
  return c.json({ ok: true });
});

export default app;
