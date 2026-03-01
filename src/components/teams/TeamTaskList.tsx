import { useState } from "react";
import { api } from "../../lib/api.ts";
import { Badge, Button, Input, Textarea } from "../ui/index.ts";

interface Task {
  id: string;
  subject: string;
  description?: string;
  status: string;
  owner?: string;
  activeForm?: string;
  blocks?: string[];
  blockedBy?: string[];
  metadata?: Record<string, any>;
}

const STATUS_VARIANT: Record<string, "default" | "warning" | "success" | "danger"> = {
  pending: "default",
  in_progress: "warning",
  completed: "success",
  deleted: "danger",
};

const STATUS_OPTIONS = ["pending", "in_progress", "completed"];

export function TeamTaskList({
  tasks,
  teamName,
  members,
  onRefresh,
}: {
  tasks: Task[];
  teamName: string;
  members?: any[];
  onRefresh: () => void;
}) {
  const [filter, setFilter] = useState<string>("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [newSubject, setNewSubject] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [creating, setCreating] = useState(false);

  const filtered =
    filter === "all"
      ? tasks
      : tasks.filter((t) =>
          filter === "active" ? t.status === "in_progress" : t.status === filter
        );

  const getMemberColor = (owner?: string) => {
    const member = members?.find((m: any) => m.name === owner);
    return member?.color || undefined;
  };

  const updateStatus = async (taskId: string, status: string) => {
    await api(`/teams/${teamName}/tasks/${taskId}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    onRefresh();
  };

  const createTask = async () => {
    if (!newSubject.trim()) return;
    setCreating(true);
    try {
      await api(`/teams/${teamName}/tasks`, {
        method: "POST",
        body: JSON.stringify({ subject: newSubject, description: newDesc }),
      });
      setNewSubject("");
      setNewDesc("");
      onRefresh();
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex gap-1.5">
        {["all", "pending", "active", "completed"].map((f) => (
          <Button
            key={f}
            variant={filter === f ? "primary" : "ghost"}
            size="sm"
            onClick={() => setFilter(f)}
          >
            {f === "all" ? `All (${tasks.length})` : f === "active" ? `Active (${tasks.filter((t) => t.status === "in_progress").length})` : `${f.charAt(0).toUpperCase() + f.slice(1)} (${tasks.filter((t) => t.status === f).length})`}
          </Button>
        ))}
      </div>

      <div className="space-y-1">
        {filtered.length === 0 && (
          <p className="text-sm text-fg-dim py-4 text-center">No tasks match this filter</p>
        )}
        {filtered.map((t) => (
          <div key={t.id}>
            <div
              className="flex items-center gap-2 p-2.5 rounded-md bg-bg-dark border border-border cursor-pointer hover:bg-bg-highlight transition-colors"
              onClick={() => setExpanded(expanded === t.id ? null : t.id)}
            >
              <Badge variant={STATUS_VARIANT[t.status] || "default"}>{t.status.replace("_", " ")}</Badge>
              <span className="text-xs text-fg-dark font-mono">#{t.id}</span>
              <span className="text-sm text-fg flex-1 truncate">{t.subject}</span>
              {t.owner && (
                <span className="flex items-center gap-1.5">
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ backgroundColor: getMemberColor(t.owner) || "var(--color-fg-dim)" }}
                  />
                  <span className="text-xs text-fg-dim">{t.owner}</span>
                </span>
              )}
              {t.blockedBy && t.blockedBy.length > 0 && (
                <Badge variant="danger">blocked</Badge>
              )}
            </div>

            {expanded === t.id && (
              <div className="ml-4 p-3 border-l-2 border-border space-y-2">
                {t.description && (
                  <p className="text-xs text-fg-dim whitespace-pre-wrap">{t.description}</p>
                )}
                {t.activeForm && (
                  <p className="text-xs text-fg-dark italic">{t.activeForm}</p>
                )}
                {t.blocks && t.blocks.length > 0 && (
                  <p className="text-xs text-fg-dark">
                    Blocks: {t.blocks.map((b) => `#${b}`).join(", ")}
                  </p>
                )}
                {t.blockedBy && t.blockedBy.length > 0 && (
                  <p className="text-xs text-fg-dark">
                    Blocked by: {t.blockedBy.map((b) => `#${b}`).join(", ")}
                  </p>
                )}
                {t.metadata && Object.keys(t.metadata).length > 0 && (
                  <pre className="text-xs text-fg-dark font-mono bg-bg p-2 rounded">
                    {JSON.stringify(t.metadata, null, 2)}
                  </pre>
                )}
                <div className="flex gap-1.5 pt-1">
                  {STATUS_OPTIONS.filter((s) => s !== t.status).map((s) => (
                    <Button
                      key={s}
                      variant="ghost"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateStatus(t.id, s);
                      }}
                    >
                      {s.replace("_", " ")}
                    </Button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="border-t border-border pt-3 space-y-2">
        <p className="text-xs text-fg-dark">New Task</p>
        <Input
          placeholder="Subject"
          value={newSubject}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewSubject(e.target.value)}
          onKeyDown={(e: React.KeyboardEvent) => e.key === "Enter" && createTask()}
        />
        <Textarea
          placeholder="Description (optional)"
          value={newDesc}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setNewDesc(e.target.value)}
          className="min-h-[60px]"
        />
        <Button size="sm" onClick={createTask} disabled={!newSubject.trim() || creating}>
          {creating ? "Creating..." : "Create Task"}
        </Button>
      </div>
    </div>
  );
}
