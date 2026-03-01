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

// Project entry from the server registry
export interface ProjectEntry {
  name: string;
  cwd: string;
  color: string;
  description?: string;
}
