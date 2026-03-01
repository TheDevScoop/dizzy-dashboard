import { useChat } from "../../contexts/ChatContext.tsx";
import { Card, CardHeader, CardTitle, Badge } from "../ui/index.ts";

// Claude model context limits (tokens)
const CONTEXT_LIMITS: Record<string, number> = {
  "claude-opus-4":   200_000,
  "claude-sonnet-4": 200_000,
  "claude-haiku-4":  200_000,
  default:           200_000,
};

// Rough token estimate per message type
const AVG_TOKENS_USER      = 400;
const AVG_TOKENS_ASSISTANT = 1_800;
const AVG_TOKENS_TOOL      = 600;

function estimateTokens(messages: any[]): number {
  let total = 0;
  for (const msg of messages) {
    if (msg.role === "user") {
      total += AVG_TOKENS_USER;
      if (Array.isArray(msg.content)) {
        // tool_result blocks are larger
        total += msg.content.filter((b: any) => b.type === "tool_result").length * AVG_TOKENS_TOOL;
      }
    } else if (msg.role === "assistant") {
      total += AVG_TOKENS_ASSISTANT;
      if (Array.isArray(msg.content)) {
        total += msg.content.filter((b: any) => b.type === "tool_use").length * AVG_TOKENS_TOOL;
      }
    }
  }
  return total;
}

function pctColor(pct: number): string {
  if (pct < 50) return "bg-green";
  if (pct < 75) return "bg-yellow";
  if (pct < 90) return "bg-orange";
  return "bg-red";
}

function pctTextColor(pct: number): string {
  if (pct < 50) return "text-green";
  if (pct < 75) return "text-yellow";
  if (pct < 90) return "text-orange";
  return "text-red";
}

function fmt(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export function ContextWindowViz() {
  const { terminals } = useChat();

  if (terminals.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Context Windows</CardTitle>
          <Badge variant="default">0</Badge>
        </CardHeader>
        <p className="text-xs text-fg-dim text-center py-4">No active sessions</p>
      </Card>
    );
  }

  const limit = CONTEXT_LIMITS.default;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Context Windows</CardTitle>
        <Badge variant="info">{terminals.length} sessions</Badge>
      </CardHeader>
      <div className="space-y-3">
        {terminals.map((t) => {
          const estimated = estimateTokens(t.messages);
          const pct = Math.min(Math.round((estimated / limit) * 100), 100);
          const barColor = pctColor(pct);
          const textColor = pctTextColor(pct);
          const userMsgs = t.messages.filter((m) => m.role === "user").length;
          const asstMsgs = t.messages.filter((m) => m.role === "assistant").length;

          return (
            <div key={t.id}>
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: t.color }} />
                  <span className="text-xs text-fg truncate max-w-[180px]">{t.name}</span>
                  {t.status === "streaming" && (
                    <span className="w-1.5 h-1.5 rounded-full bg-blue animate-pulse shrink-0" />
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-fg-dark">
                    {userMsgs}u / {asstMsgs}a msgs
                  </span>
                  <span className={`text-[10px] font-medium ${textColor}`}>
                    ~{fmt(estimated)} / {fmt(limit)}
                  </span>
                  <span className={`text-[10px] font-bold ${textColor}`}>{pct}%</span>
                </div>
              </div>
              <div className="h-1.5 bg-bg-dark rounded-full overflow-hidden border border-border/50">
                <div
                  className={`h-full rounded-full transition-all ${barColor}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              {pct >= 80 && (
                <p className="text-[10px] text-orange mt-0.5">
                  ⚠ Context nearing limit — consider starting a new session
                </p>
              )}
            </div>
          );
        })}
        <p className="text-[10px] text-fg-dark">
          Estimates based on avg message size · 200K token max context
        </p>
      </div>
    </Card>
  );
}
