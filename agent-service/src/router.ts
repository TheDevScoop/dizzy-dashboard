import type { IncomingMessage, ServerResponse } from "node:http";
import {
  submitTask,
  getTaskStatus,
  getAllTasks,
  cancelTask,
  subscribeToTask,
  type SubmitTaskInput,
} from "./task-manager.js";
import { getWebUI } from "./web-ui.js";
import { enhancePrompt, suggestPrompts } from "./enhance.js";

function json(res: ServerResponse, data: unknown, status = 200): void {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}

function parseBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString()));
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

export async function handleRequest(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
  const path = url.pathname;
  const method = req.method ?? "GET";

  // CORS headers
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  try {
    // GET / — Web UI
    if (method === "GET" && path === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(getWebUI());
      return;
    }

    // GET /health
    if (method === "GET" && path === "/health") {
      json(res, { ok: true, uptime: process.uptime() });
      return;
    }

    // POST /enhance
    if (method === "POST" && path === "/enhance") {
      const body = (await parseBody(req)) as { prompt?: string; context?: string };
      if (!body.prompt) {
        json(res, { error: "Missing required field: prompt" }, 400);
        return;
      }
      try {
        const enhanced = await enhancePrompt(body.prompt, body.context);
        json(res, { enhanced });
      } catch (err) {
        console.error("[enhance] Error:", err);
        json(res, { error: err instanceof Error ? err.message : "Enhancement failed" }, 500);
      }
      return;
    }

    // POST /suggest
    if (method === "POST" && path === "/suggest") {
      const body = (await parseBody(req)) as { context?: string };
      if (!body.context) {
        json(res, { error: "Missing required field: context" }, 400);
        return;
      }
      try {
        const suggestions = await suggestPrompts(body.context);
        json(res, suggestions);
      } catch (err) {
        console.error("[suggest] Error:", err);
        json(res, { error: err instanceof Error ? err.message : "Suggestion failed" }, 500);
      }
      return;
    }

    // POST /task
    if (method === "POST" && path === "/task") {
      const body = (await parseBody(req)) as Partial<SubmitTaskInput>;

      if (!body.type || !body.prompt) {
        json(res, { error: "Missing required fields: type, prompt" }, 400);
        return;
      }

      const validTypes = ["coding", "deploy", "analyze", "orchestrate"];
      if (!validTypes.includes(body.type)) {
        json(res, { error: `Invalid type. Must be one of: ${validTypes.join(", ")}` }, 400);
        return;
      }

      const task = await submitTask({
        type: body.type as SubmitTaskInput["type"],
        prompt: body.prompt,
        cwd: body.cwd,
        callbackUrl: body.callbackUrl,
        stream: body.stream,
        sessionId: body.sessionId,
        systemPrompt: body.systemPrompt,
      });

      json(res, { id: task.id, status: task.status }, 201);
      return;
    }

    // GET /tasks
    if (method === "GET" && path === "/tasks") {
      const limit = parseInt(url.searchParams.get("limit") ?? "50", 10);
      const tasks = await getAllTasks(limit);
      json(res, tasks);
      return;
    }

    // Routes with task ID
    const taskIdMatch = path.match(/^\/task\/([0-9a-f-]{36})(?:\/(.+))?$/);
    if (taskIdMatch) {
      const taskId = taskIdMatch[1];
      const sub = taskIdMatch[2];

      // GET /task/:id
      if (method === "GET" && !sub) {
        const task = await getTaskStatus(taskId);
        if (!task) {
          json(res, { error: "Task not found" }, 404);
          return;
        }
        json(res, task);
        return;
      }

      // GET /task/:id/stream (SSE)
      if (method === "GET" && sub === "stream") {
        const task = await getTaskStatus(taskId);
        if (!task) {
          json(res, { error: "Task not found" }, 404);
          return;
        }

        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
        });

        // If task is already done, send final state and close
        if (task.status === "completed" || task.status === "failed" || task.status === "cancelled") {
          if (task.status === "completed" && task.result) {
            // Send an assistant event with the result text so the UI can show it
            res.write(`data: ${JSON.stringify({ type: "assistant", data: { content: [{ type: "text", text: task.result }] } })}\n\n`);
          }
          res.write(`data: ${JSON.stringify({ type: "result", data: { subtype: task.status === "completed" ? "success" : task.status, result: task.result, sessionId: task.session_id, error: task.error } })}\n\n`);
          res.end();
          return;
        }

        const unsubscribe = subscribeToTask(taskId, (event) => {
          res.write(`data: ${JSON.stringify(event)}\n\n`);
          if (event.type === "result" || event.type === "error" || event.type === "cancelled") {
            res.end();
          }
        });

        req.on("close", unsubscribe);
        return;
      }

      // POST /task/:id/cancel
      if (method === "POST" && sub === "cancel") {
        const cancelled = await cancelTask(taskId);
        json(res, { cancelled });
        return;
      }
    }

    // 404 fallback
    json(res, { error: "Not found" }, 404);
  } catch (err) {
    console.error("[router] Error:", err);
    json(res, { error: err instanceof Error ? err.message : "Internal server error" }, 500);
  }
}
