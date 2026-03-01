import { useState, useRef, useEffect, useMemo } from "react";
import { useChat } from "../../contexts/ChatContext.tsx";
import { useApi } from "../../hooks/useApi.ts";
import { api } from "../../lib/api.ts";
import { InboxPanel } from "./InboxPanel.tsx";
import { TerminalTabs } from "./TerminalTabs.tsx";
import { MessageBubble } from "./MessageBubble.tsx";
import { SlashCommandMenu } from "./SlashCommandMenu.tsx";
import { TrayBar, McpTray, HooksTray, CronTray } from "./trays/index.ts";
import type { TrayName } from "./trays/index.ts";

interface SmartSuggestion {
  label: string;
  prompt: string;
  reason: string;
}

interface AISuggestion {
  label: string;
  prompt: string;
  reason: string;
}

// Map cwd to project name
const PROJECT_PATHS: Record<string, string> = {
  "/opt/apps/milady": "milady",
  "/opt/apps/milady-workspace": "workspace",
  "/opt/apps/milady-claude-plugin": "plugin",
  "/opt/apps/polymarket-agents": "polymarket",
  "/opt/apps/claude-agent-service": "agent-service",
  "/root": "control",
};

function detectProject(cwd: string): string | null {
  // Exact match first
  if (PROJECT_PATHS[cwd]) return PROJECT_PATHS[cwd];
  // Then check if cwd is a subdirectory of a project
  for (const [projectPath, name] of Object.entries(PROJECT_PATHS)) {
    if (projectPath !== "/root" && cwd.startsWith(projectPath + "/")) return name;
  }
  // /root fallback
  if (cwd.startsWith("/root")) return "control";
  return null;
}

