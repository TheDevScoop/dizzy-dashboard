import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { Card, CardHeader, CardTitle, Badge, Button, StatusDot, Spinner } from "../ui/index.ts";
import { api } from "../../lib/api.ts";

interface ProjectInfo {
  name: string;
  path: string;
  description: string;
  hasClaudeMd: boolean;
  git: {
    branch: string;
    dirty: boolean;
    changedFiles: number;
    lastCommit: string;
  } | null;
}

export function ProjectsPage() {
  const { data: projects, loading, refetch } = useApi<ProjectInfo[]>("/projects", 10000);
  const [editing, setEditing] = useState<string | null>(null);
  const [claudeMd, setClaudeMd] = useState("");
  const [loadingMd, setLoadingMd] = useState(false);

  const openEditor = async (name: string) => {
    setLoadingMd(true);
    try {
      const res = await api<{ content: string | null }>(`/projects/${name}/claude-md`);
      setClaudeMd(res.content ?? "");
      setEditing(name);
    } finally {
      setLoadingMd(false);
    }
  };

  const saveMd = async () => {
    if (!editing) return;
    await api(`/projects/${editing}/claude-md`, {
      method: "PUT",
      body: JSON.stringify({ content: claudeMd }),
    });
    setEditing(null);
    refetch();
  };

  const launchProject = async (name: string) => {
    await api(`/tmux/open/${name}`, { method: "POST" });
  };

  if (loading) return <Spinner />;

  return (
    <div className="space-y-6 max-w-6xl">
      <h2 className="text-lg font-bold text-fg">Projects</h2>

      <div className="grid grid-cols-2 gap-4">
        {projects?.map((p) => (
          <Card key={p.name}>
            <CardHeader>
              <div>
                <CardTitle>{p.name}</CardTitle>
                <p className="text-xs text-fg-dim mt-0.5">{p.description}</p>
              </div>
              <div className="flex items-center gap-2">
                {p.hasClaudeMd && <Badge variant="purple">CLAUDE.md</Badge>}
                <Button size="sm" onClick={() => launchProject(p.name)}>
                  Launch
                </Button>
              </div>
            </CardHeader>

            <p className="text-xs text-fg-dark mb-3 font-mono">{p.path}</p>

            {p.git && (
              <div className="flex items-center gap-3 text-xs">
                <Badge variant="info">{p.git.branch}</Badge>
                {p.git.dirty ? (
                  <Badge variant="warning">{p.git.changedFiles} changed</Badge>
                ) : (
                  <Badge variant="success">clean</Badge>
                )}
                <span className="text-fg-dim truncate flex-1">{p.git.lastCommit}</span>
              </div>
            )}

            {!p.git && (
              <span className="text-xs text-fg-dark">Not a git repo</span>
            )}

            <div className="mt-3 pt-3 border-t border-border flex gap-2">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => openEditor(p.name)}
              >
                {p.hasClaudeMd ? "Edit CLAUDE.md" : "Create CLAUDE.md"}
              </Button>
            </div>
          </Card>
        ))}
      </div>

      {/* CLAUDE.md Editor Modal */}
      {editing && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-8">
          <div className="bg-bg rounded-lg border border-border w-full max-w-3xl max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between p-4 border-b border-border">
              <h3 className="text-sm font-bold">
                CLAUDE.md — {editing}
              </h3>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
                <Button size="sm" onClick={saveMd}>
                  Save
                </Button>
              </div>
            </div>
            <textarea
              className="flex-1 p-4 bg-bg-dark text-sm font-mono text-fg resize-none focus:outline-none"
              value={claudeMd}
              onChange={(e) => setClaudeMd(e.target.value)}
              spellCheck={false}
            />
          </div>
        </div>
      )}
    </div>
  );
}
