import { useState, useMemo } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { Card, CardHeader, CardTitle, Badge, Button, Spinner, Input } from "../ui/index.ts";

interface TraceToolCall {
  id: string;
  name: string;
  inputPreview: string;
  outputPreview: string;
  input: any;
}

interface TraceTurn {
  index: number;
  role: "user" | "assistant" | "system";
  content: string;
  fullContent: string;
  toolCalls: TraceToolCall[];
  tokens: { input: number; output: number } | null;
  timestamp?: string;
}

interface TraceResult {
  id: string;
  turns: TraceTurn[];
  totalTokens: { input: number; output: number };
  filesAccessed: string[];
  toolUsage: { name: string; count: number }[];
  turnCount: number;
}

interface TraceViewerProps {
  sessionId: string;
  onClose: () => void;
}

const TOOL_ICONS: Record<string, string> = {
  Read: "\u{1F4C4}",
  Edit: "\u270F\uFE0F",
  Write: "\u{1F4DD}",
  Bash: "\u{1F4BB}",
  Grep: "\u{1F50D}",
  Glob: "\u{1F4C1}",
  Agent: "\u{1F916}",
  WebSearch: "\u{1F310}",
};

function getToolIcon(name: string): string {
  return TOOL_ICONS[name] || "\u{1F527}";
}

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

function TokenBar({ tokens }: { tokens: { input: number; output: number } }) {
  const total = tokens.input + tokens.output;
  if (total === 0) return null;
  const inputPct = (tokens.input / total) * 100;
  const outputPct = (tokens.output / total) * 100;
  return (
    <div className="flex items-center gap-2 text-xs text-fg-dim">
      <div className="flex h-1.5 rounded overflow-hidden bg-bg-dark flex-1 max-w-[120px]">
        <div className="bg-cyan" style={{ width: `${inputPct}%` }} />
        <div className="bg-magenta" style={{ width: `${outputPct}%` }} />
      </div>
      <span>{formatTokens(tokens.input)}in / {formatTokens(tokens.output)}out</span>
    </div>
  );
}

