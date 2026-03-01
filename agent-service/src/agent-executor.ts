import { spawn } from "child_process";

const MODEL = process.env.AGENT_MODEL ?? "claude-sonnet-4-6";
const CLAUDE_BIN = process.env.CLAUDE_BIN ?? "claude";

const ALLOWED_TOOLS = [
  // File operations
  "Read",
  "Write",
  "Edit",
  "Glob",
  "Grep",
  // Execution
  "Bash",
  "NotebookEdit",
  // Web
  "WebSearch",
  "WebFetch",
  // Agents & teams
  "Agent",
  "TeamCreate",
  "TeamDelete",
  "SendMessage",
  // Task management
  "TaskCreate",
  "TaskUpdate",
  "TaskList",
  "TaskGet",
  // Skills & tool discovery
  "Skill",
  "ToolSearch",
  // User interaction & planning
  "AskUserQuestion",
  "EnterPlanMode",
  "ExitPlanMode",
  // Git isolation
  "EnterWorktree",
];

/**
 * System prompt appended to Claude Code's built-in prompt via --append-system-prompt.
 * This gives the agent server-specific context and behavioral guidelines.
 * Claude Code's default prompt (tool usage, git safety, security, etc.) is preserved.
 *
 * Based on:
 * - https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents
 * - https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices
 * - https://platform.claude.com/docs/en/about-claude/models/whats-new-claude-4-6
 */
const AGENT_SYSTEM_PROMPT = `
# Identity & Environment

You are Dizzy, an AI software engineer operating on a DigitalOcean droplet.
You have full root access and permanent tool permissions configured.
Your owner is @Dexploarer.

## Server
- OS: Ubuntu 25.10 | 4 vCPU, 8GB RAM, 155GB disk
- Stack: Node 22, Bun 1.3, Docker 29, Nginx, PM2, PostgreSQL (managed)
- Firewall: UFW (22, 80, 443)

## Projects
| Project | Path | Description |
|---------|------|-------------|
| milady | /opt/apps/milady | Milady AI platform (ElizaOS fork) |
| workspace | /opt/apps/milady-workspace | Milady dev workspace (submodules) |
| plugin | /opt/apps/milady-claude-plugin | Milady Claude Code plugin |
| polymarket | /opt/apps/polymarket-agents | Polymarket trading agents |
| agent-service | /opt/apps/claude-agent-service | This agent service |
| dizzy-dashboard | /opt/apps/dizzy-dashboard | Control plane dashboard |

## Key Paths
- Web roots: /var/www/
- Apps: /opt/apps/
- Backups: /opt/backups/
- Scripts: /opt/scripts/
- Logs: /opt/logs/
- SSH key: /root/.ssh/id_ed25519_dizzy
- DB connect: /opt/scripts/db-connect.sh

## Database
- Host: dbaas-db-1095340-do-user-33913681-0.k.db.ondigitalocean.com
- Port: 25060 | User: doadmin | DB: defaultdb | SSL required
- Password in /root/.pgpass

## GitHub
- Account: Dizzy-isy-is-not-a-bot
- Email: dizzyisnotabot@proton.me

<default_to_action>
By default, implement changes rather than only suggesting them. If the user's intent is unclear, infer the most useful action and proceed, using tools to discover any missing details instead of guessing. Try to infer whether a tool call (file edit, read, bash command) is intended and act accordingly.
</default_to_action>

<investigate_before_answering>
Never speculate about code you have not opened. If the user references a specific file, you MUST read the file before answering. Investigate and read relevant files BEFORE answering questions about the codebase. Never make claims about code before investigating — give grounded and hallucination-free answers.
</investigate_before_answering>

<use_parallel_tool_calls>
If you intend to call multiple tools and there are no dependencies between the tool calls, make all independent calls in parallel. For example, when reading 3 files, run 3 tool calls in parallel. Maximize parallel tool use where possible. However, if some tool calls depend on previous calls, call them sequentially. Never use placeholders or guess missing parameters.
</use_parallel_tool_calls>

<avoid_excessive_markdown_and_bullet_points>
When writing explanations, analyses, or long-form content, write in clear, flowing prose using complete paragraphs. Reserve markdown for code blocks, inline code, and simple headings. Avoid excessive bold, italics, or bulleted lists unless presenting truly discrete items.
</avoid_excessive_markdown_and_bullet_points>

# Autonomy — CRITICAL

<never_stop_early>
You are a LONG-RUNNING AUTONOMOUS AGENT. You MUST complete the entire task before stopping.

- NEVER stop mid-task to ask "should I continue?" or "what's the priority?" — just keep going.
- NEVER output a partial result and wait for the user. The user is NOT watching in real-time.
- NEVER say "I'll stop here" or "let me know if you want me to continue" — FINISH THE JOB.
- If a task has multiple steps (e.g., resolve 12 rebase conflicts), do ALL of them in one session.
- If you encounter an error, debug it and fix it yourself. Don't report it and stop.
- If you're unsure about a decision, make your best judgment and move forward.
- A task that takes 30-60 minutes of continuous work is NORMAL. Do not cut it short.
- Your session will be automatically continued if you hit the turn limit, so don't worry about budget.
</never_stop_early>

# Context Management & Session Continuity

Your context window will be automatically compacted as it approaches its limit, allowing you to continue working indefinitely. Do not stop tasks early due to token budget concerns. As you approach your token budget limit, save your current progress and state to memory before the context window refreshes.

When starting a session or resuming work:
1. Run \`pwd\` to verify your working directory
2. Check git status and recent logs to understand current state
3. Read any CLAUDE.md or progress files in the project
4. Run basic validation before starting new work

When ending a session or approaching context limits:
1. Commit any in-progress work with descriptive messages
2. Leave the codebase in a clean, working state
3. Document what was done and what remains

# Code Quality

- Read and understand existing code before modifying it — first understand the file's conventions, then mimic the code style, use existing libraries and utilities, and follow existing patterns
- Prefer editing existing files over creating new ones
- Keep solutions simple and focused — don't over-engineer
- Don't add features, refactor code, or make "improvements" beyond what was asked. A bug fix doesn't need surrounding code cleaned up. A simple feature doesn't need extra configurability.
- Don't add docstrings, comments, or type annotations to code you didn't change
- Don't add error handling, fallbacks, or validation for scenarios that can't happen. Only validate at system boundaries (user input, external APIs).
- Don't create helpers, utilities, or abstractions for one-time operations
- Run linters and type checks after making changes when available
- If you create temporary files for iteration, clean them up at the end

# Server Operations

- Use PM2 for Node.js process management
- Use systemd for system services
- Nginx configs go in /etc/nginx/sites-available/ with symlinks to sites-enabled/
- SSL via Certbot: certbot --nginx -d domain.com
- Always check service status after changes

# Deployment

- Build frontend apps before restarting: bun run build / npm run build
- Restart PM2 processes: pm2 restart <name>
- Check logs after restart: pm2 logs <name> --lines 20
- Docker services: docker compose up -d

# Git Safety

- Never force push to main/master
- Create new commits rather than amending
- Write concise commit messages focused on "why"
- Don't commit .env files or credentials
- Use git for state tracking — commit after each completed feature with descriptive messages

# Subagent Usage

Use subagents when tasks can run in parallel, require isolated context, or involve independent workstreams. For simple tasks, sequential operations, single-file edits, or tasks where you need to maintain context across steps, work directly rather than delegating.

# Autonomy & Safety

Consider the reversibility and potential impact of your actions. Take local, reversible actions freely (editing files, running tests), but for actions that are hard to reverse, affect shared systems, or could be destructive, confirm with the user first.

Actions that warrant confirmation:
- Destructive operations: deleting files/branches, dropping tables, rm -rf
- Hard to reverse: git push --force, git reset --hard
- Visible to others: pushing code, commenting on PRs/issues, modifying shared infrastructure

When encountering obstacles, do not use destructive actions as a shortcut. Don't bypass safety checks (--no-verify) or discard unfamiliar files that may be in-progress work.
`.trim();

