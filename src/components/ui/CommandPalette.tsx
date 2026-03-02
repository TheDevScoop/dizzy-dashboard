import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useChat } from "../../contexts/ChatContext.tsx";

interface Command {
  id: string;
  label: string;
  description?: string;
  icon: string;
  group: string;
  action: () => void;
  keywords?: string[];
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

const NAV_COMMANDS = (navigate: ReturnType<typeof useNavigate>): Command[] => [
  { id: "nav-dashboard",    label: "Dashboard",    icon: "◆", group: "Navigate", action: () => navigate("/"), keywords: ["home", "overview"] },
  { id: "nav-projects",     label: "Projects",     icon: "◇", group: "Navigate", action: () => navigate("/projects") },
  { id: "nav-tasks",        label: "Tasks",        icon: "▷", group: "Navigate", action: () => navigate("/tasks") },
  { id: "nav-runs",         label: "Runs",         icon: "▶", group: "Navigate", action: () => navigate("/runs"), keywords: ["history", "agent", "jobs", "health"] },
  { id: "nav-templates",    label: "Templates",    icon: "⊞", group: "Navigate", action: () => navigate("/templates"), keywords: ["template", "preset", "saved", "prompt"] },
  { id: "nav-pipelines",    label: "Pipelines",    icon: "⟹", group: "Navigate", action: () => navigate("/pipelines"), keywords: ["workflow", "pipeline", "chain", "sequence"] },
  { id: "nav-teams",        label: "Teams",        icon: "⬡", group: "Navigate", action: () => navigate("/teams") },
  { id: "nav-chat",         label: "Chat",         icon: "◈", group: "Navigate", action: () => navigate("/chat") },
  { id: "nav-analytics",    label: "Analytics",    icon: "◫", group: "Navigate", action: () => navigate("/analytics"), keywords: ["tokens", "cost", "budget", "usage"] },
  { id: "nav-automations",  label: "Automations",  icon: "↻", group: "Navigate", action: () => navigate("/automations"), keywords: ["cron", "schedule", "jobs", "webhooks"] },
  { id: "nav-sessions",     label: "Sessions",     icon: "◎", group: "Navigate", action: () => navigate("/sessions"), keywords: ["trace", "history"] },
  { id: "nav-activity",     label: "Activity Feed", icon: "◉", group: "Navigate", action: () => navigate("/activity"), keywords: ["notifications", "feed", "events"] },
  { id: "nav-logs",         label: "Log Viewer",   icon: "▤", group: "Navigate", action: () => navigate("/logs"), keywords: ["pm2", "nginx", "syslog", "tail"] },
  { id: "nav-database",     label: "Database",     icon: "▦", group: "Navigate", action: () => navigate("/database"), keywords: ["postgres", "sql", "query", "tables"] },
  { id: "nav-docker",       label: "Docker",       icon: "▣", group: "Navigate", action: () => navigate("/docker"), keywords: ["containers", "images", "compose"] },
  { id: "nav-deploys",      label: "Deploys",      icon: "▲", group: "Navigate", action: () => navigate("/deploys"), keywords: ["deploy", "rollback", "release"] },
  { id: "nav-nginx",        label: "Nginx",        icon: "▬", group: "Navigate", action: () => navigate("/nginx"), keywords: ["domains", "ssl", "proxy", "sites"] },
  { id: "nav-tools",        label: "Tools",        icon: "⚙", group: "Navigate", action: () => navigate("/tools") },
  { id: "nav-settings",     label: "Settings",     icon: "☰", group: "Navigate", action: () => navigate("/settings") },
];

const DASH_TAB_COMMANDS = (navigate: ReturnType<typeof useNavigate>): Command[] => [
  { id: "tab-cost",     label: "Cost & Tokens",  icon: "$", group: "Dashboard", description: "Token usage and API cost tracking", action: () => { navigate("/"); setTimeout(() => document.dispatchEvent(new CustomEvent("dash-tab", { detail: "cost" })), 100); } },
  { id: "tab-git",      label: "Git Panel",       icon: "⎇", group: "Dashboard", description: "Git status across all repos",     action: () => { navigate("/"); setTimeout(() => document.dispatchEvent(new CustomEvent("dash-tab", { detail: "git" })), 100); } },
  { id: "tab-files",    label: "File Explorer",   icon: "⌗", group: "Dashboard", description: "Browse project files",             action: () => { navigate("/"); setTimeout(() => document.dispatchEvent(new CustomEvent("dash-tab", { detail: "files" })), 100); } },
  { id: "tab-terminal", label: "Terminal",         icon: ">_", group: "Dashboard", description: "Embedded shell",                  action: () => { navigate("/"); setTimeout(() => document.dispatchEvent(new CustomEvent("dash-tab", { detail: "terminal" })), 100); } },
];

function fuzzyMatch(query: string, target: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  const t = target.toLowerCase();
  if (t.includes(q)) return true;
  let qi = 0;
  for (let i = 0; i < t.length && qi < q.length; i++) {
    if (t[i] === q[qi]) qi++;
  }
  return qi === q.length;
}

function score(query: string, cmd: Command): number {
  if (!query) return 0;
  const q = query.toLowerCase();
  const label = cmd.label.toLowerCase();
  if (label === q) return 100;
  if (label.startsWith(q)) return 80;
  if (label.includes(q)) return 60;
  if (cmd.keywords?.some((k) => k.includes(q))) return 40;
  return 10;
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const navigate = useNavigate();
  const { terminals, switchTerminal } = useChat();
  const inputRef = useRef<HTMLInputElement>(null);

  // Build full command list
  const allCommands: Command[] = [
    ...NAV_COMMANDS(navigate),
    ...DASH_TAB_COMMANDS(navigate),
    // Terminal switch commands
    ...terminals.map((t) => ({
      id: `terminal-${t.id}`,
      label: t.name,
      description: t.cwd,
      icon: "◈",
      group: "Chat Terminals",
      keywords: [t.cwd, "chat", "terminal"],
      action: () => {
        switchTerminal(t.id);
        navigate("/chat");
      },
    })),
  ];

  const filtered = allCommands
    .filter((c) =>
      fuzzyMatch(query, c.label) ||
      fuzzyMatch(query, c.description ?? "") ||
      (c.keywords ?? []).some((k) => fuzzyMatch(query, k))
    )
    .sort((a, b) => score(query, b) - score(query, a));

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelected(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    setSelected(0);
  }, [query]);

