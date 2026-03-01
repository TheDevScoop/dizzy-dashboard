import { Badge } from "../ui/index.ts";

interface Member {
  name: string;
  agentId?: string;
  agentType?: string;
  model?: string;
  color?: string;
  cwd?: string;
  joinedAt?: string;
  planModeRequired?: boolean;
}

function timeAgo(ts: string): string {
  const diff = Date.now() - new Date(ts).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export function TeamMembers({ members }: { members: Member[] }) {
  if (!members?.length) {
    return (
      <div className="text-center py-8">
        <p className="text-fg-dim text-sm">No members in this team</p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {members.map((m) => (
        <div
          key={m.agentId || m.name}
          className="flex items-center gap-3 p-3 rounded-md bg-bg-dark border border-border"
        >
          <span
            className="w-2.5 h-2.5 rounded-full shrink-0"
            style={{ backgroundColor: m.color || "var(--color-fg-dim)" }}
          />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-medium text-fg">{m.name}</span>
              {m.model && <Badge variant="info">{m.model}</Badge>}
              {m.agentType && <Badge variant="default">{m.agentType}</Badge>}
              {m.planModeRequired && <Badge variant="purple">plan mode</Badge>}
            </div>
            <div className="flex items-center gap-3 mt-0.5">
              {m.cwd && (
                <span className="text-xs text-fg-dark font-mono truncate">{m.cwd}</span>
              )}
              {m.joinedAt && (
                <span className="text-xs text-fg-dark">joined {timeAgo(m.joinedAt)}</span>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
