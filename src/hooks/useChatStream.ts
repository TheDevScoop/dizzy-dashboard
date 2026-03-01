import { useState, useCallback, useRef, useMemo, useEffect } from "react";
import { api, sseUrl } from "../lib/api.ts";
import type {
  Terminal,
  ChatMessage,
  ContentBlock,
  InboxItem,
} from "../components/chat/types.ts";
import { PROJECTS } from "../components/chat/types.ts";

const STORAGE_KEY = "dizzy:terminals";
const INBOX_KEY = "dizzy:inbox";
const ACTIVE_KEY = "dizzy:active-terminal";

// Persist terminals to localStorage (debounced)
let saveTimer: ReturnType<typeof setTimeout> | null = null;
function persistTerminals(terminals: Terminal[], activeId: string) {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      // Strip status back to idle for persistence (streaming state is transient)
      const toSave = terminals.map((t) => ({
        ...t,
        status: "idle" as const,
        taskId: null,
      }));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
      localStorage.setItem(ACTIVE_KEY, activeId);
    } catch (e) {
      // If localStorage is full, try saving with truncated messages as fallback
      try {
        const compact = terminals.map((t) => ({
          ...t,
          status: "idle" as const,
          taskId: null,
          messages: t.messages.slice(-100),
        }));
        localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
        localStorage.setItem(ACTIVE_KEY, activeId);
      } catch {
        // Truly out of space — nothing we can do
      }
    }
  }, 500);
}

function loadTerminals(): { terminals: Terminal[]; activeId: string } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const activeId = localStorage.getItem(ACTIVE_KEY) ?? "";
    if (!raw) return { terminals: [], activeId: "" };
    const terminals = JSON.parse(raw) as Terminal[];
    // Ensure all terminals are idle on load
    return {
      terminals: terminals.map((t) => ({ ...t, status: "idle" as const, taskId: null })),
      activeId: terminals.some((t) => t.id === activeId) ? activeId : (terminals[0]?.id ?? ""),
    };
  } catch {
    return { terminals: [], activeId: "" };
  }
}

