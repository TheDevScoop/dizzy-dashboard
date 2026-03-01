import { Hono } from "hono";
import { getProjects, findProject } from "../lib/registry.ts";
import {
  extractProjectVariables,
  variablesToContext,
  buildSmartSuggestions,
  generateAISuggestions,
} from "../lib/variables.ts";

const app = new Hono();

// GET / — All projects' variable registries
app.get("/", async (c) => {
  const results = await Promise.all(
    getProjects().map(async (project) => {
      const vars = await extractProjectVariables(project.name);
      return { name: project.name, variables: vars };
    }),
  );
  return c.json(results);
});

// GET /:project — Single project's variables
app.get("/:project", async (c) => {
  const name = c.req.param("project");
  const vars = await extractProjectVariables(name);
  if (!vars) return c.json({ error: "Unknown project" }, 404);
  return c.json(vars);
});

// GET /:project/context — Formatted XML context string
app.get("/:project/context", async (c) => {
  const name = c.req.param("project");
  const vars = await extractProjectVariables(name);
  if (!vars) return c.json({ error: "Unknown project" }, 404);
  const context = variablesToContext(vars);
  return c.json({ context });
});

// GET /:project/suggestions — Smart prompt suggestions
app.get("/:project/suggestions", async (c) => {
  const name = c.req.param("project");
  const vars = await extractProjectVariables(name);
  if (!vars) return c.json({ error: "Unknown project" }, 404);
  const suggestions = buildSmartSuggestions(vars);
  return c.json(suggestions);
});

// POST /:project/suggest — AI-powered prompt suggestions (uses Claude)
app.post("/:project/suggest", async (c) => {
  const name = c.req.param("project");
  const project = findProject(name);
  if (!project) return c.json({ error: "Unknown project" }, 404);
  try {
    const suggestions = await generateAISuggestions(name);
    return c.json(suggestions);
  } catch (err) {
    console.error("[suggest] Error:", err);
    return c.json({ error: "Failed to generate suggestions" }, 500);
  }
});

export default app;
