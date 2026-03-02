import { Hono } from "hono";
import { readFile, readdir, stat } from "fs/promises";
import path from "path";

const CLAUDE_PROJECTS_DIR = "/root/.claude/projects";

interface TraceToolCall {
  id: string;
  name: string;
  inputPreview: string;
  outputPreview: string;
  input: any;
}

interface TraceTurn {
  index: number;
  role: "user" | "assistant" | "system";
  content: string;
  fullContent: string;
  toolCalls: TraceToolCall[];
  tokens: { input: number; output: number } | null;
  timestamp?: string;
}

interface TraceResult {
  id: string;
  turns: TraceTurn[];
  totalTokens: { input: number; output: number };
  filesAccessed: string[];
  toolUsage: { name: string; count: number }[];
  turnCount: number;
}

function extractText(content: any): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter((b: any) => b.type === "text")
    .map((b: any) => b.text || "")
    .join("\n");
}

function summarizeInput(input: any): string {
  if (!input) return "";
  if (typeof input === "string") return input.slice(0, 200);
  // For common tool inputs, produce a useful summary
  if (input.file_path) return input.file_path;
  if (input.command) return input.command;
  if (input.pattern) return `pattern: ${input.pattern}`;
  if (input.query) return input.query;
  if (input.prompt) return input.prompt;
  return JSON.stringify(input).slice(0, 200);
}

const FILE_TOOLS = new Set(["Read", "Write", "Edit", "Glob"]);

const app = new Hono();

app.get("/:sessionId", async (c) => {
  const sessionId = c.req.param("sessionId");

  // Validate UUID format
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(
      sessionId
    )
  ) {
    return c.json({ error: "Invalid session ID format" }, 400);
  }

  // Search all project dirs for this session file
  let filePath: string | null = null;
  try {
    const projectDirs = await readdir(CLAUDE_PROJECTS_DIR);
    for (const dir of projectDirs) {
      const candidate = path.join(CLAUDE_PROJECTS_DIR, dir, `${sessionId}.jsonl`);
      try {
        await stat(candidate);
        filePath = candidate;
        break;
      } catch {
        continue;
      }
    }
  } catch {
    return c.json({ error: "Could not read projects directory" }, 500);
  }

  if (!filePath) {
    return c.json({ error: "Session not found" }, 404);
  }

  // Parse the .jsonl file
  const raw = await readFile(filePath, "utf-8");
  const lines = raw.split("\n").filter((l) => l.trim());

  // Collect parsed messages in order
  const messages: any[] = [];
  for (const line of lines) {
    try {
      const obj = JSON.parse(line);
      messages.push(obj);
    } catch {
      // skip malformed lines
    }
  }

  // Build a map of tool_use_id -> result content from user messages containing tool_result blocks
  const toolResults = new Map<string, string>();
  for (const msg of messages) {
    if (msg.type !== "user") continue;
    const content = msg.message?.content;
    if (!Array.isArray(content)) continue;
    for (const block of content) {
      if (block.type === "tool_result" && block.tool_use_id) {
        const resultContent = typeof block.content === "string"
          ? block.content
          : Array.isArray(block.content)
            ? block.content
                .filter((b: any) => b.type === "text")
                .map((b: any) => b.text || "")
                .join("\n")
            : "";
        toolResults.set(block.tool_use_id, resultContent);
      }
    }
  }

  // Build turns: group user messages with their following assistant messages
  const turns: TraceTurn[] = [];
  const totalTokens = { input: 0, output: 0 };
  const filesSet = new Set<string>();
  const toolCounts = new Map<string, number>();
  let turnIndex = 0;

  for (const msg of messages) {
    if (msg.type === "user") {
      const content = msg.message?.content;
      // Skip user messages that are purely tool_result (they belong to the previous turn)
      if (Array.isArray(content)) {
        const hasText = content.some(
          (b: any) => b.type === "text" && b.text && !b.text.startsWith("[Request")
        );
        if (!hasText) continue;
      }

      const text = extractText(content);
      if (!text) continue;

      turns.push({
        index: turnIndex++,
        role: "user",
        content: text.slice(0, 500),
        fullContent: text,
        toolCalls: [],
        tokens: null,
        timestamp: msg.timestamp,
      });
    } else if (msg.type === "assistant") {
      const content = msg.message?.content;
      const text = extractText(content);
      const usage = msg.message?.usage;

      // Extract tool_use blocks
      const toolCalls: TraceToolCall[] = [];
      if (Array.isArray(content)) {
        for (const block of content) {
          if (block.type === "tool_use") {
            const name = block.name || "unknown";
            toolCounts.set(name, (toolCounts.get(name) || 0) + 1);

            // Collect files from file-related tools
            if (FILE_TOOLS.has(name) && block.input?.file_path) {
              filesSet.add(block.input.file_path);
            }

            const resultText = toolResults.get(block.id) || "";

            toolCalls.push({
              id: block.id,
              name,
              inputPreview: summarizeInput(block.input).slice(0, 200),
              outputPreview: resultText.slice(0, 200),
              input: block.input,
            });
          }
        }
      }

      // Accumulate tokens
      let turnTokens: { input: number; output: number } | null = null;
      if (usage) {
        const inp =
          (usage.input_tokens || 0) +
          (usage.cache_creation_input_tokens || 0) +
          (usage.cache_read_input_tokens || 0);
        const out = usage.output_tokens || 0;
        turnTokens = { input: inp, output: out };
        totalTokens.input += inp;
        totalTokens.output += out;
      }

      turns.push({
        index: turnIndex++,
        role: "assistant",
        content: text.slice(0, 500),
        fullContent: text,
        toolCalls,
        tokens: turnTokens,
        timestamp: msg.timestamp,
      });
    } else if (msg.type === "system") {
      turns.push({
        index: turnIndex++,
        role: "system",
        content: msg.subtype || "system",
        fullContent: msg.subtype || "system",
        toolCalls: [],
        tokens: null,
        timestamp: msg.timestamp,
      });
    }
  }

  // Build tool usage summary sorted by count desc
  const toolUsage = Array.from(toolCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  const result: TraceResult = {
    id: sessionId,
    turns,
    totalTokens,
    filesAccessed: Array.from(filesSet).sort(),
    toolUsage,
    turnCount: turns.length,
  };

  return c.json(result);
});

export default app;