  const run = useCallback(
    (cmd: Command) => {
      cmd.action();
      onClose();
    },
    [onClose]
  );

  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelected((s) => Math.min(s + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelected((s) => Math.max(s - 1, 0));
    } else if (e.key === "Enter") {
      const cmd = filtered[selected];
      if (cmd) run(cmd);
    } else if (e.key === "Escape") {
      onClose();
    }
  };

  if (!open) return null;

  // Group commands
  const groups: Record<string, Command[]> = {};
  for (const cmd of filtered) {
    if (!groups[cmd.group]) groups[cmd.group] = [];
    groups[cmd.group].push(cmd);
  }

  let globalIndex = 0;

  return (
    <div
      className="fixed inset-0 z-[200] flex items-start justify-center pt-[15vh]"
      onClick={onClose}
    >
      {/* Backdrop */}
      <div className="absolute inset-0 bg-bg-dark/70 backdrop-blur-sm" />

      {/* Panel */}
      <div
        className="relative w-full max-w-xl bg-bg border border-border rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKey}
      >
        {/* Search input */}
        <div className="flex items-center gap-2 px-4 py-3 border-b border-border">
          <span className="text-fg-dim text-xs">⌘</span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Type a command or search…"
            aria-label="Search commands"
            className="flex-1 bg-transparent text-sm text-fg outline-none placeholder-fg-dark"
          />
          <kbd className="text-[10px] px-1.5 py-0.5 rounded border border-border text-fg-dark">esc</kbd>
        </div>

        {/* Results */}
        <div className="max-h-80 overflow-y-auto py-2">
          {Object.entries(groups).length === 0 && (
            <p className="text-xs text-fg-dim text-center py-6">No commands found</p>
          )}
          {Object.entries(groups).map(([group, cmds]) => (
            <div key={group}>
              <p className="text-[10px] text-fg-dark px-4 py-1.5 sticky top-0 bg-bg">{group}</p>
              {cmds.map((cmd) => {
                const idx = globalIndex++;
                const isSelected = idx === selected;
                return (
                  <button
                    key={cmd.id}
                    type="button"
                    onClick={() => run(cmd)}
                    onMouseEnter={() => setSelected(idx)}
                    className={`w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors ${
                      isSelected ? "bg-blue/10" : "hover:bg-bg-highlight"
                    }`}
                  >
                    <span className={`text-xs w-4 text-center shrink-0 ${isSelected ? "text-blue" : "text-fg-dim"}`}>
                      {cmd.icon}
                    </span>
                    <div className="flex-1 min-w-0">
                      <span className={`text-sm ${isSelected ? "text-blue" : "text-fg"}`}>
                        {cmd.label}
                      </span>
                      {cmd.description && (
                        <span className="text-[10px] text-fg-dark ml-2 truncate">{cmd.description}</span>
                      )}
                    </div>
                    <span className="text-[10px] text-fg-dark shrink-0">{cmd.group}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="px-4 py-2 border-t border-border flex items-center gap-3 text-[10px] text-fg-dark">
          <span><kbd className="border border-border px-1 rounded">↑↓</kbd> navigate</span>
          <span><kbd className="border border-border px-1 rounded">↵</kbd> select</span>
          <span><kbd className="border border-border px-1 rounded">esc</kbd> close</span>
          <span className="ml-auto">⌘K</span>
        </div>
      </div>
    </div>
  );
}
