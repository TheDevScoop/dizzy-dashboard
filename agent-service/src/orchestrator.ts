import Anthropic from "@anthropic-ai/sdk";
import type {
  MessageParam,
  Tool,
  ToolResultBlockParam,
  ToolUseBlock,
} from "@anthropic-ai/sdk/resources/messages.js";
import { getPool } from "./db.js";

const client = new Anthropic();
const MODEL = process.env.ORCHESTRATOR_MODEL ?? "claude-sonnet-4-6";

const TOOLS: Tool[] = [
  {
    name: "decompose_task",
    description:
      "Break a complex task into smaller sub-tasks with dependencies. Returns the task plan.",
    input_schema: {
      type: "object" as const,
      properties: {
        tasks: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string" },
              title: { type: "string" },
              description: { type: "string" },
              type: {
                type: "string",
                enum: ["coding", "deploy", "analyze", "research"],
              },
              depends_on: {
                type: "array",
                items: { type: "string" },
              },
            },
            required: ["id", "title", "type"],
          },
        },
      },
      required: ["tasks"],
    },
  },
  {
    name: "query_db",
    description:
      "Execute a read-only SQL query against the PostgreSQL database. Only SELECT queries allowed.",
    input_schema: {
      type: "object" as const,
      properties: {
        query: { type: "string", description: "SELECT SQL query" },
      },
      required: ["query"],
    },
  },
  {
    name: "check_task_status",
    description: "Check the status of an agent task by ID.",
    input_schema: {
      type: "object" as const,
      properties: {
        task_id: { type: "string" },
      },
      required: ["task_id"],
    },
  },
  {
    name: "call_api",
    description: "Make an HTTP request to an external API.",
    input_schema: {
      type: "object" as const,
      properties: {
        url: { type: "string" },
        method: {
          type: "string",
          enum: ["GET", "POST", "PUT", "DELETE"],
        },
        headers: { type: "object" },
        body: { type: "string" },
      },
      required: ["url", "method"],
    },
  },
];

interface OrchestrateResult {
  response: string;
  toolCalls: Array<{ name: string; input: unknown; output: unknown }>;
}

export async function orchestrate(
  prompt: string,
  context?: string,
): Promise<OrchestrateResult> {
  const messages: MessageParam[] = [];
  const toolCalls: OrchestrateResult["toolCalls"] = [];

  const systemPrompt = [
    "You are an orchestration agent. You plan, reason, and coordinate tasks.",
    "You do NOT have file system access. Use the provided tools for data access and task decomposition.",
    "Be concise and actionable in your responses.",
    context ? `\nContext:\n${context}` : "",
  ].join("\n");

  messages.push({ role: "user", content: prompt });

  // Tool-use loop
  for (let turn = 0; turn < 10; turn++) {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 4096,
      system: systemPrompt,
      tools: TOOLS,
      messages,
    });

    // Collect text and tool_use blocks
    const textParts: string[] = [];
    const toolUses: ToolUseBlock[] = [];

    for (const block of response.content) {
      if (block.type === "text") {
        textParts.push(block.text);
      } else if (block.type === "tool_use") {
        toolUses.push(block);
      }
    }

    // If no tool calls, we're done
    if (toolUses.length === 0 || response.stop_reason === "end_turn") {
      return { response: textParts.join("\n"), toolCalls };
    }

    // Add assistant message
    messages.push({ role: "assistant", content: response.content });

    // Execute tools and add results
    const toolResults: ToolResultBlockParam[] = [];
    for (const tu of toolUses) {
      const output = await executeOrchestratorTool(
        tu.name,
        tu.input as Record<string, unknown>,
      );
      toolCalls.push({ name: tu.name, input: tu.input, output });
      toolResults.push({
        type: "tool_result",
        tool_use_id: tu.id,
        content: JSON.stringify(output),
      });
    }

    messages.push({ role: "user", content: toolResults });
  }

  return {
    response: "Orchestration reached maximum turns",
    toolCalls,
  };
}

async function executeOrchestratorTool(
  name: string,
  input: Record<string, unknown>,
): Promise<unknown> {
  switch (name) {
    case "decompose_task":
      return { plan: input.tasks, status: "planned" };

    case "query_db": {
      const sql = String(input.query ?? "");
      if (!sql.trim().toUpperCase().startsWith("SELECT")) {
        return { error: "Only SELECT queries are allowed" };
      }
      try {
        const db = getPool();
        const { rows } = await db.query(sql);
        return { rows: rows.slice(0, 100) };
      } catch (err) {
        return {
          error: err instanceof Error ? err.message : "Query failed",
        };
      }
    }

    case "check_task_status": {
      const db = getPool();
      const { rows } = await db.query(
        "SELECT id, type, status, created_at, updated_at FROM agent_tasks WHERE id = $1",
        [input.task_id],
      );
      return rows[0] ?? { error: "Task not found" };
    }

    case "call_api": {
      try {
        const resp = await fetch(String(input.url), {
          method: String(input.method ?? "GET"),
          headers: (input.headers as Record<string, string>) ?? {},
          body: input.body ? String(input.body) : undefined,
        });
        const text = await resp.text();
        return {
          status: resp.status,
          body: text.slice(0, 5000),
        };
      } catch (err) {
        return {
          error: err instanceof Error ? err.message : "API call failed",
        };
      }
    }

    default:
      return { error: `Unknown tool: ${name}` };
  }
}
