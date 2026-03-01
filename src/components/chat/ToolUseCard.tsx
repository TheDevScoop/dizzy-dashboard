import { useState } from "react";
import type { ToolUseBlock } from "./types.ts";

const TOOL_COLORS: Record<string, { bg: string; text: string; icon: string }> = {
  Read: { bg: "bg-blue/15", text: "text-blue", icon: "📄" },
  Write: { bg: "bg-orange/15", text: "text-orange", icon: "✏️" },
  Edit: { bg: "bg-orange/15", text: "text-orange", icon: "✏️" },
  Bash: { bg: "bg-magenta/15", text: "text-magenta", icon: "▷" },
  Grep: { bg: "bg-cyan/15", text: "text-cyan", icon: "🔍" },
  Glob: { bg: "bg-cyan/15", text: "text-cyan", icon: "🔍" },
  WebSearch: { bg: "bg-green/15", text: "text-green", icon: "🌐" },
  WebFetch: { bg: "bg-green/15", text: "text-green", icon: "🌐" },
  Agent: { bg: "bg-yellow/15", text: "text-yellow", icon: "🤖" },
  AskUserQuestion: { bg: "bg-magenta/15", text: "text-magenta", icon: "❓" },
  EnterPlanMode: { bg: "bg-teal/15", text: "text-teal", icon: "📋" },
  ExitPlanMode: { bg: "bg-teal/15", text: "text-teal", icon: "✅" },
  TeamCreate: { bg: "bg-yellow/15", text: "text-yellow", icon: "👥" },
  SendMessage: { bg: "bg-yellow/15", text: "text-yellow", icon: "💬" },
  Skill: { bg: "bg-green/15", text: "text-green", icon: "⚡" },
  ToolSearch: { bg: "bg-cyan/15", text: "text-cyan", icon: "🔎" },
  TaskCreate: { bg: "bg-orange/15", text: "text-orange", icon: "📝" },
  TaskUpdate: { bg: "bg-orange/15", text: "text-orange", icon: "📝" },
  TaskList: { bg: "bg-orange/15", text: "text-orange", icon: "📋" },
  EnterWorktree: { bg: "bg-teal/15", text: "text-teal", icon: "🌳" },
  NotebookEdit: { bg: "bg-orange/15", text: "text-orange", icon: "📓" },
};

function getSummary(block: ToolUseBlock): string {
  const input = block.input;
  if (block.name === "Read" || block.name === "Write" || block.name === "Edit") {
    return String(input.file_path ?? input.path ?? "");
  }
  if (block.name === "Bash") {
    const cmd = String(input.command ?? "");
    return cmd.length > 80 ? cmd.slice(0, 80) + "..." : cmd;
  }
  if (block.name === "Grep" || block.name === "Glob") {
    return String(input.pattern ?? "");
  }
  if (block.name === "Agent") {
    return String(input.description ?? input.prompt ?? "").slice(0, 60);
  }
  // Fallback
  const firstVal = Object.values(input)[0];
  return firstVal ? String(firstVal).slice(0, 60) : block.name;
}

interface Props {
  block: ToolUseBlock;
}

export function ToolUseCard({ block }: Props) {
  const [expanded, setExpanded] = useState(false);
  const style = TOOL_COLORS[block.name] ?? {
    bg: "bg-bg-highlight",
    text: "text-fg-dim",
    icon: "⚙",
  };
  const summary = getSummary(block);

  return (
    <div className="my-1.5 rounded-md border border-border overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-bg-highlight transition-colors cursor-pointer"
      >
        <span className="text-xs">{style.icon}</span>
        <span
          className={`${style.bg} ${style.text} px-1.5 py-0.5 rounded text-xs font-medium`}
        >
          {block.name}
        </span>
        <span className="text-xs text-fg-dim truncate flex-1">{summary}</span>
        <span className="text-xs text-fg-dark">{expanded ? "▾" : "▸"}</span>
      </button>
      {expanded && (
        <div className="bg-bg-dark border-t border-border p-3">
          <pre className="text-xs text-fg-dim overflow-x-auto whitespace-pre-wrap">
            {JSON.stringify(block.input, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
