import { useEffect, useRef } from "react";

interface Message {
  type?: string;
  content?: string;
  sender?: string;
  recipient?: string;
  summary?: string;
  timestamp?: string;
  _inbox?: string;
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

export function TeamMessages({
  messages,
  members,
}: {
  messages: Message[];
  members?: any[];
}) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const getColor = (name?: string) => {
    const member = members?.find((m: any) => m.name === name);
    return member?.color || "var(--color-fg-dim)";
  };

  if (!messages?.length) {
    return (
      <div className="text-center py-8">
        <p className="text-fg-dim text-sm">No messages yet</p>
        <p className="text-fg-dark text-xs mt-1">
          Messages between team members will appear here
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2 max-h-[500px] overflow-y-auto">
      {messages.map((msg, i) => (
        <div
          key={i}
          className="p-3 rounded-md bg-bg-dark border border-border"
        >
          <div className="flex items-center gap-2 mb-1">
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: getColor(msg.sender) }}
            />
            <span className="text-xs font-medium text-fg">{msg.sender || msg._inbox || "unknown"}</span>
            <span className="text-xs text-fg-dark">→</span>
            <span className="text-xs text-fg-dim">
              {msg.type === "broadcast" ? "all" : msg.recipient || msg._inbox || "?"}
            </span>
            {msg.timestamp && (
              <span className="text-xs text-fg-dark ml-auto">{timeAgo(msg.timestamp)}</span>
            )}
          </div>
          {msg.content && (
            <p className="text-sm text-fg-dim whitespace-pre-wrap pl-4">{msg.content}</p>
          )}
          {msg.summary && !msg.content && (
            <p className="text-sm text-fg-dim italic pl-4">{msg.summary}</p>
          )}
        </div>
      ))}
      <div ref={bottomRef} />
    </div>
  );
}
