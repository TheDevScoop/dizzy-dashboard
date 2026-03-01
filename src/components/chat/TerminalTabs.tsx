import { useState, useEffect } from "react";
import type { Terminal, ProjectEntry } from "./types.ts";
import { api } from "../../lib/api.ts";
import type { CreateTerminalOpts } from "../../hooks/useChatStream.ts";

interface AgentPersona {
  name: string;
  displayName?: string;
  description: string;
  content: string;
  color?: string;
  icon?: string;
  defaultCwd?: string;
}

interface ClaudeSession {
  id: string;
  project: string;
  cwd: string;
  modified: string;
  size: number;
  firstPrompt: string;
  messageCount: number;
  isActive: boolean;
}

// Cycle through token colors for projects that don't have an assigned color
const PROJECT_COLORS = [
  "var(--color-blue)",
  "var(--color-cyan)",
  "var(--color-magenta)",
  "var(--color-orange)",
  "var(--color-green)",
  "var(--color-yellow)",
  "var(--color-teal)",
  "var(--color-red)",
];

interface ServerProject {
  name: string;
  path: string;
  description: string;
}

interface Props {
  terminals: Terminal[];
  activeId: string;
  onSwitch: (id: string) => void;
  onClose: (id: string) => void;
  onCreate: (opts: CreateTerminalOpts) => void;
}

