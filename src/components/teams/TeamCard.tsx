import { Card, Badge, Button } from "../ui/index.ts";

interface TeamCardProps {
  team: {
    name: string;
    description?: string;
    members?: any[];
    memberCount?: number;
    taskStats?: {
      total: number;
      pending: number;
      in_progress: number;
      completed: number;
    };
    createdAt?: string;
  };
  onView: () => void;
  onDelete: () => void;
}

export function TeamCard({ team, onView, onDelete }: TeamCardProps) {
  const stats = team.taskStats || { total: 0, pending: 0, in_progress: 0, completed: 0 };
  const lead = team.members?.find((m: any) => m.agentType === "lead" || m.name?.includes("lead"));

  return (
    <Card className="flex flex-col group">
      <div className="flex items-center gap-2 mb-2">
        <span
          className="w-2.5 h-2.5 rounded-full shrink-0"
          style={{ backgroundColor: lead?.color || "var(--color-cyan)" }}
        />
        <span className="text-sm font-medium text-fg truncate flex-1">{team.name}</span>
        <Badge variant="info">{team.memberCount ?? team.members?.length ?? 0} members</Badge>
      </div>

      {team.description && (
        <p className="text-xs text-fg-dim line-clamp-2 mb-2">{team.description}</p>
      )}

      <div className="flex gap-1.5 flex-wrap mt-auto">
        {stats.pending > 0 && <Badge variant="default">{stats.pending} pending</Badge>}
        {stats.in_progress > 0 && <Badge variant="warning">{stats.in_progress} active</Badge>}
        {stats.completed > 0 && <Badge variant="success">{stats.completed} done</Badge>}
        {stats.total === 0 && <span className="text-xs text-fg-dark">No tasks</span>}
      </div>

      <div className="flex gap-1.5 mt-3 pt-3 border-t border-border opacity-0 group-hover:opacity-100 transition-opacity">
        <Button variant="ghost" size="sm" onClick={onView}>
          View
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={onDelete}
          className="text-red hover:text-red"
        >
          Delete
        </Button>
      </div>
    </Card>
  );
}
