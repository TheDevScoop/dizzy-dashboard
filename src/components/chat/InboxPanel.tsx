import type { InboxItem, Terminal } from "./types.ts";

interface Props {
  inbox: InboxItem[];
  terminals: Terminal[];
  onSwitch: (terminalId: string) => void;
}

function timeAgo(ts: number): string {
  const diff = Date.now() - ts;
  const secs = Math.floor(diff / 1000);
  if (secs < 60) return "now";
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h`;
}

export function InboxPanel({ inbox, terminals, onSwitch }: Props) {
  if (inbox.length === 0 && terminals.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center p-4">
        <p className="text-xs text-fg-dark text-center">
          No messages yet.
          <br />
          Create a terminal to start.
        </p>
      </div>
    );
  }

  // Show latest message per terminal, sorted by most recent
  const latestByTerminal = new Map<string, InboxItem>();
  for (const item of inbox) {
    if (!latestByTerminal.has(item.terminalId)) {
      latestByTerminal.set(item.terminalId, item);
    }
  }
  const entries = Array.from(latestByTerminal.values());

  return (
    <div className="flex-1 overflow-y-auto">
      {entries.map((item) => {
        const terminal = terminals.find((t) => t.id === item.terminalId);
        return (
          <button
            key={item.terminalId + item.timestamp}
            type="button"
            onClick={() => onSwitch(item.terminalId)}
            className="w-full flex items-start gap-2 px-3 py-2.5 text-left hover:bg-bg-highlight transition-colors border-b border-border cursor-pointer"
          >
            <span
              className="inline-block w-2 h-2 rounded-full mt-1.5 shrink-0"
              style={{ backgroundColor: item.color }}
            />
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-fg">
                  {item.terminalName}
                </span>
                <span className="text-xs text-fg-dark shrink-0">
                  {timeAgo(item.timestamp)}
                </span>
              </div>
              <p className="text-xs text-fg-dim truncate mt-0.5">
                {item.message}
              </p>
            </div>
            {terminal?.unread && (
              <span
                className="w-1.5 h-1.5 rounded-full mt-1.5 shrink-0"
                style={{ backgroundColor: item.color }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