export function TerminalTabs({
  terminals,
  activeId,
  onSwitch,
  onClose,
  onCreate,
}: Props) {
  const [showPicker, setShowPicker] = useState(false);
  const [pickerMode, setPickerMode] = useState<"projects" | "agents" | "resume" | "custom">("projects");
  const [personas, setPersonas] = useState<AgentPersona[]>([]);
  const [sessions, setSessions] = useState<ClaudeSession[]>([]);
  const [projects, setProjects] = useState<ProjectEntry[]>([]);
  const [customCwd, setCustomCwd] = useState("");
  const [customName, setCustomName] = useState("");

  // Fetch projects from registry on first open
  useEffect(() => {
    if (showPicker && projects.length === 0) {
      api<ServerProject[]>("/projects")
        .then((data) => {
          setProjects(
            data.map((p, i) => ({
              name: p.name,
              cwd: p.path,
              color: PROJECT_COLORS[i % PROJECT_COLORS.length],
              description: p.description,
            }))
          );
        })
        .catch(() => {});
    }
    if (showPicker && pickerMode === "agents") {
      api<AgentPersona[]>("/agents")
        .then(setPersonas)
        .catch(() => setPersonas([]));
    }
    if (showPicker && pickerMode === "resume") {
      api<ClaudeSession[]>("/sessions/claude")
        .then(setSessions)
        .catch(() => setSessions([]));
    }
  }, [showPicker, pickerMode]);

  const handleClose = () => {
    setShowPicker(false);
    setPickerMode("projects");
    setCustomCwd("");
    setCustomName("");
  };

  const timeAgo = (iso: string) => {
    const diff = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return "now";
    if (mins < 60) return `${mins}m`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h`;
    return `${Math.floor(hrs / 24)}d`;
  };

  return (
    <div className="border-b border-border relative">
      {/* Tab bar */}
      <div className="flex items-center gap-1 px-2 py-1.5 overflow-x-auto">
        {terminals.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onSwitch(t.id)}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs shrink-0 transition-colors cursor-pointer ${
              t.id === activeId
                ? "bg-bg-highlight text-fg"
                : "text-fg-dim hover:text-fg hover:bg-bg-highlight"
            }`}
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: t.color }}
            />
            <span className="max-w-[80px] truncate">{t.name}</span>
            {t.status === "streaming" && (
              <span className="w-1.5 h-1.5 rounded-full bg-blue animate-pulse" />
            )}
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onClose(t.id);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.stopPropagation();
                  onClose(t.id);
                }
              }}
              className="text-fg-dark hover:text-red ml-0.5 cursor-pointer"
            >
              ×
            </span>
          </button>
        ))}

        {/* + New button */}
        <button
          type="button"
          onClick={() => setShowPicker(!showPicker)}
          className="flex items-center gap-1 px-2 py-1 rounded text-xs text-fg-dim hover:text-fg hover:bg-bg-highlight transition-colors cursor-pointer shrink-0"
        >
          <span>+</span>
        </button>
      </div>

      {/* Picker dropdown - positioned relative to border-b container, outside overflow */}
      {showPicker && (
        <div className="absolute top-full left-0 mt-1 bg-bg-surface border border-border rounded-md shadow-lg py-1 z-50 min-w-[280px] max-h-[400px] overflow-y-auto">
              {/* Mode tabs */}
              <div className="flex gap-1 px-2 py-1.5 border-b border-border mb-1">
                {([
                  { key: "projects" as const, label: "Projects" },
                  { key: "agents" as const, label: "Agents" },
                  { key: "resume" as const, label: "Resume" },
                  { key: "custom" as const, label: "Custom Dir" },
                ]).map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => setPickerMode(m.key)}
                    className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors cursor-pointer ${
                      pickerMode === m.key
                        ? "bg-blue/15 text-blue"
                        : "text-fg-dark hover:text-fg"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {/* Projects */}
              {pickerMode === "projects" && (
                projects.length === 0 ? (
                  <p className="px-3 py-2 text-xs text-fg-dark">Loading projects…</p>
                ) : (
                  projects.map((p) => (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() => {
                        onCreate({ cwd: p.cwd, name: p.name, color: p.color });
                        handleClose();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-left transition-colors cursor-pointer text-fg-dim hover:text-fg hover:bg-bg-highlight"
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: p.color }}
                      />
                      <div className="min-w-0 flex-1">
                        <span className="block">{p.name}</span>
                        <span className="block text-[10px] text-fg-dark truncate">{p.cwd}</span>
                      </div>
                    </button>
                  ))
                )
              )}

              {/* Agents */}
              {pickerMode === "agents" && (
                <>
                  {personas.length === 0 && (
                    <p className="px-3 py-2 text-xs text-fg-dark">
                      No agents yet. Create one in Tools → Subagents.
                    </p>
                  )}
                  {personas.map((p) => (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() => {
                        onCreate({
                          cwd: p.defaultCwd ?? "/root",
                          name: p.displayName ?? p.name,
                          color: p.color ? `var(--color-${p.color})` : undefined,
                          persona: p.name,
                          personaPrompt: p.content,
                        });
                        handleClose();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-left transition-colors cursor-pointer text-fg-dim hover:text-fg hover:bg-bg-highlight"
                    >
                      <span style={{ color: `var(--color-${p.color ?? "blue"})` }}>
                        {p.icon || "◈"}
                      </span>
                      <div className="min-w-0 flex-1">
                        <span className="block truncate">{p.displayName ?? p.name}</span>
                        <span className="block text-[10px] text-fg-dark truncate">{p.description}</span>
                      </div>
                    </button>
                  ))}
                </>
              )}

              {/* Resume sessions */}
              {pickerMode === "resume" && (
                <>
                  {sessions.length === 0 && (
                    <p className="px-3 py-2 text-xs text-fg-dark">No sessions found.</p>
                  )}
                  {sessions.slice(0, 20).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        onCreate({
                          cwd: s.cwd,
                          name: `${s.project} (resumed)`,
                          sessionId: s.id,
                        });
                        handleClose();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-left transition-colors cursor-pointer text-fg-dim hover:text-fg hover:bg-bg-highlight"
                    >
                      <span className={`w-2 h-2 rounded-full shrink-0 ${s.isActive ? "bg-green" : "bg-fg-dark"}`} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1">
                          <span className="truncate font-medium">{s.project}</span>
                          {s.isActive && (
                            <span className="text-[9px] bg-green/15 text-green px-1 rounded">LIVE</span>
                          )}
                          <span className="text-[10px] text-fg-dark ml-auto shrink-0">{timeAgo(s.modified)}</span>
                        </div>
                        <span className="block text-[10px] text-fg-dark truncate">
                          {s.firstPrompt || `${s.messageCount} messages`}
                        </span>
                      </div>
                    </button>
                  ))}
                </>
              )}

              {/* Custom directory */}
              {pickerMode === "custom" && (
                <div className="px-3 py-2 space-y-2">
                  <div>
                    <label className="block text-[10px] text-fg-dark mb-1">Working Directory</label>
                    <input
                      value={customCwd}
                      onChange={(e) => setCustomCwd(e.target.value)}
                      placeholder="/opt/apps/my-project"
                      className="w-full bg-bg-dark border border-border rounded px-2 py-1.5 text-xs text-fg font-mono focus:outline-none focus:border-blue"
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && customCwd.trim()) {
                          onCreate({ cwd: customCwd.trim(), name: customName.trim() || undefined });
                          handleClose();
                        }
                        if (e.key === "Escape") handleClose();
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-fg-dark mb-1">Label (optional)</label>
                    <input
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      placeholder="my-project"
                      className="w-full bg-bg-dark border border-border rounded px-2 py-1.5 text-xs text-fg focus:outline-none focus:border-blue"
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && customCwd.trim()) {
                          onCreate({ cwd: customCwd.trim(), name: customName.trim() || undefined });
                          handleClose();
                        }
                        if (e.key === "Escape") handleClose();
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    disabled={!customCwd.trim()}
                    onClick={() => {
                      if (customCwd.trim()) {
                        onCreate({ cwd: customCwd.trim(), name: customName.trim() || undefined });
                        handleClose();
                      }
                    }}
                    className="w-full px-2 py-1.5 rounded text-xs font-medium bg-blue text-bg-dark hover:bg-blue/80 transition-colors cursor-pointer disabled:opacity-40"
                  >
                    Create Terminal
                  </button>
                </div>
              )}
        </div>
      )}
    </div>
  );
}