function ToolCallCard({ tool }: { tool: TraceToolCall }) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="bg-bg-dark rounded p-2 text-xs">
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex items-center gap-2 w-full text-left cursor-pointer"
      >
        <span>{getToolIcon(tool.name)}</span>
        <Badge variant="info">{tool.name}</Badge>
        <span className="text-fg-dim truncate flex-1">{tool.inputPreview}</span>
        <span className="text-fg-dark text-[10px]">{expanded ? "Show less" : "Show more"}</span>
      </button>
      {expanded && (
        <div className="mt-2 space-y-2">
          <div>
            <span className="text-fg-dim font-semibold">Input:</span>
            <pre className="text-xs font-mono bg-bg-dark rounded p-2 max-h-60 overflow-auto whitespace-pre-wrap mt-1 border border-border">
              {typeof tool.input === "string" ? tool.input : JSON.stringify(tool.input, null, 2)}
            </pre>
          </div>
          {tool.outputPreview && (
            <div>
              <span className="text-fg-dim font-semibold">Output:</span>
              <pre className="text-xs font-mono bg-bg-dark rounded p-2 max-h-60 overflow-auto whitespace-pre-wrap mt-1 border border-border">
                {tool.outputPreview}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function TurnCard({ turn }: { turn: TraceTurn }) {
  const [expanded, setExpanded] = useState(false);
  const isLong = turn.fullContent.length > 500;

  if (turn.role === "system") {
    return (
      <div className="text-xs text-fg-dark py-1 px-3 italic">
        system: {turn.content}
      </div>
    );
  }

  if (turn.role === "user") {
    return (
      <div className="border-l-2 border-blue pl-3 py-2">
        <div className="flex items-center gap-2 mb-1">
          <Badge variant="info">User</Badge>
          {turn.timestamp && (
            <span className="text-[10px] text-fg-dark">{new Date(turn.timestamp).toLocaleTimeString()}</span>
          )}
        </div>
        <div className="text-sm text-fg whitespace-pre-wrap">
          {expanded ? turn.fullContent : turn.content}
          {isLong && (
            <button
              onClick={() => setExpanded(!expanded)}
              className="ml-2 text-xs text-cyan hover:underline cursor-pointer"
            >
              {expanded ? "Show less" : "Show more"}
            </button>
          )}
        </div>
      </div>
    );
  }

  // Assistant turn
  return (
    <div className="py-2 space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Badge variant="purple">Assistant</Badge>
          {turn.timestamp && (
            <span className="text-[10px] text-fg-dark">{new Date(turn.timestamp).toLocaleTimeString()}</span>
          )}
        </div>
        {turn.tokens && <TokenBar tokens={turn.tokens} />}
      </div>

      {turn.fullContent && (
        <div className="text-sm text-fg-dim whitespace-pre-wrap">
          {expanded ? turn.fullContent : turn.content}
          {isLong && (
            <button
              onClick={() => setExpanded(!expanded)}
              className="ml-2 text-xs text-cyan hover:underline cursor-pointer"
            >
              {expanded ? "Show less" : "Show more"}
            </button>
          )}
        </div>
      )}

      {turn.toolCalls.length > 0 && (
        <div className="space-y-1.5">
          {turn.toolCalls.map((tool) => (
            <ToolCallCard key={tool.id} tool={tool} />
          ))}
        </div>
      )}
    </div>
  );
}

export function TraceViewer({ sessionId, onClose }: TraceViewerProps) {
  const { data: trace, loading, error } = useApi<TraceResult>(`/traces/${sessionId}`);
  const [search, setSearch] = useState("");

  const filteredTurns = useMemo(() => {
    if (!trace) return [];
    if (!search.trim()) return trace.turns;
    const q = search.toLowerCase();
    return trace.turns.filter(
      (t) =>
        t.fullContent.toLowerCase().includes(q) ||
        t.toolCalls.some(
          (tc) =>
            tc.name.toLowerCase().includes(q) ||
            tc.inputPreview.toLowerCase().includes(q)
        )
    );
  }, [trace, search]);

  if (loading) return <Spinner />;

  if (error) {
    return (
      <Card>
        <div className="text-center py-8">
          <p className="text-red text-sm">{error}</p>
          <Button size="sm" variant="secondary" onClick={onClose} className="mt-3">
            Back
          </Button>
        </div>
      </Card>
    );
  }

  if (!trace) return null;

  return (
    <div className="space-y-4 max-w-7xl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-bold text-fg">Trace Viewer</h2>
          <Badge>{trace.turnCount} turns</Badge>
          <Badge variant="info">{formatTokens(trace.totalTokens.input + trace.totalTokens.output)} tokens</Badge>
          <Badge variant="purple">{trace.filesAccessed.length} files</Badge>
        </div>
        <Button size="sm" variant="secondary" onClick={onClose}>
          Close
        </Button>
      </div>

      {/* Session ID */}
      <div className="text-xs font-mono text-fg-dark">{sessionId}</div>

      {/* Search */}
      <Input
        placeholder="Filter turns by content or tool name..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      <div className="flex gap-4">
        {/* Main timeline */}
        <div className="flex-1 space-y-2 min-w-0">
          {/* Tool usage summary */}
          {trace.toolUsage.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Tool Usage</CardTitle>
              </CardHeader>
              <div className="flex flex-wrap gap-2">
                {trace.toolUsage.map((t) => (
                  <Badge key={t.name} variant="default">
                    {getToolIcon(t.name)} {t.name} ({t.count})
                  </Badge>
                ))}
              </div>
            </Card>
          )}

          {/* Turns */}
          <Card padding={false}>
            <div className="divide-y divide-border">
              {filteredTurns.map((turn) => (
                <div
                  key={turn.index}
                  className={`px-4 ${turn.role === "system" ? "bg-bg" : ""}`}
                >
                  <TurnCard turn={turn} />
                </div>
              ))}
              {filteredTurns.length === 0 && (
                <div className="p-6 text-center text-sm text-fg-dim">
                  {search ? "No turns match your search" : "No turns found"}
                </div>
              )}
            </div>
          </Card>
        </div>

        {/* Files sidebar */}
        {trace.filesAccessed.length > 0 && (
          <div className="w-72 shrink-0 hidden lg:block">
            <Card>
              <CardHeader>
                <CardTitle>Files Accessed</CardTitle>
                <Badge>{trace.filesAccessed.length}</Badge>
              </CardHeader>
              <div className="space-y-1 max-h-[70vh] overflow-auto">
                {trace.filesAccessed.map((f) => (
                  <div
                    key={f}
                    className="text-xs font-mono text-fg-dim truncate hover:text-fg transition-colors"
                    title={f}
                  >
                    {f}
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
