import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { Card, CardHeader, CardTitle, Badge, Button, Spinner, Input, Modal } from "../ui/index.ts";
import { api } from "../../lib/api.ts";
import { GitHubTab } from "./GitHubTab.tsx";
import { ReviewTab } from "./ReviewTab.tsx";
import { ContextTab } from "./ContextTab.tsx";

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

type Tab = "projects" | "github" | "review" | "context";

export function ProjectsPage() {
  const { data: projects, loading, refetch } = useApi<ProjectInfo[]>("/projects", 10000);
  const [activeTab, setActiveTab] = useState<Tab>("projects");
  const [editing, setEditing] = useState<string | null>(null);
  const [claudeMd, setClaudeMd] = useState("");
  const [loadingMd, setLoadingMd] = useState(false);

  // Clone modal state
  const [showClone, setShowClone] = useState(false);
  const [cloneUrl, setCloneUrl] = useState("");
  const [cloneName, setCloneName] = useState("");
  const [cloneDesc, setCloneDesc] = useState("");
  const [cloning, setCloning] = useState(false);
  const [cloneError, setCloneError] = useState("");

  // Pull state
  const [pulling, setPulling] = useState<string | null>(null);

  // Remove confirm
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);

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

  const pullProject = async (name: string) => {
    setPulling(name);
    try {
      await api(`/projects/${name}/pull`, { method: "POST" });
      refetch();
    } finally {
      setPulling(null);
    }
  };

  const removeProject = async (name: string) => {
    await api(`/projects/${name}`, { method: "DELETE" });
    setConfirmRemove(null);
    refetch();
  };

  const openCloneModal = (url = "", name = "", description = "") => {
    setCloneUrl(url);
    setCloneName(name);
    setCloneDesc(description);
    setCloneError("");
    setShowClone(true);
  };

  const handleClone = async () => {
    if (!cloneUrl) return;
    setCloning(true);
    setCloneError("");
    try {
      await api("/projects/clone", {
        method: "POST",
        body: JSON.stringify({
          url: cloneUrl,
          name: cloneName || undefined,
          description: cloneDesc || undefined,
        }),
      });
      setShowClone(false);
      setActiveTab("projects");
      refetch();
    } catch (err: any) {
      setCloneError(err.message);
    } finally {
      setCloning(false);
    }
  };

  // Auto-derive name from URL when URL changes
  const handleUrlChange = (url: string) => {
    setCloneUrl(url);
    if (!cloneName || cloneName === deriveName(cloneUrl)) {
      setCloneName(deriveName(url));
    }
  };

  if (loading) return <Spinner />;

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header with tabs */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-bold text-fg">Projects</h2>
          <div className="flex items-center gap-1">
            {(["projects", "github", "review", "context"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setActiveTab(t)}
                className={`text-xs px-3 py-1.5 rounded-lg border transition-colors ${
                  activeTab === t
                    ? "border-blue/60 bg-blue/10 text-blue"
                    : "border-border text-fg-dim hover:border-blue/30 hover:text-fg"
                }`}
              >
                {t.charAt(0).toUpperCase() + t.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {activeTab === "projects" && (
          <Button size="sm" onClick={() => openCloneModal()}>
            Add Project
          </Button>
        )}
      </div>

      {/* Projects tab */}
      {activeTab === "projects" && (
        <div className="grid grid-cols-2 gap-4">
          {projects?.map((p) => (
            <Card key={p.name} className="group">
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

              <div className="mt-3 pt-3 border-t border-border flex items-center gap-2">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => openEditor(p.name)}
                >
                  {p.hasClaudeMd ? "Edit CLAUDE.md" : "Create CLAUDE.md"}
                </Button>

                {p.git && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => pullProject(p.name)}
                    disabled={pulling === p.name}
                  >
                    {pulling === p.name ? "Pulling..." : "Pull"}
                  </Button>
                )}

                <div className="ml-auto">
                  {confirmRemove === p.name ? (
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs text-fg-dim">Remove?</span>
                      <Button size="sm" variant="danger" onClick={() => removeProject(p.name)}>
                        Yes
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirmRemove(null)}>
                        No
                      </Button>
                    </div>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="opacity-0 group-hover:opacity-100 hover:!opacity-100 text-fg-dark hover:!text-red transition-opacity"
                      onClick={() => setConfirmRemove(p.name)}
                    >
                      Remove
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* GitHub tab */}
      {activeTab === "github" && (
        <GitHubTab onClone={(url, name, desc) => openCloneModal(url, name, desc)} />
      )}

      {/* Review tab */}
      {activeTab === "review" && <ReviewTab />}

      {/* Context tab */}
      {activeTab === "context" && <ContextTab />}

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

      {/* Clone Modal */}
      <Modal
        open={showClone}
        onClose={() => setShowClone(false)}
        title="Clone Repository"
        size="sm"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs text-fg-dim mb-1">Repository URL</label>
            <Input
              placeholder="https://github.com/owner/repo.git"
              value={cloneUrl}
              onChange={(e) => handleUrlChange(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs text-fg-dim mb-1">Project name</label>
            <Input
              placeholder="Auto-derived from URL"
              value={cloneName}
              onChange={(e) => setCloneName(e.target.value)}
            />
            {cloneName && (
              <p className="text-xs text-fg-dark mt-1 font-mono">/opt/apps/{cloneName}</p>
            )}
          </div>
          <div>
            <label className="block text-xs text-fg-dim mb-1">Description</label>
            <Input
              placeholder="Optional description"
              value={cloneDesc}
              onChange={(e) => setCloneDesc(e.target.value)}
            />
          </div>
          {cloneError && (
            <p className="text-xs text-red">{cloneError}</p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setShowClone(false)}>
              Cancel
            </Button>
            <Button onClick={handleClone} disabled={!cloneUrl || cloning}>
              {cloning ? "Cloning..." : "Clone"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function deriveName(url: string): string {
  return url.replace(/\.git$/, "").split("/").pop() || "";
}
