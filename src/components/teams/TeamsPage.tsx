import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { api } from "../../lib/api.ts";
import { useConfirm } from "../../contexts/ConfirmContext.tsx";
import { Button, Spinner, Input, Modal } from "../ui/index.ts";
import { TeamCard } from "./TeamCard.tsx";
import { TeamDetail } from "./TeamDetail.tsx";

export function TeamsPage() {
  const [selectedTeam, setSelectedTeam] = useState<string | null>(null);
  const { data: teams, loading, refetch } = useApi<any[]>("/teams", 5000);
  const confirm = useConfirm();
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [creating, setCreating] = useState(false);

  const handleCreate = async () => {
    if (!newName.trim()) return;
    setCreating(true);
    try {
      await api("/teams", {
        method: "POST",
        body: JSON.stringify({ name: newName.trim(), description: newDesc }),
      });
      setShowCreate(false);
      setNewName("");
      setNewDesc("");
      refetch();
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (name: string) => {
    if (!await confirm({ message: `Delete team "${name}"? This removes all team data and tasks.`, variant: "danger", confirmLabel: "Delete" })) return;
    await api(`/teams/${name}`, { method: "DELETE" });
    refetch();
  };

  if (selectedTeam) {
    return (
      <TeamDetail
        teamName={selectedTeam}
        onBack={() => {
          setSelectedTeam(null);
          refetch();
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-fg">Teams</h1>
          <p className="text-sm text-fg-dim">
            Monitor and manage agent teams
          </p>
        </div>
        <Button size="sm" onClick={() => setShowCreate(true)}>
          + New Team
        </Button>
      </div>

      {loading && !teams ? (
        <Spinner />
      ) : teams?.length ? (
        <div className="grid grid-cols-3 gap-3">
          {teams.map((team) => (
            <TeamCard
              key={team.name}
              team={team}
              onView={() => setSelectedTeam(team.name)}
              onDelete={() => handleDelete(team.name)}
            />
          ))}
        </div>
      ) : (
        <div className="text-center py-12">
          <p className="text-fg-dim text-sm mb-2">No active teams</p>
          <p className="text-fg-dark text-xs mb-4">
            Teams are multi-agent coordination groups. Create one from Chat using the TeamCreate
            tool, or create one manually below.
          </p>
          <Button size="sm" onClick={() => setShowCreate(true)}>
            Create Team
          </Button>
        </div>
      )}

      <Modal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title="Create Team"
        size="sm"
      >
        <div className="space-y-3">
          <div>
            <label className="text-xs text-fg-dim block mb-1">Team Name</label>
            <Input
              placeholder="my-team"
              value={newName}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewName(e.target.value)}
              onKeyDown={(e: React.KeyboardEvent) => e.key === "Enter" && handleCreate()}
              autoFocus
            />
          </div>
          <div>
            <label className="text-xs text-fg-dim block mb-1">Description</label>
            <Input
              placeholder="What this team does..."
              value={newDesc}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setNewDesc(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" size="sm" onClick={() => setShowCreate(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleCreate} disabled={!newName.trim() || creating}>
              {creating ? "Creating..." : "Create"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
