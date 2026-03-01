import { useState, useRef, useEffect, useCallback } from "react";
import { api } from "../../lib/api.ts";
import { Card, CardHeader, CardTitle, Badge } from "../ui/index.ts";
import { useToast } from "../../contexts/ToastContext.tsx";

interface ExecResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  cwd: string;
  cmd: string;
}

interface HistoryEntry {
  id: number;
  cmd: string;
  cwd: string;
  stdout: string;
  stderr: string;
  exitCode: number;
  timestamp: Date;
}

const PROJECTS = [
  { name: "milady", path: "/opt/apps/milady" },
  { name: "dashboard", path: "/opt/apps/dizzy-dashboard" },
  { name: "agent-svc", path: "/opt/apps/dizzy-dashboard/agent-service" },
  { name: "plugin", path: "/opt/apps/milady-claude-plugin" },
  { name: "polymarket", path: "/opt/apps/polymarket-agents" },
  { name: "root", path: "/root" },
];

const SHORTCUTS = ["ls", "git status", "git log --oneline -10", "pm2 list", "df -h", "free -h"];

let nextId = 1;

export function EmbeddedTerminal() {
  const [cwd, setCwd] = useState("/opt/apps/milady");
  const [input, setInput] = useState("");
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [running, setRunning] = useState(false);
  const [cmdHistory, setCmdHistory] = useState<string[]>([]);
  const [cmdIndex, setCmdIndex] = useState(-1);
  const outputRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  // Auto-scroll to bottom
  useEffect(() => {
    if (outputRef.current) {
      outputRef.current.scrollTop = outputRef.current.scrollHeight;
    }
  }, [history]);

  const runCmd = useCallback(async (cmd: string) => {
    const trimmed = cmd.trim();
    if (!trimmed) return;

    // Handle cd locally for UX
    if (trimmed.startsWith("cd ")) {
      const target = trimmed.slice(3).trim();
      let newCwd = target;
      if (!target.startsWith("/")) {
        newCwd = `${cwd}/${target}`;
      }
      // Normalize path
      const parts = newCwd.split("/").filter(Boolean);
      const resolved: string[] = [];
      for (const part of parts) {
        if (part === "..") resolved.pop();
        else if (part !== ".") resolved.push(part);
      }
      setCwd("/" + resolved.join("/"));
      setCmdHistory((h) => [trimmed, ...h.slice(0, 99)]);
      setCmdIndex(-1);
      setInput("");
      return;
    }

    if (trimmed === "clear") {
      setHistory([]);
      setInput("");
      setCmdHistory((h) => [trimmed, ...h.slice(0, 99)]);
      setCmdIndex(-1);
      return;
    }

    setRunning(true);
    const entry: HistoryEntry = {
      id: nextId++,
      cmd: trimmed,
      cwd,
      stdout: "",
      stderr: "",
      exitCode: 0,
      timestamp: new Date(),
    };

    setCmdHistory((h) => [trimmed, ...h.slice(0, 99)]);
    setCmdIndex(-1);
    setInput("");

    try {
      const result = await api<ExecResult>("/terminal/exec", {
        method: "POST",
        body: JSON.stringify({ cmd: trimmed, cwd }),
      });
      entry.stdout = result.stdout;
      entry.stderr = result.stderr;
      entry.exitCode = result.exitCode;
      // Update cwd if command changed it (heuristic via pwd)
    } catch (err: any) {
      entry.stderr = `Error: ${err.message}`;
      entry.exitCode = 1;
      toast(err.message, "error");
    } finally {
      setRunning(false);
      setHistory((h) => [...h, entry]);
    }
  }, [cwd, toast]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      runCmd(input);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const next = Math.min(cmdIndex + 1, cmdHistory.length - 1);
      setCmdIndex(next);
      setInput(cmdHistory[next] ?? "");
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = Math.max(cmdIndex - 1, -1);
      setCmdIndex(next);
      setInput(next === -1 ? "" : cmdHistory[next] ?? "");
    } else if (e.key === "l" && e.ctrlKey) {
      e.preventDefault();
      setHistory([]);
    }
  };

  const shortCwd = cwd.replace("/opt/apps/", "~/").replace("/root", "~");

  return (
    <Card padding={false}>
      <div className="px-4 pt-4 pb-2">
        <CardHeader>
          <div className="flex items-center gap-2">
            <CardTitle>Terminal</CardTitle>
            {running && (
              <Badge variant="info">running</Badge>
            )}
          </div>
          <div className="flex items-center gap-1">
            {PROJECTS.map((p) => (
              <button
                key={p.path}
                type="button"
                onClick={() => setCwd(p.path)}
                className={`text-[10px] px-2 py-0.5 rounded border transition-colors ${
                  cwd === p.path
                    ? "border-green/60 bg-green/10 text-green"
                    : "border-border text-fg-dark hover:border-green/40 hover:text-fg"
                }`}
              >
                {p.name}
              </button>
            ))}
          </div>
        </CardHeader>
      </div>

      {/* Shortcuts */}
      <div className="px-4 pb-2 flex flex-wrap gap-1">
        {SHORTCUTS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => runCmd(s)}
            disabled={running}
            className="text-[10px] px-2 py-0.5 rounded bg-bg-dark border border-border text-fg-dim hover:text-fg hover:border-green/40 transition-colors font-mono"
          >
            {s}
          </button>
        ))}
      </div>

      {/* Output */}
      <div
        ref={outputRef}
        className="mx-4 mb-2 bg-bg-dark rounded-lg border border-border overflow-y-auto font-mono text-xs"
        style={{ height: "280px" }}
        onClick={() => inputRef.current?.focus()}
      >
        {history.length === 0 ? (
          <div className="p-3 text-fg-dark">
            <p>Embedded shell · type a command or use shortcuts above</p>
            <p className="mt-0.5 text-[10px]">↑↓ history · Ctrl+L clear</p>
          </div>
        ) : (
          <div className="p-2 space-y-2">
            {history.map((entry) => (
              <div key={entry.id}>
                {/* Prompt line */}
                <div className="flex items-center gap-1 text-[10px]">
                  <span className="text-green">dizzy</span>
                  <span className="text-fg-dark">:</span>
                  <span className="text-blue">{entry.cwd.replace("/opt/apps/", "~/").replace("/root", "~")}</span>
                  <span className="text-fg-dim">$</span>
                  <span className="text-fg">{entry.cmd}</span>
                </div>
                {/* stdout */}
                {entry.stdout && (
                  <pre className="text-fg whitespace-pre-wrap break-all leading-relaxed pl-2 mt-0.5">
                    {entry.stdout}
                  </pre>
                )}
                {/* stderr */}
                {entry.stderr && (
                  <pre className="text-red whitespace-pre-wrap break-all leading-relaxed pl-2 mt-0.5">
                    {entry.stderr}
                  </pre>
                )}
                {/* exit code indicator */}
                {entry.exitCode !== 0 && (
                  <span className="text-[9px] text-red pl-2">exit {entry.exitCode}</span>
                )}
              </div>
            ))}
            {running && (
              <div className="flex items-center gap-1.5 text-[10px] text-fg-dim">
                <span className="w-1.5 h-1.5 rounded-full bg-green animate-pulse" />
                running…
              </div>
            )}
          </div>
        )}
      </div>

      {/* Input bar */}
      <div className="px-4 pb-4">
        <div className="flex items-center gap-2 bg-bg-dark rounded-lg border border-border px-3 py-2 focus-within:border-green/50 transition-colors">
          <span className="text-[10px] text-green shrink-0 font-mono">{shortCwd} $</span>
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={running}
            placeholder={running ? "running…" : "type a command"}
            autoComplete="off"
            spellCheck={false}
            className="flex-1 bg-transparent text-xs font-mono text-fg outline-none placeholder-fg-dark disabled:opacity-50"
          />
          {running && (
            <span className="w-2 h-2 rounded-full bg-green animate-pulse shrink-0" />
          )}
        </div>
      </div>
    </Card>
  );
}
