export interface TextBlock {
  type: "text";
  text: string;
}

export interface ToolUseBlock {
  type: "tool_use";
  id: string;
  name: string;
  input: Record<string, unknown>;
}

export interface ToolResultBlock {
  type: "tool_result";
  tool_use_id: string;
  content: string;
}

export type ContentBlock = TextBlock | ToolUseBlock | ToolResultBlock;

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string | ContentBlock[];
  timestamp: number;
  taskId?: string;
}

export type TerminalStatus = "idle" | "streaming" | "error";

export interface Terminal {
  id: string;
  name: string;
  cwd: string;
  color: string;
  sessionId: string | null;
  messages: ChatMessage[];
  status: TerminalStatus;
  taskId: string | null;
  unread: boolean;
  persona?: string;
  personaPrompt?: string;
}

export interface InboxItem {
  terminalId: string;
  terminalName: string;
  color: string;
  message: string;
  timestamp: number;
}

// Project configs for new terminal creation
export const PROJECTS = [
  { name: "milady", cwd: "/opt/apps/milady", color: "var(--color-blue)" },
  { name: "workspace", cwd: "/opt/apps/milady-workspace", color: "var(--color-cyan)" },
  { name: "plugin", cwd: "/opt/apps/milady-claude-plugin", color: "var(--color-magenta)" },
  { name: "polymarket", cwd: "/opt/apps/polymarket-agents", color: "var(--color-orange)" },
  { name: "agent-service", cwd: "/opt/apps/claude-agent-service", color: "var(--color-green)" },
  { name: "control", cwd: "/root", color: "var(--color-yellow)" },
] as const;

export type ProjectName = (typeof PROJECTS)[number]["name"];