export function ChatPage() {
  const {
    terminals,
    activeId,
    activeTerminal,
    inbox,
    createTerminal,
    switchTerminal,
    closeTerminal,
    sendMessage,
    cancelTask,
  } = useChat();

  const [input, setInput] = useState("");
  const [showSlashMenu, setShowSlashMenu] = useState(false);
  const [slashFilter, setSlashFilter] = useState("");
  const [activeTray, setActiveTray] = useState<TrayName | null>(null);
  const [enhancing, setEnhancing] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<AISuggestion[]>([]);
  const [suggestions, setSuggestions] = useState<SmartSuggestion[]>([]);

  const detectedProject = useMemo(
    () => activeTerminal ? detectProject(activeTerminal.cwd) : null,
    [activeTerminal?.cwd],
  );

  // Fetch suggestions when terminal is empty and project is detected
  useEffect(() => {
    if (!detectedProject || !activeTerminal || activeTerminal.messages.length > 0) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    api<SmartSuggestion[]>(`/variables/${detectedProject}/suggestions`)
      .then((data) => {
        if (!cancelled) setSuggestions(data);
      })
      .catch(() => {
        if (!cancelled) setSuggestions([]);
      });
    return () => { cancelled = true; };
  }, [detectedProject, activeTerminal?.id, activeTerminal?.messages.length]);

  const { data: mcpConfig } = useApi<any>("/config/mcp", 30000);
  const { data: hooksData } = useApi<any[]>("/hooks", 30000);
  const { data: cronData } = useApi<any[]>("/cron", 30000);

  const mcpCount = mcpConfig
    ? mcpConfig.mcpServers
      ? Object.keys(mcpConfig.mcpServers).length
      : Object.keys(mcpConfig).length
    : 0;

  const trayCounts = {
    mcp: mcpCount,
    hooks: hooksData?.length ?? 0,
    cron: cronData?.length ?? 0,
  };

  const handleTrayToggle = (tray: TrayName) => {
    setActiveTray((prev) => (prev === tray ? null : tray));
  };
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activeTerminal?.messages.length]);

  useEffect(() => {
    inputRef.current?.focus();
  }, [activeId]);

  const handleSubmit = () => {
    const text = input.trim();
    if (!text || !activeTerminal) return;
    setInput("");
    setShowSlashMenu(false);
    sendMessage(text);
  };

  const handleInputChange = (value: string) => {
    setInput(value);
    if (value.startsWith("/") && !value.includes(" ")) {
      setShowSlashMenu(true);
      setSlashFilter(value.slice(1));
    } else {
      setShowSlashMenu(false);
      setSlashFilter("");
    }
  };

  const handleSlashSelect = (command: string) => {
    setInput(`/${command} `);
    setShowSlashMenu(false);
    setSlashFilter("");
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (showSlashMenu && ["ArrowUp", "ArrowDown", "Tab"].includes(e.key)) return;
    if (showSlashMenu && e.key === "Enter") return;
    if (showSlashMenu && e.key === "Escape") {
      setShowSlashMenu(false);
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleEnhance = async () => {
    if (!input.trim() || enhancing) return;
    setEnhancing(true);
    try {
      const res = await fetch("/api/tasks/enhance-prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: input,
          context: activeTerminal ? `Working directory: ${activeTerminal.cwd}\nTerminal: ${activeTerminal.name}` : undefined,
          project: detectedProject ?? undefined,
        }),
      });
      const data = await res.json();
      if (data.enhanced) {
        setInput(data.enhanced);
      }
    } catch (err) {
      console.error("Enhance failed:", err);
    } finally {
      setEnhancing(false);
    }
  };

  const handleSuggest = async () => {
    if (!detectedProject || suggesting) return;
    setSuggesting(true);
    setAiSuggestions([]);
    try {
      const res = await fetch(`/api/variables/${detectedProject}/suggest`, {
        method: "POST",
      });
      const data = await res.json();
      if (Array.isArray(data)) {
        setAiSuggestions(data);
      }
    } catch (err) {
      console.error("Suggest failed:", err);
    } finally {
      setSuggesting(false);
    }
  };

  const isStreaming = activeTerminal?.status === "streaming";

  return (
    <div className="flex h-full">
      {/* Left panel — Tabs at top, Inbox below */}
      <div className="w-64 border-r border-border flex flex-col shrink-0 bg-bg-dark">
        {/* Terminal tabs + New button at top */}
        <TerminalTabs
          terminals={terminals}
          activeId={activeId}
          onSwitch={switchTerminal}
          onClose={closeTerminal}
          onCreate={createTerminal}
        />
        {/* Inbox fills remaining space */}
        <div className="px-3 py-2 border-b border-border">
          <h2 className="text-xs font-semibold text-fg-dim uppercase tracking-wider">
            Inbox
          </h2>
        </div>
        <InboxPanel
          inbox={inbox}
          terminals={terminals}
          onSwitch={switchTerminal}
        />
      </div>

      {/* Right panel — Chat area */}
      <div className="flex-1 flex flex-col min-w-0">
        {activeTerminal ? (
          <>
            {/* Terminal header */}
            <div className="flex items-center gap-2 px-4 py-2.5 border-b border-border bg-bg-dark shrink-0">
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: activeTerminal.color }}
              />
              <span className="text-sm font-medium text-fg">
                {activeTerminal.name}
              </span>
              <span className="text-xs text-fg-dark">
                {activeTerminal.cwd}
              </span>
              {isStreaming && (
                <span className="text-xs text-blue animate-pulse ml-auto">
                  streaming...
                </span>
              )}
              {!isStreaming && activeTerminal.sessionId && (
                <span className="text-xs text-fg-dark ml-auto" title={activeTerminal.sessionId}>
                  session: {activeTerminal.sessionId.slice(0, 8)}
                </span>
              )}
            </div>

            {/* Tray bar + expanded tray */}
            <TrayBar
              activeTray={activeTray}
              onToggle={handleTrayToggle}
              counts={trayCounts}
            />
            {activeTray === "mcp" && <McpTray />}
            {activeTray === "hooks" && <HooksTray />}
            {activeTray === "cron" && <CronTray />}

            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-4 py-3">
              {activeTerminal.messages.length === 0 && (
                <div className="flex items-center justify-center h-full">
                  <div className="text-center">
                    <p className="text-fg-dim text-sm">
                      Send a message to start working in{" "}
                      <span style={{ color: activeTerminal.color }}>
                        {activeTerminal.name}
                      </span>
                    </p>
                    <p className="text-fg-dark text-xs mt-1">
                      {activeTerminal.cwd}
                    </p>
                    {suggestions.length > 0 && (
                      <div className="flex flex-wrap gap-2 mt-4 justify-center max-w-lg mx-auto">
                        {suggestions.map((s) => (
                          <button
                            key={s.label}
                            type="button"
                            onClick={() => setInput(s.prompt)}
                            className="px-3 py-1.5 rounded-full text-xs bg-blue/10 text-blue border border-blue/20 hover:bg-blue/20 transition-colors cursor-pointer"
                            title={s.reason}
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
              {activeTerminal.messages.map((msg) => (
                <MessageBubble key={msg.id} message={msg} />
              ))}
              <div ref={messagesEndRef} />
            </div>

            {/* AI Suggestions panel */}
            {aiSuggestions.length > 0 && (
              <div className="border-t border-border bg-bg-dark/50 px-4 py-2 shrink-0">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xs font-medium text-cyan">AI Suggestions</span>
                  <button
                    type="button"
                    onClick={() => setAiSuggestions([])}
                    className="text-xs text-fg-dark hover:text-fg transition-colors cursor-pointer ml-auto"
                  >
                    dismiss
                  </button>
                </div>
                <div className="flex flex-col gap-1.5">
                  {aiSuggestions.map((s) => (
                    <button
                      key={s.label}
                      type="button"
                      onClick={() => { setInput(s.prompt); setAiSuggestions([]); }}
                      className="text-left px-3 py-2 rounded-md bg-cyan/5 border border-cyan/15 hover:bg-cyan/10 hover:border-cyan/25 transition-colors cursor-pointer group"
                    >
                      <span className="text-xs font-medium text-cyan">{s.label}</span>
                      <p className="text-xs text-fg-dim mt-0.5 line-clamp-2">{s.prompt}</p>
                      <p className="text-xs text-fg-dark mt-0.5 opacity-0 group-hover:opacity-100 transition-opacity">{s.reason}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Input bar */}
            <div className="border-t border-border bg-bg-dark px-4 py-3 shrink-0">
              <div className="relative flex items-end gap-2">
                {showSlashMenu && (
                  <SlashCommandMenu
                    filter={slashFilter}
                    onSelect={handleSlashSelect}
                    onClose={() => setShowSlashMenu(false)}
                  />
                )}
                <textarea
                  ref={inputRef}
                  value={input}
                  onChange={(e) => handleInputChange(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={
                    isStreaming
                      ? "Waiting for response..."
                      : `Message ${activeTerminal.name}... (type / for commands)`
                  }
                  disabled={isStreaming}
                  rows={1}
                  className="flex-1 bg-bg border border-border rounded-md px-3 py-2 text-sm text-fg placeholder-fg-dark focus:outline-none focus:border-blue focus:ring-1 focus:ring-blue/50 transition-colors resize-none disabled:opacity-50"
                />
                {isStreaming ? (
                  <button
                    type="button"
                    onClick={cancelTask}
                    className="px-3 py-2 rounded-md text-sm font-medium bg-red/20 text-red border border-red/30 hover:bg-red/30 transition-colors cursor-pointer shrink-0"
                  >
                    Stop
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleSuggest}
                      disabled={!detectedProject || suggesting}
                      className="px-2.5 py-2 rounded-md text-sm font-medium bg-cyan/15 text-cyan border border-cyan/25 hover:bg-cyan/25 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                      title="Get AI-powered prompt suggestions based on project context"
                    >
                      {suggesting ? (
                        <span className="flex items-center gap-1.5">
                          <span className="inline-block w-3 h-3 border-2 border-cyan/30 border-t-cyan rounded-full animate-spin" />
                          <span className="text-xs">Thinking</span>
                        </span>
                      ) : (
                        <span className="flex items-center gap-1">
                          <span>◇</span>
                          <span className="text-xs">Suggest</span>
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleEnhance}
                      disabled={!input.trim() || enhancing}
                      className="px-2.5 py-2 rounded-md text-sm font-medium bg-magenta/15 text-magenta border border-magenta/25 hover:bg-magenta/25 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                      title="Enhance prompt with AI"
                    >
                      {enhancing ? (
                        <span className="flex items-center gap-1.5">
                          <span className="inline-block w-3 h-3 border-2 border-magenta/30 border-t-magenta rounded-full animate-spin" />
                          <span className="text-xs">Enhancing</span>
                        </span>
                      ) : (
                        <span className="flex items-center gap-1">
                          <span>✦</span>
                          <span className="text-xs">Enhance</span>
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleSubmit}
                      disabled={!input.trim()}
                      className="px-3 py-2 rounded-md text-sm font-medium bg-blue text-bg-dark hover:bg-blue/80 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0"
                    >
                      Send
                    </button>
                  </>
                )}
              </div>
            </div>
          </>
        ) : (
          /* Empty state */
          <div className="flex-1 flex items-center justify-center">
            <div className="text-center">
              <p className="text-xl mb-2">◈</p>
              <p className="text-fg-dim text-sm mb-4">
                Multi-agent chat terminal
              </p>
              <p className="text-fg-dark text-xs mb-4">
                Create a terminal to start chatting with an agent
              </p>
              <button
                type="button"
                onClick={() => createTerminal({ cwd: "/root", name: "control" })}
                className="px-4 py-2 rounded-md text-sm font-medium bg-blue text-bg-dark hover:bg-blue/80 transition-colors cursor-pointer"
              >
                + New Terminal
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