function loadInbox(): InboxItem[] {
  try {
    const raw = localStorage.getItem(INBOX_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

let terminalCounter = 0;

function makeId(): string {
  return `t-${Date.now()}-${++terminalCounter}`;
}

function msgId(): string {
  return `m-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function extractPreview(msg: ChatMessage): string {
  if (typeof msg.content === "string") return msg.content;
  const textBlock = msg.content.find((b) => b.type === "text");
  if (textBlock && textBlock.type === "text") return textBlock.text;
  const toolBlock = msg.content.find((b) => b.type === "tool_use");
  if (toolBlock && toolBlock.type === "tool_use") return `Using ${toolBlock.name}...`;
  return "...";
}

const COLORS = [
  "var(--color-blue)",
  "var(--color-cyan)",
  "var(--color-magenta)",
  "var(--color-orange)",
  "var(--color-green)",
  "var(--color-yellow)",
  "var(--color-red)",
];

export interface CreateTerminalOpts {
  name?: string;
  cwd: string;
  color?: string;
  sessionId?: string;
  persona?: string;
  personaPrompt?: string;
}

export function useChatStream() {
  const [terminals, setTerminals] = useState<Terminal[]>(() => loadTerminals().terminals);
  const [activeId, setActiveId] = useState<string>(() => loadTerminals().activeId);
  const [inbox, setInbox] = useState<InboxItem[]>(() => loadInbox());
  const eventSourceRef = useRef<EventSource | null>(null);
  // Keep a ref to always read the latest terminals (avoids stale closures)
  const terminalsRef = useRef<Terminal[]>(terminals);
  terminalsRef.current = terminals;
  const activeIdRef = useRef<string>(activeId);
  activeIdRef.current = activeId;

  // Persist terminals and inbox whenever they change
  useEffect(() => {
    persistTerminals(terminals, activeId);
  }, [terminals, activeId]);

  useEffect(() => {
    try {
      localStorage.setItem(INBOX_KEY, JSON.stringify(inbox.slice(0, 50)));
    } catch {}
  }, [inbox]);

  const createTerminal = useCallback(
    (opts: CreateTerminalOpts) => {
      const id = makeId();

      // Find matching project for color/name defaults
      const project = PROJECTS.find((p) => p.cwd === opts.cwd);
      const name = opts.name ?? project?.name ?? opts.cwd.split("/").pop() ?? "chat";
      const color = opts.color ?? project?.color ?? COLORS[terminalCounter % COLORS.length];

      const terminal: Terminal = {
        id,
        name,
        cwd: opts.cwd,
        color,
        sessionId: opts.sessionId ?? null,
        messages: opts.sessionId
          ? [{ id: msgId(), role: "system" as const, content: `Resumed session ${opts.sessionId.slice(0, 8)}...`, timestamp: Date.now() }]
          : [],
        status: "idle",
        taskId: null,
        unread: false,
        persona: opts.persona,
        personaPrompt: opts.personaPrompt,
      };

      setTerminals((prev) => [...prev, terminal]);
      setActiveId(id);
      return id;
    },
    []
  );

  const switchTerminal = useCallback((id: string) => {
    setActiveId(id);
    setTerminals((prev) =>
      prev.map((t) => (t.id === id ? { ...t, unread: false } : t)),
    );
  }, []);

  const closeTerminal = useCallback(
    (id: string) => {
      setTerminals((prev) => {
        const next = prev.filter((t) => t.id !== id);
        if (activeId === id && next.length > 0) {
          setActiveId(next[next.length - 1].id);
        } else if (next.length === 0) {
          setActiveId("");
        }
        return next;
      });
    },
    [activeId],
  );

  const addInboxItem = useCallback(
    (terminal: Terminal, message: ChatMessage) => {
      setInbox((prev) => {
        const item: InboxItem = {
          terminalId: terminal.id,
          terminalName: terminal.name,
          color: terminal.color,
          message: extractPreview(message).slice(0, 120),
          timestamp: Date.now(),
        };
        return [item, ...prev].slice(0, 50);
      });
    },
    [],
  );

  const sendMessage = useCallback(
    async (text: string) => {
      // Read from refs to get the latest state (avoids stale closure)
      const currentActiveId = activeIdRef.current;
      const terminal = terminalsRef.current.find((t) => t.id === currentActiveId);
      if (!terminal || terminal.status === "streaming") return;

      const userMsg: ChatMessage = {
        id: msgId(),
        role: "user",
        content: text,
        timestamp: Date.now(),
      };

      const assistantMsg: ChatMessage = {
        id: msgId(),
        role: "assistant",
        content: [],
        timestamp: Date.now(),
      };

      setTerminals((prev) =>
        prev.map((t) =>
          t.id === currentActiveId
            ? {
                ...t,
                messages: [...t.messages, userMsg, assistantMsg],
                status: "streaming" as const,
              }
            : t,
        ),
      );

      try {
        const taskBody: Record<string, unknown> = {
          type: "coding",
          prompt: text,
          cwd: terminal.cwd,
          stream: true,
          sessionId: terminal.sessionId ?? undefined,
        };

        // Pass persona prompt as a proper system prompt override
        if (terminal.personaPrompt) {
          taskBody.systemPrompt = terminal.personaPrompt;
        }

        const res = await api<{ id: string; status: string }>("/tasks", {
          method: "POST",
          body: JSON.stringify(taskBody),
        });

        const taskId = res.id;

        setTerminals((prev) =>
          prev.map((t) =>
            t.id === currentActiveId ? { ...t, taskId } : t,
          ),
        );

        if (eventSourceRef.current) {
          eventSourceRef.current.close();
        }

        const source = new EventSource(sseUrl(`/tasks/${taskId}/stream`));
        eventSourceRef.current = source;

        // Capture terminal ID for use in SSE callbacks (stable reference)
        const boundTerminalId = currentActiveId;
        const currentAssistantMsgId = assistantMsg.id;

        source.onmessage = (event) => {
          try {
            const parsed = JSON.parse(event.data);
            const { type, data } = parsed;

            if (type === "init" && data?.sessionId) {
              setTerminals((prev) =>
                prev.map((t) =>
                  t.id === boundTerminalId
                    ? { ...t, sessionId: data.sessionId }
                    : t,
                ),
              );
            }

            if (type === "assistant" && data?.content) {
              const blocks = data.content as ContentBlock[];
              setTerminals((prev) =>
                prev.map((t) => {
                  if (t.id !== boundTerminalId) return t;
                  const msgs = [...t.messages];
                  const idx = msgs.findIndex(
                    (m) => m.id === currentAssistantMsgId,
                  );
                  if (idx >= 0) {
                    const existing = msgs[idx].content as ContentBlock[];
                    msgs[idx] = {
                      ...msgs[idx],
                      content: [...existing, ...blocks],
                    };
                  }
                  return {
                    ...t,
                    messages: msgs,
                    unread: t.id !== activeIdRef.current ? true : t.unread,
                  };
                }),
              );

              // Inbox notification
              const termRef = terminalsRef.current.find((t) => t.id === boundTerminalId);
              if (termRef) {
                const textBlock = blocks.find(
                  (b): b is { type: "text"; text: string } => b.type === "text",
                );
                if (textBlock) {
                  addInboxItem(termRef, {
                    id: currentAssistantMsgId,
                    role: "assistant",
                    content: blocks,
                    timestamp: Date.now(),
                  });
                }
              }
            }

            if (type === "result") {
              const sessionId = data?.sessionId;
              setTerminals((prev) =>
                prev.map((t) =>
                  t.id === boundTerminalId
                    ? {
                        ...t,
                        status: "idle" as const,
                        taskId: null,
                        sessionId: sessionId ?? t.sessionId,
                      }
                    : t,
                ),
              );
              source.close();
              eventSourceRef.current = null;
            }

            if (type === "error" || type === "cancelled") {
              const errorText =
                data?.error ?? (type === "cancelled" ? "Cancelled" : "Error");
              setTerminals((prev) =>
                prev.map((t) => {
                  if (t.id !== boundTerminalId) return t;
                  const errorMsg: ChatMessage = {
                    id: msgId(),
                    role: "system",
                    content: errorText,
                    timestamp: Date.now(),
                  };
                  return {
                    ...t,
                    messages: [...t.messages, errorMsg],
                    status: "idle" as const,
                    taskId: null,
                  };
                }),
              );
              source.close();
              eventSourceRef.current = null;
            }
          } catch {
            // skip malformed events
          }
        };

        source.onerror = () => {
          setTerminals((prev) =>
            prev.map((t) =>
              t.id === boundTerminalId
                ? { ...t, status: "idle" as const, taskId: null }
                : t,
            ),
          );
          source.close();
          eventSourceRef.current = null;
        };
      } catch (err) {
        const errorText =
          err instanceof Error ? err.message : "Failed to submit task";
        setTerminals((prev) =>
          prev.map((t) => {
            if (t.id !== currentActiveId) return t;
            const errorMsg: ChatMessage = {
              id: msgId(),
              role: "system",
              content: errorText,
              timestamp: Date.now(),
            };
            return {
              ...t,
              messages: [...t.messages, errorMsg],
              status: "error" as const,
              taskId: null,
            };
          }),
        );
      }
    },
    [addInboxItem],
  );

  const cancelTask = useCallback(async () => {
    const terminal = terminalsRef.current.find((t) => t.id === activeIdRef.current);
    if (!terminal?.taskId) return;
    try {
      await api(`/tasks/${terminal.taskId}/cancel`, { method: "POST" });
    } catch {
      // best effort
    }
  }, []);

  const activeTerminal = terminals.find((t) => t.id === activeId) ?? null;

  // Count of active streaming terminals (for sidebar badge)
  const streamingCount = terminals.filter((t) => t.status === "streaming").length;

  return {
    terminals,
    activeId,
    activeTerminal,
    inbox,
    streamingCount,
    createTerminal,
    switchTerminal,
    closeTerminal,
    sendMessage,
    cancelTask,
  };
}
