import { useState, useEffect } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { api } from "../../lib/api.ts";
import { Card, CardHeader, CardTitle, Badge, Button, Spinner, Input, Textarea, Modal } from "../ui/index.ts";

interface ContextDoc {
  name: string;
  type: "main" | "compaction" | "custom";
  content: string;
  generatedAt: string;
  stale: boolean;
  sources: string[];
  tokenEstimate: number;
}

interface ReviewProject {
  name: string;
  path: string;
  branch: string;
  changedFiles: number;
  hasChanges: boolean;
}

export function ContextTab() {
  const { data: projects, loading: loadingProjects } = useApi<ReviewProject[]>("/review", 10000);
  const [selected, setSelected] = useState<string | null>(null);
  const [contexts, setContexts] = useState<ContextDoc[]>([]);
  const [loadingContexts, setLoadingContexts] = useState(false);
  const [generating, setGenerating] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  // Custom context modal
  const [showCustom, setShowCustom] = useState(false);
  const [customName, setCustomName] = useState("");
  const [customInstructions, setCustomInstructions] = useState("");

  // Delete confirmation
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  const loadContexts = async (project: string) => {
    setLoadingContexts(true);
    try {
      const docs = await api<ContextDoc[]>(`/context/${project}`);
      setContexts(docs);
    } catch {
      setContexts([]);
    } finally {
      setLoadingContexts(false);
    }
  };

  const selectProject = (name: string) => {
    setSelected(name);
    setExpanded(null);
    loadContexts(name);
  };

  const generate = async (type: "main" | "compaction" | "custom", name?: string, instructions?: string) => {
    if (!selected) return;
    const key = type === "custom" ? name || "custom" : type;
    setGenerating(key);
    try {
      await api(`/context/${selected}/generate`, {
        method: "POST",
        body: JSON.stringify({ type, name, instructions }),
      });
      await loadContexts(selected);
    } catch {
      // Error handled by api()
    } finally {
      setGenerating(null);
    }
  };

  const handleCustomCreate = async () => {
    if (!customName || !customInstructions) return;
    setShowCustom(false);
    await generate("custom", customName, customInstructions);
    setCustomName("");
    setCustomInstructions("");
  };

  const handleDelete = async (name: string) => {
    if (!selected) return;
    try {
      await api(`/context/${selected}/${name}`, { method: "DELETE" });
      setConfirmDelete(null);
      if (expanded === name) setExpanded(null);
      await loadContexts(selected);
    } catch {
      // Error handled
    }
  };

  const copyContent = async (doc: ContextDoc) => {
    try {
      await navigator.clipboard.writeText(doc.content);
      setCopied(doc.name);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      // Clipboard not available
    }
  };

  const typeBadge = (type: ContextDoc["type"]) => {
    switch (type) {
      case "main": return <Badge variant="info">main</Badge>;
      case "compaction": return <Badge variant="warning">compaction</Badge>;
      case "custom": return <Badge variant="purple">custom</Badge>;
    }
  };

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString() + " " + d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  };

  const formatTokens = (n: number) => {
    if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
    return String(n);
  };

  if (loadingProjects) return <Spinner />;

  return (
    <div className="space-y-6">
      {/* Project selector */}
      <div className="grid grid-cols-4 gap-2">
        {projects?.map((p) => (
          <Card
            key={p.name}
            className={`cursor-pointer transition-colors ${
              selected === p.name
                ? "border-blue/60 bg-blue/5"
                : "hover:border-border"
            }`}
            onClick={() => selectProject(p.name)}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-medium text-fg truncate">{p.name}</span>
              {p.hasChanges && <Badge variant="warning">{p.changedFiles}</Badge>}
            </div>
            <span className="text-[10px] text-fg-dark">{p.branch}</span>
          </Card>
        ))}
      </div>

      {/* Loading */}
      {loadingContexts && <Spinner />}

      {/* Selected project context management */}
      {selected && !loadingContexts && (
        <div className="space-y-4">
          {/* Actions bar */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>{selected}</CardTitle>
                <p className="text-xs text-fg-dim mt-0.5">{contexts.length} context{contexts.length !== 1 ? "s" : ""}</p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  onClick={() => generate("main")}
                  disabled={generating !== null}
                >
                  {generating === "main" ? "Generating..." : "Generate Main"}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => generate("compaction")}
                  disabled={generating !== null}
                >
                  {generating === "compaction" ? "Generating..." : "Generate Compaction"}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setShowCustom(true)}
                  disabled={generating !== null}
                >
                  Custom
                </Button>
              </div>
            </CardHeader>
          </Card>

          {/* Context cards */}
          {contexts.length === 0 && (
            <p className="text-sm text-fg-dim text-center py-8">
              No contexts generated yet. Click "Generate Main" to create the first context snapshot.
            </p>
          )}

          {contexts.map((doc) => (
            <Card key={doc.name}>
              <CardHeader>
                <div className="flex items-center gap-2">
                  {typeBadge(doc.type)}
                  <CardTitle>{doc.name}</CardTitle>
                  <span className="text-xs text-fg-dark">
                    ~{formatTokens(doc.tokenEstimate)} tokens
                  </span>
                  {doc.stale && <Badge variant="danger">stale</Badge>}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-fg-dark">{formatDate(doc.generatedAt)}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => copyContent(doc)}
                  >
                    {copied === doc.name ? "Copied!" : "Copy"}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => generate(doc.type, doc.type === "custom" ? doc.name : undefined)}
                    disabled={generating !== null}
                  >
                    {generating === (doc.type === "custom" ? doc.name : doc.type) ? "..." : "Regen"}
                  </Button>
                  {confirmDelete === doc.name ? (
                    <div className="flex items-center gap-1">
                      <Button size="sm" variant="danger" onClick={() => handleDelete(doc.name)}>
                        Yes
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(null)}>
                        No
                      </Button>
                    </div>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-fg-dark hover:!text-red"
                      onClick={() => setConfirmDelete(doc.name)}
                    >
                      Del
                    </Button>
                  )}
                </div>
              </CardHeader>

              {/* Sources */}
              <div className="flex items-center gap-1.5 mb-2">
                {doc.sources.map((s) => (
                  <span key={s} className="text-[10px] px-1.5 py-0.5 bg-bg-dark rounded text-fg-dim">
                    {s}
                  </span>
                ))}
              </div>

              {/* Expandable content */}
              <details
                open={expanded === doc.name}
                onToggle={(e) => setExpanded((e.target as HTMLDetailsElement).open ? doc.name : null)}
              >
                <summary className="text-xs text-fg-dim cursor-pointer hover:text-fg">
                  View content ({doc.content.split("\n").length} lines)
                </summary>
                <pre className="text-xs bg-bg-dark rounded p-3 mt-2 overflow-auto max-h-96 whitespace-pre-wrap break-words">
                  {doc.content}
                </pre>
              </details>
            </Card>
          ))}
        </div>
      )}

      {/* Custom context modal */}
      <Modal
        open={showCustom}
        onClose={() => setShowCustom(false)}
        title="Create Custom Context"
        size="sm"
      >
        <div className="space-y-4">
          <div>
            <label className="block text-xs text-fg-dim mb-1">Context name</label>
            <Input
              placeholder="e.g. deploy, review, database"
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs text-fg-dim mb-1">Instructions</label>
            <Textarea
              placeholder="e.g. Generate a context focused on the database layer and all SQL queries"
              value={customInstructions}
              onChange={(e) => setCustomInstructions(e.target.value)}
              rows={4}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setShowCustom(false)}>
              Cancel
            </Button>
            <Button onClick={handleCustomCreate} disabled={!customName || !customInstructions}>
              Generate
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