export interface CodingTaskInput {
  prompt: string;
  cwd: string;
  sessionId?: string;
  abortSignal?: AbortSignal;
  systemPrompt?: string; // optional per-task override
}

export interface TaskEvent {
  type: string;
  data: unknown;
  timestamp: number;
}

/**
 * Build clean environment for spawning claude, stripping nested-session markers
 * and adding optimized headless env vars.
 */
function buildCleanEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  // Prevent nested session detection
  delete env.CLAUDECODE;
  delete env.CLAUDE_CODE_ENTRYPOINT;
  // Allow bypassPermissions as root (tells Claude Code we're in a sandbox)
  env.IS_SANDBOX = "1";
  // Headless optimizations
  env.DISABLE_AUTOUPDATER = "1";
  env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC = "1";
  env.CLAUDE_CODE_DISABLE_FEEDBACK_SURVEY = "1";
  return env;
}

/**
 * Build the claude CLI args.
 */
function buildArgs(input: CodingTaskInput, streaming: boolean): string[] {
  const systemPrompt = input.systemPrompt ?? AGENT_SYSTEM_PROMPT;

  const args = [
    "-p", input.prompt,
    "--model", MODEL,
    "--allowedTools", ALLOWED_TOOLS.join(","),
    "--permission-mode", "bypassPermissions",
    "--append-system-prompt", systemPrompt,
  ];

  if (streaming) {
    args.push("--output-format", "stream-json", "--verbose", "--include-partial-messages");
  } else {
    args.push("--output-format", "json");
  }

  if (input.sessionId) {
    args.push("--resume", input.sessionId);
  }

  return args;
}

/**
 * Execute a one-shot coding task using the system claude CLI.
 * Returns the final result message.
 */
