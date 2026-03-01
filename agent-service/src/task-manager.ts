import {
  createTask,
  updateTask,
  getTask,
  listTasks,
  insertEvent,
  type TaskRow,
} from "./db.js";
import {
  executeCodingTaskOneShot,
  executeCodingTaskStream,
  type TaskEvent,
} from "./agent-executor.js";
import { orchestrate } from "./orchestrator.js";
import { sendCallback } from "./callbacks.js";

// In-memory tracking for active tasks and SSE listeners
const activeTasks = new Map<string, AbortController>();
const eventListeners = new Map<string, Set<(event: TaskEvent) => void>>();

export interface SubmitTaskInput {
  type: "coding" | "deploy" | "analyze" | "orchestrate";
  prompt: string;
  cwd?: string;
  callbackUrl?: string;
  stream?: boolean;
  sessionId?: string;
  systemPrompt?: string;
}

export async function submitTask(input: SubmitTaskInput): Promise<TaskRow> {
  const task = await createTask(
    input.type,
    input.prompt,
    input.cwd ?? "/opt/apps",
    input.callbackUrl,
  );

  // Execute asynchronously
  void runTask(task, input.stream ?? false, input.sessionId, input.systemPrompt);

  return task;
}

async function runTask(task: TaskRow, stream: boolean, inputSessionId?: string, systemPrompt?: string): Promise<void> {
  const controller = new AbortController();
  activeTasks.set(task.id, controller);

  try {
    await updateTask(task.id, { status: "running" });
    emitEvent(task.id, { type: "status", data: { status: "running" }, timestamp: Date.now() });

    if (task.type === "orchestrate" || task.type === "analyze") {
      // Use raw Anthropic API with tool_use
      const result = await orchestrate(task.prompt);
      await updateTask(task.id, {
        status: "completed",
        result: result.response,
      });
      emitEvent(task.id, {
        type: "result",
        data: { response: result.response, toolCalls: result.toolCalls },
        timestamp: Date.now(),
      });
      await insertEvent(task.id, "completed", { response: result.response });

      if (task.callback_url) {
        await sendCallback(task.callback_url, {
          taskId: task.id,
          status: "completed",
          result: result.response,
        });
      }
    } else {
      // Use Claude Agent SDK for coding/deploy tasks
      if (stream) {
        let finalResult = "";
        let resolvedSessionId = inputSessionId ?? "";

        for await (const event of executeCodingTaskStream({
          prompt: task.prompt,
          cwd: task.cwd,
          sessionId: inputSessionId,
          abortSignal: controller.signal,
          systemPrompt,
        })) {
          emitEvent(task.id, event);
          await insertEvent(task.id, event.type, event.data);

          if (event.type === "result") {
            const data = event.data as Record<string, unknown>;
            finalResult = String(data.result ?? "");
            resolvedSessionId = String(data.sessionId ?? resolvedSessionId);
          }
        }

        await updateTask(task.id, {
          status: "completed",
          result: finalResult,
          session_id: resolvedSessionId,
        });

        if (task.callback_url) {
          await sendCallback(task.callback_url, {
            taskId: task.id,
            status: "completed",
            result: finalResult,
            sessionId: resolvedSessionId,
          });
        }
      } else {
        const { result, sessionId } = await executeCodingTaskOneShot({
          prompt: task.prompt,
          cwd: task.cwd,
          sessionId: inputSessionId,
          abortSignal: controller.signal,
          systemPrompt,
        });

        await updateTask(task.id, {
          status: "completed",
          result,
          session_id: sessionId,
        });
        emitEvent(task.id, {
          type: "result",
          data: { result, sessionId },
          timestamp: Date.now(),
        });
        await insertEvent(task.id, "completed", { result });

        if (task.callback_url) {
          await sendCallback(task.callback_url, {
            taskId: task.id,
            status: "completed",
            result,
            sessionId,
          });
        }
      }
    }
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error(`[task-manager] Task ${task.id} failed:`, errorMsg);

    await updateTask(task.id, { status: "failed", error: errorMsg });
    emitEvent(task.id, {
      type: "error",
      data: { error: errorMsg },
      timestamp: Date.now(),
    });
    await insertEvent(task.id, "failed", { error: errorMsg });

    if (task.callback_url) {
      await sendCallback(task.callback_url, {
        taskId: task.id,
        status: "failed",
        error: errorMsg,
      });
    }
  } finally {
    activeTasks.delete(task.id);
    // Clean up listeners after a delay to allow final events
    setTimeout(() => eventListeners.delete(task.id), 5_000);
  }
}

export async function cancelTask(taskId: string): Promise<boolean> {
  const controller = activeTasks.get(taskId);
  if (!controller) return false;

  controller.abort();
  await updateTask(taskId, { status: "cancelled" });
  emitEvent(taskId, {
    type: "cancelled",
    data: {},
    timestamp: Date.now(),
  });
  return true;
}

export async function getTaskStatus(taskId: string): Promise<TaskRow | null> {
  return getTask(taskId);
}

export async function getAllTasks(limit?: number): Promise<TaskRow[]> {
  return listTasks(limit);
}

// SSE event streaming
function emitEvent(taskId: string, event: TaskEvent): void {
  const listeners = eventListeners.get(taskId);
  if (listeners) {
    for (const listener of listeners) {
      listener(event);
    }
  }
}

export function subscribeToTask(
  taskId: string,
  listener: (event: TaskEvent) => void,
): () => void {
  if (!eventListeners.has(taskId)) {
    eventListeners.set(taskId, new Set());
  }
  eventListeners.get(taskId)!.add(listener);

  return () => {
    eventListeners.get(taskId)?.delete(listener);
  };
}
