import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { api } from "../../lib/api.ts";
import { useToast } from "../../contexts/ToastContext.tsx";
import { useConfirm } from "../../contexts/ConfirmContext.tsx";
import { Card, CardHeader, CardTitle, Badge, Button } from "../ui/index.ts";

interface Notification {
  id: string;
  type: "task" | "deploy" | "error" | "git" | "system" | "agent";
  title: string;
  message: string;
  source?: string;
  timestamp: string;
  read: boolean;
}

interface FeedData {
  notifications: Notification[];
  unread: number;
  total: number;
}

const TYPE_BADGES: Record<string, { variant: "success" | "warning" | "danger" | "info" | "purple" | "default"; label: string }> = {
  task: { variant: "info", label: "Task" },
  deploy: { variant: "success", label: "Deploy" },
  error: { variant: "danger", label: "Error" },
  git: { variant: "purple", label: "Git" },
  system: { variant: "warning", label: "System" },
  agent: { variant: "info", label: "Agent" },
};

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function NotificationsPage() {
  const { data, error, loading, refetch } = useApi<FeedData>("/notifications?limit=100", 15_000);
  const [filter, setFilter] = useState<string>("all");
  const { toast } = useToast();
  const confirm = useConfirm();

  const markAllRead = async () => {
    try {
      await api("/notifications/read-all", { method: "POST" });
      refetch();
    } catch (err: any) {
      toast(err.message || "Failed to mark as read", "error");
    }
  };

  const clearAll = async () => {
    if (!await confirm({ message: "Clear all stored notifications?", variant: "warning", confirmLabel: "Clear" })) return;
    try {
      await api("/notifications/clear", { method: "DELETE" });
      refetch();
    } catch (err: any) {
      toast(err.message || "Failed to clear notifications", "error");
    }
  };

  const filtered = data?.notifications.filter((n) =>
    filter === "all" ? true :
    filter === "unread" ? !n.read :
    n.type === filter
  ) ?? [];

  const filters = ["all", "unread", "task", "error", "system", "deploy", "agent"];

  return (
    <div className="space-y-4 max-w-4xl">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-bold text-fg">Activity Feed</h2>
          {data && data.unread > 0 && (
            <Badge variant="danger">{data.unread} unread</Badge>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="secondary" onClick={markAllRead}>
            Mark All Read
          </Button>
          <Button size="sm" variant="ghost" onClick={clearAll}>
            Clear
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-1 flex-wrap">
        {filters.map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`text-xs px-2.5 py-1 rounded-lg border transition-colors capitalize ${
              filter === f
                ? "border-blue/60 bg-blue/10 text-blue"
                : "border-border text-fg-dim hover:border-blue/30 hover:text-fg"
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {/* Notifications */}
      {loading && !data ? (
        <div className="text-sm text-fg-dim py-8 text-center">Loading activity...</div>
      ) : filtered.length === 0 ? (
        <Card>
          <div className="text-sm text-fg-dim py-8 text-center">No activity to show</div>
        </Card>
      ) : (
        <div className="space-y-1.5">
          {filtered.map((n) => {
            const badge = TYPE_BADGES[n.type] || TYPE_BADGES.system;
            return (
              <Card key={n.id}>
                <div className={`flex items-start gap-3 p-3 ${!n.read ? "border-l-2 border-l-blue" : ""}`}>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <Badge variant={badge.variant}>{badge.label}</Badge>
                      <span className="text-sm font-medium text-fg truncate">{n.title}</span>
                      <span className="text-[10px] text-fg-dark ml-auto shrink-0">{timeAgo(n.timestamp)}</span>
                    </div>
                    <p className="text-xs text-fg-dim truncate">{n.message}</p>
                    {n.source && (
                      <span className="text-[10px] text-fg-dark mt-1 inline-block">via {n.source}</span>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