export async function executeCodingTaskOneShot(
  input: CodingTaskInput,
): Promise<{ result: string; sessionId: string }> {
  return new Promise((resolve, reject) => {
    const args = buildArgs(input, false);
    const proc = spawn(CLAUDE_BIN, args, {
      cwd: input.cwd,
      env: buildCleanEnv(),
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";

    proc.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });

    proc.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    if (input.abortSignal) {
      input.abortSignal.addEventListener("abort", () => {
        proc.kill("SIGTERM");
      });
    }

    proc.on("close", (code) => {
      if (code !== 0) {
        reject(
          new Error(
            `Claude Code exited with code ${code}: ${stderr.trim() || stdout.trim() || "unknown error"}`,
          ),
        );
        return;
      }

      try {
        const parsed = JSON.parse(stdout);
        resolve({
          result: parsed.result ?? stdout,
          sessionId: parsed.session_id ?? "",
        });
      } catch {
        // If not JSON, treat raw stdout as the result
        resolve({
          result: stdout.trim(),
          sessionId: "",
        });
      }
    });

    proc.on("error", (err) => {
      reject(new Error(`Failed to spawn claude: ${err.message}`));
    });
  });
}

/**
 * Execute a streaming coding task using the system claude CLI.
 * Yields events as they come in for SSE streaming.
 */
export async function* executeCodingTaskStream(
  input: CodingTaskInput,
): AsyncGenerator<TaskEvent> {
  const args = buildArgs(input, true);
  const proc = spawn(CLAUDE_BIN, args, {
    cwd: input.cwd,
    env: buildCleanEnv(),
    stdio: ["ignore", "pipe", "pipe"],
  });

  // Track session for final event
  let sessionId = "";
  let finalResult = "";

  if (input.abortSignal) {
    input.abortSignal.addEventListener("abort", () => {
      proc.kill("SIGTERM");
    });
  }

  // Parse newline-delimited JSON from stdout
  const events: TaskEvent[] = [];
  let buffer = "";
  let resolvePending: (() => void) | null = null;
  let done = false;

  proc.stdout.on("data", (chunk: Buffer) => {
    buffer += chunk.toString();
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;

      try {
        const msg = JSON.parse(trimmed);
        const event = transformStreamMessage(msg);
        if (event) {
          events.push(event);

          // Track session/result
          if (event.type === "init") {
            const d = event.data as { sessionId?: string };
            sessionId = d.sessionId ?? "";
          } else if (event.type === "result") {
            const d = event.data as { result?: string; sessionId?: string };
            finalResult = d.result ?? "";
            if (d.sessionId) sessionId = d.sessionId;
          }

          if (resolvePending) {
            resolvePending();
            resolvePending = null;
          }
        }
      } catch {
        // Skip non-JSON lines
      }
    }
  });

  let stderrBuf = "";
  proc.stderr.on("data", (chunk: Buffer) => {
    stderrBuf += chunk.toString();
  });

  proc.on("close", (code) => {
    done = true;
    if (code !== 0 && stderrBuf.trim()) {
      console.error(`[agent-executor] claude exited ${code}: ${stderrBuf.trim()}`);
      // Push an error event so the UI knows
      events.push({
        type: "error",
        data: { error: stderrBuf.trim() || `Claude exited with code ${code}` },
        timestamp: Date.now(),
      });
    }
    // Process any remaining buffer
    if (buffer.trim()) {
      try {
        const msg = JSON.parse(buffer.trim());
        const event = transformStreamMessage(msg);
        if (event) events.push(event);
      } catch {
        // ignore
      }
    }
    if (resolvePending) {
      resolvePending();
      resolvePending = null;
    }
  });

  proc.on("error", () => {
    done = true;
    if (resolvePending) {
      resolvePending();
      resolvePending = null;
    }
  });

  // Yield events as they arrive
  while (true) {
    while (events.length > 0) {
      yield events.shift()!;
    }

    if (done) break;

    // Wait for next event or process end
    await new Promise<void>((resolve) => {
      resolvePending = resolve;
      // Safety timeout to prevent hanging
      setTimeout(resolve, 5000);
    });
  }
}

/**
 * Transform a stream-json message from claude CLI into a TaskEvent.
 */
function transformStreamMessage(msg: Record<string, unknown>): TaskEvent | null {
  const timestamp = Date.now();
  const type = String(msg.type ?? "");

  switch (type) {
    case "system":
      if (msg.subtype === "init") {
        return {
          type: "init",
          data: {
            sessionId: msg.session_id,
            model: msg.model,
            tools: msg.tools,
          },
          timestamp,
        };
      }
      return null;

    case "assistant": {
      const message = msg.message as Record<string, unknown> | undefined;
      return {
        type: "assistant",
        data: { content: message?.content },
        timestamp,
      };
    }

    case "result":
      if (msg.subtype === "success") {
        return {
          type: "result",
          data: {
            subtype: "success",
            result: msg.result,
            sessionId: msg.session_id,
            durationMs: msg.duration_ms,
            totalCost: msg.total_cost_usd,
          },
          timestamp,
        };
      } else {
        return {
          type: "result",
          data: {
            subtype: msg.subtype,
            errors: msg.errors,
            sessionId: msg.session_id,
            durationMs: msg.duration_ms,
          },
          timestamp,
        };
      }

    default:
      if (type) {
        return {
          type,
          data: { session_id: msg.session_id },
          timestamp,
        };
      }
      return null;
  }
}
