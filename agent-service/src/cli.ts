#!/usr/bin/env node

const BASE = process.env.AGENT_SERVICE_URL ?? "http://localhost:3100";

// ANSI colors
const c = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  magenta: "\x1b[35m",
  cyan: "\x1b[36m",
  gray: "\x1b[90m",
};

function statusColor(status: string): string {
  switch (status) {
    case "completed": return c.green;
    case "running": return c.blue;
    case "queued": return c.gray;
    case "failed": return c.red;
    case "cancelled": return c.yellow;
    default: return c.reset;
  }
}

function typeColor(type: string): string {
  switch (type) {
    case "coding": return c.cyan;
    case "deploy": return c.magenta;
    case "analyze": case "orchestrate": return c.green;
    default: return c.reset;
  }
}

function getFlag(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx === -1 || idx + 1 >= args.length) return undefined;
  return args[idx + 1];
}

function printUsage(): void {
  console.log(`${c.bold}Claude Agent Service CLI${c.reset}

${c.cyan}Usage:${c.reset}
  agent <command> [options]

${c.cyan}Commands:${c.reset}
  submit   Submit a new task
  status   Get task status by ID
  stream   Stream task output (SSE)
  list     List recent tasks
  cancel   Cancel a running task
  health   Check service health

${c.cyan}Submit options:${c.reset}
  --type <type>      Task type: coding, deploy, analyze, orchestrate (default: coding)
  --prompt <text>    Task prompt (or pass as positional args)
  --cwd <path>       Working directory (default: /opt/apps)
  --stream           Stream output after submitting
  --callback <url>   Callback URL for results

${c.cyan}Examples:${c.reset}
  agent submit --prompt "Create a hello world script" --cwd /tmp
  agent submit --type deploy --prompt "Deploy the app to production"
  agent list
  agent stream <task-id>
  agent cancel <task-id>

${c.cyan}Environment:${c.reset}
  AGENT_SERVICE_URL   Service URL (default: http://localhost:3100)`);
}

async function apiGet(path: string): Promise<unknown> {
  const resp = await fetch(`${BASE}${path}`);
  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`HTTP ${resp.status}: ${body}`);
  }
  return resp.json();
}

async function apiPost(path: string, body: unknown): Promise<unknown> {
  const resp = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`HTTP ${resp.status}: ${text}`);
  }
  return resp.json();
}

async function cmdHealth(): Promise<void> {
  const data = (await apiGet("/health")) as { ok: boolean; uptime: number };
  console.log(`${c.green}Service online${c.reset} — uptime: ${Math.floor(data.uptime)}s`);
}

async function cmdList(): Promise<void> {
  const tasks = (await apiGet("/tasks?limit=30")) as Array<{
    id: string; type: string; status: string; prompt: string; created_at: string;
  }>;

  if (!tasks.length) {
    console.log(`${c.dim}No tasks found${c.reset}`);
    return;
  }

  console.log(`${c.bold}${"ID".padEnd(10)} ${"TYPE".padEnd(12)} ${"STATUS".padEnd(12)} ${"TIME".padEnd(22)} PROMPT${c.reset}`);
  console.log(c.dim + "─".repeat(90) + c.reset);

  for (const t of tasks) {
    const id = t.id.slice(0, 8);
    const time = new Date(t.created_at).toLocaleString();
    const prompt = (t.prompt || "").slice(0, 40);
    const sc = statusColor(t.status);
    const tc = typeColor(t.type);
    console.log(
      `${c.gray}${id}${c.reset}  ${tc}${t.type.padEnd(12)}${c.reset}${sc}${t.status.padEnd(12)}${c.reset}${c.dim}${time.padEnd(22)}${c.reset}${prompt}`,
    );
  }
}

async function cmdStatus(taskId: string): Promise<void> {
  const task = (await apiGet(`/task/${taskId}`)) as {
    id: string; type: string; status: string; prompt: string;
    result: string | null; error: string | null; session_id: string | null;
    created_at: string; updated_at: string;
  };

  const sc = statusColor(task.status);
  console.log(`${c.bold}Task ${task.id}${c.reset}`);
  console.log(`  Type:    ${typeColor(task.type)}${task.type}${c.reset}`);
  console.log(`  Status:  ${sc}${task.status}${c.reset}`);
  console.log(`  Prompt:  ${task.prompt}`);
  console.log(`  Created: ${c.dim}${task.created_at}${c.reset}`);
  console.log(`  Updated: ${c.dim}${task.updated_at}${c.reset}`);
  if (task.session_id) console.log(`  Session: ${c.dim}${task.session_id}${c.reset}`);
  if (task.result) console.log(`\n${c.green}Result:${c.reset}\n${task.result}`);
  if (task.error) console.log(`\n${c.red}Error:${c.reset}\n${task.error}`);
}

