import { getPool } from "./db.ts";

interface TaskRow {
  id: string;
  type: string;
  status: string;
  prompt: string;
  cwd: string;
  result: string | null;
  error: string | null;
}

interface TaskEvent {
  event_type: string;
  payload: any;
  created_at: Date;
}

export function buildRetryPrompt(
  originalTask: TaskRow,
  events: TaskEvent[],
): string {
  const toolSummary = events
    .filter((e) => e.event_type === "tool_use" || e.event_type === "progress")
    .map((e) => {
      if (e.event_type === "tool_use" && e.payload?.name) {
        const input = e.payload.input
          ? JSON.stringify(e.payload.input).slice(0, 150)
          : "";
        return `- Used tool: ${e.payload.name}${input ? ` (${input})` : ""}`;
      }
      if (e.event_type === "progress" && e.payload?.message) {
        return `- ${e.payload.message}`;
      }
      return null;
    })
    .filter(Boolean)
    .join("\n");

  const errorText =
    originalTask.error || events.find((e) => e.event_type === "error")?.payload?.error || "Unknown error";

  const sections = [
    `The following task was attempted but failed. Please try a different approach.\n`,
    `## Original Task\n${originalTask.prompt}\n`,
  ];

  if (toolSummary) {
    sections.push(`## What Was Tried\n${toolSummary}\n`);
  }

  sections.push(`## Error\n${errorText}\n`);

  sections.push(
    `## Instructions`,
    `- Do NOT repeat the exact same approach that failed above`,
    `- Analyze the error and determine the root cause`,
    `- Try an alternative strategy or fix the underlying issue first`,
    `- If the error suggests a missing dependency, file, or permission issue, address that before retrying the main task`,
  );

  return sections.join("\n");
}

export async function buildRetryPromptFromTask(taskId: string): Promise<{
  prompt: string;
  cwd: string;
  type: string;
} | null> {
  const db = getPool();

  const { rows: tasks } = await db.query<TaskRow>(
    "SELECT * FROM agent_tasks WHERE id = $1",
    [taskId],
  );
  if (!tasks[0]) return null;

  const { rows: events } = await db.query<TaskEvent>(
    "SELECT event_type, payload, created_at FROM agent_task_events WHERE task_id = $1 ORDER BY created_at",
    [taskId],
  );

  return {
    prompt: buildRetryPrompt(tasks[0], events),
    cwd: tasks[0].cwd,
    type: tasks[0].type,
  };
}
