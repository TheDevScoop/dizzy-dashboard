import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { api } from "../../lib/api.ts";
import { useConfirm } from "../../contexts/ConfirmContext.tsx";
import { Card, Badge, Spinner, Button, Modal, Input, Select, CodeEditor } from "../ui/index.ts";

interface ProjectInfo {
  name: string;
  path: string;
}

interface Rule {
  scope: "user" | "project";
  project?: string;
  name: string;
  paths?: string[];
  content: string;
  filePath: string;
}

export function RulesTab() {
  const { data: rules, loading, refetch } = useApi<Rule[]>("/rules");
  const { data: projectList } = useApi<ProjectInfo[]>("/projects");
  const confirm = useConfirm();
  const [editorOpen, setEditorOpen] = useState(false);
  const [scope, setScope] = useState<"user" | "project">("user");
  const [project, setProject] = useState("control");
  const [name, setName] = useState("");
  const [paths, setPaths] = useState("");
  const [content, setContent] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleNew = () => {
    setName("");
    setPaths("");
    setContent("# Rule Name\n\n- Instruction here\n");
    setScope("user");
    setProject("control");
    setError("");
    setEditorOpen(true);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      setError("Name is required");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const pathsArray = paths.trim()
        ? paths.split(",").map((p) => p.trim()).filter(Boolean)
        : undefined;
      await api("/rules", {
        method: "POST",
        body: JSON.stringify({
          scope,
          project: scope === "project" ? project : undefined,
          name: name.trim(),
          paths: pathsArray,
          content,
        }),
      });
      setEditorOpen(false);
      refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (rule: Rule) => {
    if (!await confirm({ message: `Delete rule "${rule.name}"?`, variant: "danger", confirmLabel: "Delete" })) return;
    const qs = rule.project ? `?project=${rule.project}` : "";
    try {
      await api(`/rules/${rule.scope}/${rule.name}${qs}`, { method: "DELETE" });
      refetch();
    } catch {}
  };

  if (loading) return <Spinner />;

  const userRules = rules?.filter((r) => r.scope === "user") ?? [];
  const projectRules = rules?.filter((r) => r.scope === "project") ?? [];
  const projectGroups = new Map<string, Rule[]>();
  projectRules.forEach((r) => {
    const list = projectGroups.get(r.project!) ?? [];
    list.push(r);
    projectGroups.set(r.project!, list);
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs text-fg-dark">
            Modular instruction files scoped to file paths — loaded when Claude reads matching files
          </p>
        </div>
        <Button size="sm" onClick={handleNew}>+ New Rule</Button>
      </div>

      {/* User rules */}
      <div>
        <h3 className="text-xs font-semibold text-fg-dim uppercase tracking-wider mb-2">
          User Rules <span className="normal-case font-normal">(~/.claude/rules/)</span>
        </h3>
        {userRules.length === 0 ? (
          <p className="text-xs text-fg-dark">No user-level rules</p>
        ) : (
          <div className="space-y-2">
            {userRules.map((r) => (
              <Card key={r.name} className="group">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-fg">{r.name}</span>
                  <Badge variant="info">user</Badge>
                  {r.paths?.map((p, i) => (
                    <Badge key={i} variant="default" className="font-mono text-[10px]">{p}</Badge>
                  ))}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleDelete(r)}
                    className="ml-auto opacity-0 group-hover:opacity-100 text-red hover:text-red"
                  >
                    Delete
                  </Button>
                </div>
                <p className="text-xs text-fg-dim mt-1 line-clamp-2">{r.content}</p>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Project rules */}
      {projectGroups.size > 0 && Array.from(projectGroups.entries()).map(([proj, projRules]) => (
        <div key={proj}>
          <h3 className="text-xs font-semibold text-fg-dim uppercase tracking-wider mb-2">
            {proj} <span className="normal-case font-normal">(.claude/rules/)</span>
          </h3>
          <div className="space-y-2">
            {projRules.map((r) => (
              <Card key={r.name} className="group">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-fg">{r.name}</span>
                  <Badge variant="purple">project</Badge>
                  {r.paths?.map((p, i) => (
                    <Badge key={i} variant="default" className="font-mono text-[10px]">{p}</Badge>
                  ))}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleDelete(r)}
                    className="ml-auto opacity-0 group-hover:opacity-100 text-red hover:text-red"
                  >
                    Delete
                  </Button>
                </div>
                <p className="text-xs text-fg-dim mt-1 line-clamp-2">{r.content}</p>
              </Card>
            ))}
          </div>
        </div>
      ))}

      <Modal open={editorOpen} onClose={() => setEditorOpen(false)} title="New Rule" size="lg">
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-fg-dim mb-1.5">Rule Name</label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="api-conventions" />
            </div>
            <div>
              <label className="block text-xs font-medium text-fg-dim mb-1.5">Scope</label>
              <Select value={scope} onChange={(e: any) => setScope(e.target.value)}>
                <option value="user">User (~/.claude/rules/)</option>
                <option value="project">Project (.claude/rules/)</option>
              </Select>
            </div>
            {scope === "project" && (
              <div>
                <label className="block text-xs font-medium text-fg-dim mb-1.5">Project</label>
                <Select value={project} onChange={(e: any) => setProject(e.target.value)}>
                  {(projectList ?? []).map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
                </Select>
              </div>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-fg-dim mb-1.5">
              Path Scopes (comma-separated globs, leave empty for unconditional)
            </label>
            <Input
              value={paths}
              onChange={(e) => setPaths(e.target.value)}
              placeholder='src/api/**/*.ts, src/routes/**/*.ts'
            />
          </div>
          <CodeEditor
            label="Rule Content (markdown)"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="# API Conventions\n\n- All endpoints must validate input\n- Use proper error codes"
          />
          {error && <p className="text-xs text-red">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setEditorOpen(false)}>Cancel</Button>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? "Saving..." : "Create"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
