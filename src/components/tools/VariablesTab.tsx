import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { Card, Badge, Spinner, Button } from "../ui/index.ts";

interface ProjectVars {
  name: string;
  variables: {
    project: { name: string; path: string; description: string };
    git: { branch: string; dirty: boolean; changedFiles: number; lastCommit: string } | null;
    claudeMd: string | null;
    skills: Array<{ name: string; description?: string }>;
    agents: Array<{ name: string; description?: string }>;
    memory: Array<{ name: string; preview: string }>;
    tasks: {
      total: number;
      recent: Array<{ type: string; prompt: string; status: string; error?: string; created_at: string }>;
      errorRate: number;
      commonTypes: Array<{ type: string; count: number }>;
    };
    mcp: Array<{ name: string; type?: string }>;
    system: { cpuLoad: number; memoryPercent: number; diskPercent: string };
  } | null;
}

export function VariablesTab() {
  const { data, loading, refetch } = useApi<ProjectVars[]>("/variables", 30000);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [expandedClaudeMd, setExpandedClaudeMd] = useState<Record<string, boolean>>({});
  const [copying, setCopying] = useState<string | null>(null);

  const toggle = (name: string) => {
    setExpanded((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  const copyContext = async (projectName: string) => {
    setCopying(projectName);
    try {
      const res = await fetch(`/api/variables/${projectName}/context`);
      const data = await res.json();
      await navigator.clipboard.writeText(data.context);
    } catch {} finally {
      setTimeout(() => setCopying(null), 1500);
    }
  };

  if (loading) return <Spinner />;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-fg-dark">
          Extracted project variables — used for context-aware prompt enhancement and generation
        </p>
        <Button size="sm" variant="ghost" onClick={refetch}>Refresh</Button>
      </div>

      {data?.map((proj) => {
        const v = proj.variables;
        if (!v) return null;
        const isExpanded = expanded[proj.name] ?? false;

        return (
          <Card key={proj.name} className="overflow-hidden">
            {/* Header — always visible */}
            <button
              type="button"
              onClick={() => toggle(proj.name)}
              className="w-full flex items-center justify-between px-4 py-3 hover:bg-bg-dark/50 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <span className="text-sm font-semibold text-fg">{v.project.name}</span>
                <span className="text-xs text-fg-dark">{v.project.path}</span>
              </div>
              <div className="flex items-center gap-2">
                {v.git && (
                  <Badge variant={v.git.dirty ? "warning" : "success"}>
                    {v.git.branch}{v.git.dirty ? ` (+${v.git.changedFiles})` : ""}
                  </Badge>
                )}
                <Badge variant="default">{v.skills.length} skills</Badge>
                <Badge variant="default">{v.agents.length} agents</Badge>
                <span className="text-fg-dark text-xs">{isExpanded ? "▲" : "▼"}</span>
              </div>
            </button>

            {/* Expanded sections */}
            {isExpanded && (
              <div className="border-t border-border px-4 py-3 space-y-4">
                {/* Project Info */}
                <Section title="Project Info">
                  <InfoRow label="Name" value={v.project.name} />
                  <InfoRow label="Path" value={v.project.path} />
                  <InfoRow label="Description" value={v.project.description} />
                </Section>

                {/* Git */}
                {v.git && (
                  <Section title="Git Status">
                    <InfoRow label="Branch" value={v.git.branch} />
                    <InfoRow label="Dirty" value={v.git.dirty ? "Yes" : "No"} />
                    <InfoRow label="Changed Files" value={String(v.git.changedFiles)} />
                    <InfoRow label="Last Commit" value={v.git.lastCommit} />
                  </Section>
                )}

                {/* CLAUDE.md */}
                {v.claudeMd && (
                  <Section title="CLAUDE.md">
                    <div className="relative">
                      <pre className={`text-xs text-fg-dim bg-bg-dark rounded p-2 whitespace-pre-wrap ${
                        !expandedClaudeMd[proj.name] ? "max-h-24 overflow-hidden" : ""
                      }`}>
                        {v.claudeMd}
                      </pre>
                      <button
                        type="button"
                        onClick={() => setExpandedClaudeMd((prev) => ({ ...prev, [proj.name]: !prev[proj.name] }))}
                        className="text-xs text-blue hover:underline mt-1 cursor-pointer"
                      >
                        {expandedClaudeMd[proj.name] ? "Collapse" : "Expand"}
                      </button>
                    </div>
                  </Section>
                )}

                {/* Skills */}
                {v.skills.length > 0 && (
                  <Section title={`Skills (${v.skills.length})`}>
                    <div className="flex flex-wrap gap-1.5">
                      {v.skills.map((s) => (
                        <span key={s.name} className="px-2 py-0.5 rounded text-xs bg-blue/10 text-blue" title={s.description}>
                          {s.name}
                        </span>
                      ))}
                    </div>
                  </Section>
                )}

                {/* Agents */}
                {v.agents.length > 0 && (
                  <Section title={`Agents (${v.agents.length})`}>
                    <div className="flex flex-wrap gap-1.5">
                      {v.agents.map((a) => (
                        <span key={a.name} className="px-2 py-0.5 rounded text-xs bg-magenta/10 text-magenta" title={a.description}>
                          {a.name}
                        </span>
                      ))}
                    </div>
                  </Section>
                )}

                {/* Memory */}
                {v.memory.length > 0 && (
                  <Section title={`Memory (${v.memory.length} files)`}>
                    <div className="space-y-1">
                      {v.memory.map((m) => (
                        <div key={m.name} className="text-xs">
                          <span className="text-fg font-medium">{m.name}</span>
                          <span className="text-fg-dark ml-2">{m.preview.slice(0, 80)}...</span>
                        </div>
                      ))}
                    </div>
                  </Section>
                )}

                {/* Tasks */}
                {v.tasks.total > 0 && (
                  <Section title={`Recent Tasks (${v.tasks.total} total, ${(v.tasks.errorRate * 100).toFixed(0)}% errors)`}>
                    <div className="space-y-1">
                      {v.tasks.recent.map((t, i) => (
                        <div key={i} className="flex items-center gap-2 text-xs">
                          <Badge variant={t.status === "error" ? "danger" : t.status === "completed" ? "success" : "default"}>
                            {t.status}
                          </Badge>
                          <span className="text-fg-dark">{t.type}</span>
                          <span className="text-fg-dim truncate flex-1">{t.prompt}</span>
                        </div>
                      ))}
                    </div>
                    {v.tasks.commonTypes.length > 0 && (
                      <div className="flex gap-2 mt-2">
                        {v.tasks.commonTypes.map((ct) => (
                          <span key={ct.type} className="text-[10px] text-fg-dark">
                            {ct.type}: {ct.count}
                          </span>
                        ))}
                      </div>
                    )}
                  </Section>
                )}

                {/* MCP */}
                {v.mcp.length > 0 && (
                  <Section title={`MCP Servers (${v.mcp.length})`}>
                    <div className="flex flex-wrap gap-1.5">
                      {v.mcp.map((m) => (
                        <span key={m.name} className="px-2 py-0.5 rounded text-xs bg-cyan/10 text-cyan">
                          {m.name}{m.type ? ` (${m.type})` : ""}
                        </span>
                      ))}
                    </div>
                  </Section>
                )}

                {/* System */}
                <Section title="System">
                  <div className="flex gap-6">
                    <InfoRow label="CPU" value={`${v.system.cpuLoad}%`} />
                    <InfoRow label="Memory" value={`${v.system.memoryPercent}%`} />
                    <InfoRow label="Disk" value={v.system.diskPercent} />
                  </div>
                </Section>

                {/* Copy Context button */}
                <div className="pt-2 border-t border-border">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => copyContext(proj.name)}
                  >
                    {copying === proj.name ? "Copied!" : "Copy Context XML"}
                  </Button>
                </div>
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="text-xs font-semibold text-fg-dim uppercase tracking-wider mb-1.5">{title}</h4>
      {children}
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2 text-xs">
      <span className="text-fg-dark w-24 shrink-0">{label}:</span>
      <span className="text-fg">{value}</span>
    </div>
  );
}
