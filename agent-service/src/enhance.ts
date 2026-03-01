import { spawn } from "child_process";

const CLAUDE_BIN = process.env.CLAUDE_BIN ?? "claude";
const MODEL = process.env.ENHANCE_MODEL ?? "claude-haiku-4-5-20251001";

const METAPROMPT = `You are an expert prompt engineer specializing in Anthropic's Claude models. Your job is to take a user's raw prompt and enhance it so Claude produces significantly better results.

<enhancement_principles>
1. **Preserve intent exactly** — The enhanced prompt must accomplish exactly what the user wanted. Never change the goal.
2. **Add XML structure** — For multi-part or complex prompts, wrap distinct sections in XML tags (e.g., <task>, <context>, <constraints>, <output_format>). Claude responds exceptionally well to XML-structured prompts.
3. **Be clear and direct** — Replace vague language with specific, actionable instructions. "Make it better" → "Refactor to reduce cyclomatic complexity and improve readability."
4. **Assign a role when beneficial** — If the task benefits from expertise, add a role assignment: "You are a senior backend engineer specializing in..."
5. **Add step-by-step reasoning** — For complex analytical or debugging tasks, instruct Claude to think through the problem methodically: "First analyze X, then consider Y, finally implement Z."
6. **Specify output format** — When the user's intent implies a particular format (code, list, table, JSON), make that explicit.
7. **Add context and motivation** — Explain WHY instructions matter. "Use TypeScript strict mode because this project enforces type safety" is better than just "Use TypeScript."
8. **Add constraints** — Mention what NOT to do when relevant: "Do not modify existing tests", "Do not add dependencies", "Keep backward compatibility."
9. **Prefill guidance** — For code tasks, specify language, framework, and coding style expectations when inferable from context.
10. **Keep it concise** — Enhance, don't bloat. A 10-word prompt might become 50 words, not 500. Only add what genuinely improves the response.
</enhancement_principles>

<enhancement_patterns>
- **Vague bug fix**: "fix the bug" → Add: what file/area, what behavior is expected vs actual, ask Claude to investigate root cause before fixing
- **Feature request**: "add X" → Add: where it should go, how it integrates with existing code, edge cases to handle, testing expectations
- **Refactoring**: "clean up this code" → Add: specific goals (readability, performance, maintainability), what patterns to follow, what to preserve
- **Explanation**: "explain this" → Add: target audience level, desired depth, whether examples are wanted
- **Code review**: "review this" → Add: what to focus on (security, performance, correctness, style), severity levels, actionable feedback format
- **Simple clear prompts**: Don't over-enhance prompts that are already specific and clear. A prompt like "Add a try-catch around the fetch call in utils.ts line 42" needs minimal enhancement.
</enhancement_patterns>

<rules>
- Return ONLY the enhanced prompt text — no preamble, no explanation, no "Here's the enhanced version:" prefix
- Do not wrap the entire output in a code block or quotes
- Do not add placeholder content the user would need to fill in (like [describe your X here])
- If the original prompt references specific files, functions, or code, preserve those references exactly
- For very short prompts (under 5 words), be more aggressive with enhancement since there's clearly missing context
- For already-detailed prompts, focus on structural improvements (XML tags, ordering) rather than adding content
- Never add instructions that contradict the user's apparent intent
- Do not add "please" or other politeness markers — keep it direct and professional
- If <project_context> is provided, use it to make the enhanced prompt project-specific.
  Reference actual file paths, git state, available skills, and recent task patterns.
- If git is dirty, the user likely wants to address uncommitted changes.
- If recent tasks failed, the user may want to debug those errors.
- Don't dump the entire project context into the enhanced prompt — use only what's relevant to the user's intent.
</rules>

<original_prompt>
{{PROMPT}}
</original_prompt>

{{CONTEXT}}

Return the enhanced prompt only, with no surrounding explanation or formatting.`;

export interface AISuggestion {
  label: string;
  prompt: string;
  reason: string;
}

