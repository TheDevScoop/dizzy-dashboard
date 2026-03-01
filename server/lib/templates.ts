// Generation prompt templates for AI-powered creation

function projectContextBlock(projectContext?: string): string {
  if (!projectContext) return "";
  return `\n\n${projectContext}\n\nUse the project context above to make this creation project-aware — reference actual paths, conventions, and patterns from the project.\n`;
}

export function buildSkillPrompt(
  description: string,
  existingSkills: string[],
  projectContext?: string,
): string {
  return `You are creating a new Claude Code skill. Skills are markdown files (SKILL.md) stored in /root/.claude/skills/{skill-name}/SKILL.md.

A skill file uses YAML frontmatter followed by the skill's prompt content:

\`\`\`markdown
---
description: Brief description of what this skill does
trigger: When to use this skill (natural language trigger)
---

# Skill Name

Instructions for the AI when this skill is activated...
\`\`\`

EXISTING SKILLS (avoid duplicating): ${existingSkills.join(", ") || "none"}

USER REQUEST: ${description}
${projectContextBlock(projectContext)}
Create the skill by:
1. Choose a kebab-case name for the skill directory
2. Create the directory: /root/.claude/skills/{name}/
3. Write the SKILL.md file with proper frontmatter and detailed instructions
4. The skill content should be comprehensive and actionable

Use the Write tool to create the file.`;
}

export function buildHookPrompt(
  description: string,
  existingHooks: string[],
  projectContext?: string,
): string {
  return `You are creating a new Claude Code hook. Hooks are shell scripts that run on specific events.

The hook will be created in /root/.claude/plugins/marketplaces/claude-plugins-official/plugins/dizzy-custom/hooks/

You need to:
1. Create a shell script file: /root/.claude/plugins/marketplaces/claude-plugins-official/plugins/dizzy-custom/hooks/{name}.sh
2. Update the hooks.json file at the same directory to register the hook

hooks.json format:
\`\`\`json
{
  "hooks": [
    {
      "name": "hook-name",
      "event": "PreToolUse|PostToolUse|Stop|SessionStart|UserPromptSubmit",
      "description": "What this hook does",
      "command": "/path/to/script.sh"
    }
  ]
}
\`\`\`

The script should be executable (chmod +x). Available events:
- PreToolUse: Runs before a tool is used (receives tool name and input as env vars)
- PostToolUse: Runs after a tool completes
- Stop: Runs when the session ends
- SessionStart: Runs when a new session begins
- UserPromptSubmit: Runs when the user submits a prompt

EXISTING HOOKS (avoid duplicating): ${existingHooks.join(", ") || "none"}

USER REQUEST: ${description}
${projectContextBlock(projectContext)}
Create the hook script and update hooks.json. Make sure to read the existing hooks.json first if it exists, then append to it.`;
}

export function buildMcpPrompt(
  description: string,
  existingServers: string[],
  projectContext?: string,
): string {
  return `You are configuring a new MCP (Model Context Protocol) server in Claude Code.

MCP servers are configured in /root/.claude/.mcp.json. The file contains a flat object where keys are server names.

For SSE servers:
\`\`\`json
{
  "server-name": {
    "type": "sse",
    "url": "https://example.com/sse"
  }
}
\`\`\`

For stdio servers:
\`\`\`json
{
  "server-name": {
    "command": "npx",
    "args": ["-y", "package-name"],
    "env": { "API_KEY": "..." }
  }
}
\`\`\`

EXISTING SERVERS (avoid duplicating): ${existingServers.join(", ") || "none"}

USER REQUEST: ${description}
${projectContextBlock(projectContext)}
Read the current .mcp.json, add the new server configuration, and write it back. Be careful to preserve existing entries.`;
}

export function buildPersonaPrompt(
  description: string,
  existingPersonas: string[],
  projectContext?: string,
): string {
  return `You are creating a new Claude Code subagent. Subagents are markdown files with YAML frontmatter stored at /root/.claude/agents/{name}.md.

Format:
\`\`\`markdown
---
name: kebab-case-name
description: Brief description of what this agent does
model: sonnet
tools: Read, Grep, Glob, Bash, Write, Edit
maxTurns: 20
color: blue
icon: ◈
---

You are a specialized agent for...

Your capabilities include:
- ...
\`\`\`

Available frontmatter fields:
- name: kebab-case identifier
- description: what this agent does and when to use it
- model: sonnet, opus, or haiku
- tools: comma-separated list of allowed tools
- disallowedTools: tools to exclude
- maxTurns: max agentic turns (default 20)
- isolation: "worktree" for git worktree isolation
- color: blue, cyan, magenta, orange, green, yellow, red, purple
- icon: emoji character

EXISTING SUBAGENTS (avoid duplicating): ${existingPersonas.join(", ") || "none"}

USER REQUEST: ${description}
${projectContextBlock(projectContext)}
Create the subagent .md file at /root/.claude/agents/{name}.md. Make the system prompt (markdown body) detailed and specific to the agent's role.`;
}
