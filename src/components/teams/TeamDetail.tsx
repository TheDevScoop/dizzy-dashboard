import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { api } from "../../lib/api.ts";
import { useConfirm } from "../../contexts/ConfirmContext.tsx";
import { Button, Spinner } from "../ui/index.ts";
import { TeamMembers } from "./TeamMembers.tsx";
import { TeamTaskList } from "./TeamTaskList.tsx";
import { TeamMessages } from "./TeamMessages.tsx";

const TABS = ["Members", "Tasks", "Messages"] as const;
type Tab = (typeof TABS)[number];

export function TeamDetail({
  teamName,
  onBack,
}: {
  teamName: string;
  onBack: () => void;
}) {
  const [tab, setTab] = useState<Tab>("Tasks");
  const { data: team, loading, refetch } = useApi<any>(`/teams/${teamName}`, 3000);
  const confirm = useConfirm();

  const handleDelete = async () => {
    if (!await confirm({ message: `Delete team "${teamName}"? This removes all team data and tasks.`, variant: "danger", confirmLabel: "Delete" })) return;
    await api(`/teams/${teamName}`, { method: "DELETE" });
    onBack();
  };

  if (loading) return <Spinner />;
  if (!team) return <p className="text-fg-dim">Team not found</p>;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={onBack}>
          ← Back
        </Button>
        <div className="flex-1">
          <h2 className="text-lg font-semibold text-fg">{team.name}</h2>
          {team.description && (
            <p className="text-sm text-fg-dim">{team.description}</p>
          )}
        </div>
        <Button variant="danger" size="sm" onClick={handleDelete}>
          Delete Team
        </Button>
      </div>

      <div className="flex gap-1 border-b border-border pb-0">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-3 py-1.5 text-sm rounded-t-md transition-colors ${
              tab === t
                ? "bg-bg-dark text-fg border border-border border-b-transparent font-medium -mb-px"
                : "text-fg-dim hover:text-fg"
            }`}
          >
            {t}
            {t === "Members" && team.members?.length > 0 && (
              <span className="ml-1.5 text-xs text-fg-dark">({team.members.length})</span>
            )}
            {t === "Tasks" && team.tasks?.length > 0 && (
              <span className="ml-1.5 text-xs text-fg-dark">({team.tasks.length})</span>
            )}
            {t === "Messages" && team.messages?.length > 0 && (
              <span className="ml-1.5 text-xs text-fg-dark">({team.messages.length})</span>
            )}
          </button>
        ))}
      </div>

      <div>
        {tab === "Members" && <TeamMembers members={team.members || []} />}
        {tab === "Tasks" && (
          <TeamTaskList
            tasks={team.tasks || []}
            teamName={teamName}
            members={team.members}
            onRefresh={refetch}
          />
        )}
        {tab === "Messages" && (
          <TeamMessages messages={team.messages || []} members={team.members} />
        )}
      </div>
    </div>
  );
}
