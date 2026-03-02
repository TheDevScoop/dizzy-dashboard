import { Hono } from "hono";
import {
  extractProjectVariables,
  variablesToContext,
} from "../lib/variables.ts";
import { buildRetryPromptFromTask } from "../lib/retry.ts";

const AGENT_SERVICE = "http://localhost:3100";

const app = new Hono();

app.get("/", async (c) => {
  const limit = c.req.query("limit") ?? "50";
  const res = await fetch(`${AGENT_SERVICE}/tasks?limit=${limit}`);
  return c.json(await res.json());
});

app.post("/", async (c) => {
  const body = await c.req.json();
  const res = await fetch(`${AGENT_SERVICE}/task`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return c.json(await res.json(), res.status as any);
});

app.get("/:id", async (c) => {
  const id = c.req.param("id");
  const res = await fetch(`${AGENT_SERVICE}/task/${id}`);
  return c.json(await res.json(), res.status as any);
});

app.get("/:id/stream", async (c) => {
  const id = c.req.param("id");
  const res = await fetch(`${AGENT_SERVICE}/task/${id}/stream`);

  if (!res.ok) {
    return c.json({ error: "Task not found" }, 404);
  }

  // Proxy SSE
  c.header("Content-Type", "text/event-stream");
  c.header("Cache-Control", "no-cache");
  c.header("Connection", "keep-alive");

  const reader = res.body?.getReader();
  if (!reader) return c.json({ error: "No stream" }, 500);

  const stream = new ReadableStream({
    async pull(controller) {
      const { done, value } = await reader.read();
      if (done) {
        controller.close();
        return;
      }
      controller.enqueue(value);
    },
    cancel() {
      reader.cancel();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
});

app.post("/enhance-prompt", async (c) => {
  const body = await c.req.json();
  let { prompt, context, project } = body;

  // If project provided, extract variables and build rich context
  if (project) {
    try {
      const vars = await extractProjectVariables(project);
      if (vars) {
        const xmlContext = variablesToContext(vars);
        // Append to any existing context
        context = context ? `${context}\n\n${xmlContext}` : xmlContext;
      }
    } catch (err) {
      // Fall back to raw context on error
      console.error("Variable extraction failed:", err);
    }
  }

  const res = await fetch(`${AGENT_SERVICE}/enhance`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt, context }),
  });
  return c.json(await res.json(), res.status as any);
});

app.post("/:id/retry", async (c) => {
  const id = c.req.param("id");
  try {
    const retry = await buildRetryPromptFromTask(id);
    if (!retry) return c.json({ error: "Task not found" }, 404);

    const res = await fetch(`${AGENT_SERVICE}/task`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: retry.type,
        prompt: retry.prompt,
        cwd: retry.cwd,
        stream: true,
      }),
    });
    return c.json(await res.json(), res.status as any);
  } catch (err: any) {
    return c.json({ error: err.message }, 500);
  }
});

app.post("/:id/cancel", async (c) => {
  const id = c.req.param("id");
  const res = await fetch(`${AGENT_SERVICE}/task/${id}/cancel`, {
    method: "POST",
  });
  return c.json(await res.json());
});

export default app;