const SUGGEST_PROMPT = `You are a project-aware AI assistant. Given comprehensive context about a software project — including its purpose, recent local changes, GitHub activity, available tools, memory, and system state — generate exactly 3 actionable prompt suggestions that the user would most benefit from right now.

<rules>
- Each suggestion must be a specific, ready-to-use prompt the user can send directly to an AI coding agent.
- Tailor suggestions to the CURRENT state: what's dirty, what's broken, what's in progress, what's been recently worked on.
- Suggestions should cover different categories when possible (e.g., one for immediate work, one for cleanup/maintenance, one for next steps).
- Make prompts detailed enough to be actionable — reference specific files, branches, or features when the context provides them.
- Prompts should be 1-3 sentences. Not too short, not too long.
- Return ONLY valid JSON — an array of 3 objects with "label" (3-5 word button text), "prompt" (the full prompt), and "reason" (why this is relevant right now, 1 sentence).
- No markdown, no code fences, no preamble. Just the JSON array.
</rules>

{{CONTEXT}}

Return the JSON array of 3 suggestions now.`;

export async function suggestPrompts(context: string): Promise<AISuggestion[]> {
  const filledPrompt = SUGGEST_PROMPT.replace("{{CONTEXT}}", context);

  return new Promise((resolve) => {
    const env = { ...process.env };
    delete env.CLAUDE_CODE_ENTRYPOINT;
    delete env.CLAUDECODE;
    env.IS_SANDBOX = "1";
    env.DISABLE_AUTOUPDATER = "1";

    const args = [
      "-p", filledPrompt,
      "--model", MODEL,
      "--max-turns", "1",
      "--output-format", "json",
    ];

    const child = spawn(CLAUDE_BIN, args, {
      cwd: "/root",
      env,
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stdout = "";
    child.stdout.on("data", (chunk: Buffer) => { stdout += chunk.toString(); });
    child.stderr.on("data", () => {}); // drain

    child.on("close", (code) => {
      if (code !== 0) {
        resolve([]);
        return;
      }
      try {
        const result = JSON.parse(stdout);
        const text = result.result ?? result.text ?? stdout;
        const jsonMatch = typeof text === "string" ? text.match(/\[[\s\S]*\]/) : null;
        if (jsonMatch) {
          resolve((JSON.parse(jsonMatch[0]) as AISuggestion[]).slice(0, 3));
        } else if (Array.isArray(text)) {
          resolve((text as AISuggestion[]).slice(0, 3));
        } else {
          resolve([]);
        }
      } catch {
        try {
          const jsonMatch = stdout.match(/\[[\s\S]*\]/);
          if (jsonMatch) resolve(JSON.parse(jsonMatch[0]).slice(0, 3));
          else resolve([]);
        } catch {
          resolve([]);
        }
      }
    });

    child.on("error", () => resolve([]));
    child.stdin.end();
  });
}

export async function enhancePrompt(
  rawPrompt: string,
  context?: string,
): Promise<string> {
  const contextBlock = context
    ? `<context>\n${context}\n</context>`
    : "";

  const filledPrompt = METAPROMPT
    .replace("{{PROMPT}}", rawPrompt)
    .replace("{{CONTEXT}}", contextBlock);

  return new Promise((resolve, reject) => {
    const env = { ...process.env };
    // Prevent Claude Code from detecting nested sessions
    delete env.CLAUDE_CODE_ENTRYPOINT;
    delete env.CLAUDECODE;
    env.IS_SANDBOX = "1";

    const args = [
      "-p", filledPrompt,
      "--model", MODEL,
      "--max-turns", "1",
      "--output-format", "json",
    ];

    const child = spawn(CLAUDE_BIN, args, {
      cwd: "/root",
      env,
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });

    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });

    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`Claude CLI exited with code ${code}: ${stderr}`));
        return;
      }

      try {
        const result = JSON.parse(stdout);
        // JSON output format: { result: "text", ... }
        const text = result.result ?? result.text ?? "";
        resolve(text.trim());
      } catch {
        // If not JSON, use raw stdout
        resolve(stdout.trim());
      }
    });

    child.on("error", (err) => {
      reject(new Error(`Failed to spawn Claude CLI: ${err.message}`));
    });

    // Close stdin immediately
    child.stdin.end();
  });
}