async function cmdStream(taskId: string): Promise<void> {
  console.log(`${c.dim}Streaming task ${taskId.slice(0, 8)}...${c.reset}`);

  const resp = await fetch(`${BASE}/task/${taskId}/stream`);
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status}: ${await resp.text()}`);
  }

  const reader = resp.body?.getReader();
  if (!reader) throw new Error("No response body");

  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      try {
        const event = JSON.parse(line.slice(6));
        if (event.type === "result") {
          const d = event.data;
          if (d.subtype === "success") {
            console.log(`\n${c.green}[done]${c.reset} ${d.result ?? ""}`);
          } else {
            console.log(`\n${c.red}[error]${c.reset} ${JSON.stringify(d.errors ?? d)}`);
          }
        } else if (event.type === "assistant") {
          process.stdout.write(`${c.magenta}${JSON.stringify(event.data?.content ?? event.data)}${c.reset}\n`);
        } else if (event.type === "error" || event.type === "cancelled") {
          console.log(`${c.red}[${event.type}]${c.reset} ${JSON.stringify(event.data)}`);
        } else if (event.type === "init") {
          console.log(`${c.dim}[init] model=${event.data.model} session=${event.data.sessionId}${c.reset}`);
        } else if (event.type === "status") {
          console.log(`${c.dim}[status] ${JSON.stringify(event.data)}${c.reset}`);
        } else {
          console.log(`${c.dim}[${event.type}]${c.reset} ${JSON.stringify(event.data)}`);
        }
      } catch {
        // Ignore parse errors
      }
    }
  }
  console.log(`${c.dim}[stream ended]${c.reset}`);
}

async function cmdSubmit(args: string[]): Promise<void> {
  const type = getFlag(args, "--type") ?? "coding";
  const cwd = getFlag(args, "--cwd") ?? "/opt/apps";
  const callbackUrl = getFlag(args, "--callback");
  const shouldStream = args.includes("--stream");

  // Prompt: from --prompt flag or remaining positional args
  let prompt = getFlag(args, "--prompt");
  if (!prompt) {
    const skipFlags = new Set(["--type", "--cwd", "--callback", "--prompt"]);
    const positional: string[] = [];
    for (let i = 0; i < args.length; i++) {
      if (skipFlags.has(args[i])) { i++; continue; }
      if (args[i] === "--stream") continue;
      positional.push(args[i]);
    }
    prompt = positional.join(" ");
  }

  if (!prompt.trim()) {
    console.error(`${c.red}Error: prompt is required${c.reset}`);
    process.exit(1);
  }

  const result = (await apiPost("/task", {
    type,
    prompt,
    cwd,
    callbackUrl,
    stream: shouldStream,
  })) as { id: string; status: string };

  console.log(`${c.green}Task submitted${c.reset} — id: ${c.bold}${result.id}${c.reset}`);

  if (shouldStream) {
    await cmdStream(result.id);
  }
}

async function cmdCancel(taskId: string): Promise<void> {
  const result = (await apiPost(`/task/${taskId}/cancel`, {})) as { cancelled: boolean };
  if (result.cancelled) {
    console.log(`${c.yellow}Task ${taskId.slice(0, 8)} cancelled${c.reset}`);
  } else {
    console.log(`${c.dim}Task not found or not running${c.reset}`);
  }
}

async function main(): Promise<void> {
  const [,, command, ...args] = process.argv;

  if (!command || command === "--help" || command === "-h") {
    printUsage();
    return;
  }

  try {
    switch (command) {
      case "health":
        await cmdHealth();
        break;
      case "list":
      case "ls":
        await cmdList();
        break;
      case "status":
      case "get":
        if (!args[0]) { console.error(`${c.red}Error: task ID required${c.reset}`); process.exit(1); }
        await cmdStatus(args[0]);
        break;
      case "stream":
        if (!args[0]) { console.error(`${c.red}Error: task ID required${c.reset}`); process.exit(1); }
        await cmdStream(args[0]);
        break;
      case "submit":
      case "run":
        await cmdSubmit(args);
        break;
      case "cancel":
        if (!args[0]) { console.error(`${c.red}Error: task ID required${c.reset}`); process.exit(1); }
        await cmdCancel(args[0]);
        break;
      default:
        console.error(`${c.red}Unknown command: ${command}${c.reset}\n`);
        printUsage();
        process.exit(1);
    }
  } catch (err) {
    console.error(`${c.red}Error:${c.reset}`, err instanceof Error ? err.message : err);
    process.exit(1);
  }
}

main();
