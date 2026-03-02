import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { api } from "../../lib/api.ts";
import { Card, Badge, Spinner, Button, Modal, CodeEditor, Input } from "../ui/index.ts";

interface MemoryFile {
  project: string;
  name: string;
  path: string;
  size: number;
  isIndex: boolean;
}

interface MemoryProject {
  project: string;
  projectPath: string;
  files: MemoryFile[];
}

export function MemoryTab() {
  const { data, loading, refetch } = useApi<MemoryProject[]>("/memory");
  const [editing, setEditing] = useState<{ project: string; file: string } | null>(null);
  const [content, setContent] = useState("");
  const [loadingContent, setLoadingContent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<{ project: string; file?: string } | null>(null);

  const openEditor = async (project: string, file: string) => {
    setLoadingContent(true);
    setEditing({ project, file });
    try {
      const res = await api<{ content: string }>(`/memory/${project}/${file}`);
      setContent(res.content);
    } catch {
      setContent("");
    } finally {
      setLoadingContent(false);
    }
  };

  const saveContent = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await api(`/memory/${editing.project}/${editing.file}`, {
        method: "PUT",
        body: JSON.stringify({ content }),
      });
      setEditing(null);
      refetch();
    } catch {} finally {
      setSaving(false);
    }
  };

  const createTopic = async (project: string) => {
    if (!newName.trim()) return;
    try {
      await api(`/memory/${project}`, {
        method: "POST",
        body: JSON.stringify({ name: newName.trim(), content: `# ${newName.trim()}\n\n` }),
      });
      setCreating(null);
      setNewName("");
      refetch();
    } catch {}
  };

  const deleteFile = async (project: string, file: string) => {
    try {
      await api(`/memory/${project}/${file}`, { method: "DELETE" });
      setConfirmDelete(null);
      if (editing?.project === project && editing?.file === file) {
        setEditing(null);
      }
      refetch();
    } catch {}
  };

  const clearProject = async (project: string) => {
    try {
      await api(`/memory/${project}`, { method: "DELETE" });
      setConfirmDelete(null);
      if (editing?.project === project) {
        setEditing(null);
      }
      refetch();
    } catch {}
  };

  if (loading) return <Spinner />;

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes}B`;
    return `${(bytes / 1024).toFixed(1)}KB`;
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs text-fg-dark">
            Auto-memory files stored at ~/.claude/projects/*/memory/ — persists across sessions
          </p>
        </div>
      </div>

      {(!data || data.length === 0) && (
        <Card className="text-center py-8">
          <p className="text-fg-dim text-sm mb-1">No memory files found</p>
          <p className="text-fg-dark text-xs">
            Memory files are created automatically when Claude learns project patterns
          </p>
        </Card>
      )}

      {data?.map((proj) => (
        <div key={proj.project}>
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-semibold text-fg">
              {proj.project}
            </h3>
            <div className="flex items-center gap-2">
              <Badge variant="default">{proj.files.length} files</Badge>
              {creating === proj.project ? (
                <div className="flex gap-1">
                  <Input
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="topic-name"
                    className="!py-0.5 !px-2 text-xs w-32"
                    onKeyDown={(e) => e.key === "Enter" && createTopic(proj.project)}
                    autoFocus
                  />
                  <Button size="sm" onClick={() => createTopic(proj.project)}>Add</Button>
                  <Button size="sm" variant="ghost" onClick={() => setCreating(null)}>×</Button>
                </div>
              ) : (
                <>
                  <Button size="sm" variant="ghost" onClick={() => setCreating(proj.project)}>
                    + Topic
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-fg-dark hover:!text-red"
                    onClick={() => setConfirmDelete({ project: proj.project })}
                  >
                    Clear All
                  </Button>
                </>
              )}
            </div>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {proj.files.map((f) => (
              <Card
                key={f.name}
                className="group cursor-pointer hover:border-blue/50 transition-colors"
                onClick={() => openEditor(f.project, f.name)}
              >
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xs font-medium text-fg truncate flex-1">
                    {f.name}
                  </span>
                  {f.isIndex && <Badge variant="info">index</Badge>}
                  <button
                    className="opacity-0 group-hover:opacity-100 text-fg-dark hover:text-red text-xs transition-opacity cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      setConfirmDelete({ project: f.project, file: f.name });
                    }}
                    title="Delete file"
                  >
                    ×
                  </button>
                </div>
                <span className="text-[10px] text-fg-dark">{formatSize(f.size)}</span>
              </Card>
            ))}
          </div>
        </div>
      ))}

      <Modal
        open={!!editing}
        onClose={() => setEditing(null)}
        title={editing ? `${editing.project} / ${editing.file}` : ""}
        size="lg"
      >
        {loadingContent ? (
          <Spinner />
        ) : (
          <div className="space-y-4">
            <CodeEditor
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="min-h-[400px]"
            />
            <div className="flex justify-between">
              <Button
                variant="danger"
                size="sm"
                onClick={() => editing && setConfirmDelete({ project: editing.project, file: editing.file })}
              >
                Delete File
              </Button>
              <div className="flex gap-2">
                <Button variant="ghost" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
                <Button onClick={saveContent} disabled={saving}>
                  {saving ? "Saving..." : "Save"}
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete confirmation modal */}
      <Modal
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        title={confirmDelete?.file ? "Delete Memory File" : "Clear All Memory"}
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-fg-dim">
            {confirmDelete?.file
              ? <>Are you sure you want to delete <span className="font-mono text-fg">{confirmDelete.file}</span> from <span className="font-mono text-fg">{confirmDelete.project}</span>?</>
              : <>Are you sure you want to clear all memory files for <span className="font-mono text-fg">{confirmDelete?.project}</span>?</>
            }
          </p>
          <p className="text-xs text-fg-dark">A backup will be saved before deletion.</p>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setConfirmDelete(null)}>Cancel</Button>
            <Button
              variant="danger"
              onClick={() => {
                if (!confirmDelete) return;
                if (confirmDelete.file) {
                  deleteFile(confirmDelete.project, confirmDelete.file);
                } else {
                  clearProject(confirmDelete.project);
                }
              }}
            >
              {confirmDelete?.file ? "Delete" : "Clear All"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
