import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { api } from "../../lib/api.ts";
import { useToast } from "../../contexts/ToastContext.tsx";
import { useConfirm } from "../../contexts/ConfirmContext.tsx";
import { Card, CardHeader, CardTitle, Badge, Button, Input, Textarea, Select, Modal } from "../ui/index.ts";
import { WebhookTab } from "./WebhookTab.tsx";

type AutoTab = "cron" | "webhooks";

interface CronEntry {
  id: string;
  schedule: string;
  command: string;
  description: string;
  type: "system" | "agent";
  enabled: boolean;
}

interface SchedulePreset {
  label: string;
  cron: string;
  description: string;
}

const PRESETS: SchedulePreset[] = [
  { label: "Every minute", cron: "* * * * *", description: "Runs every 60 seconds" },
  { label: "Every 5 minutes", cron: "*/5 * * * *", description: "Quick polling interval" },
  { label: "Every 15 minutes", cron: "*/15 * * * *", description: "Moderate polling" },
  { label: "Every hour", cron: "0 * * * *", description: "At the top of every hour" },
  { label: "Every 6 hours", cron: "0 */6 * * *", description: "4 times per day" },
  { label: "Daily at midnight", cron: "0 0 * * *", description: "Once per day at 00:00" },
  { label: "Daily at 4am", cron: "0 4 * * *", description: "Maintenance window" },
  { label: "Weekly Sunday 3am", cron: "0 3 * * 0", description: "Weekly cleanup" },
  { label: "Monthly 1st", cron: "0 0 1 * *", description: "First day of each month" },
];

const AGENT_TEMPLATES = [
  { label: "Regenerate context for all projects", prompt: "Regenerate the main and compaction context documents for every registered project." },
  { label: "Review and merge ready PRs", prompt: "Check all registered repos for PRs that have been approved and all checks passing. Review them and merge if appropriate." },
  { label: "Run security audit", prompt: "Run a security audit: check for outdated dependencies, open ports, and common vulnerabilities across all projects." },
  { label: "Clean up disk space", prompt: "Check disk usage and clean up: docker prune, remove old logs, clear tmp files, and report what was cleaned." },
  { label: "Database backup", prompt: "Create a backup of the PostgreSQL database and store it in /opt/backups/ with today's date." },
  { label: "Update dependencies", prompt: "Check all projects for outdated dependencies, create branches with updates, and report what was changed." },
];

function describeCron(cron: string): string {
  const parts = cron.split(" ");
  if (parts.length !== 5) return cron;
  const [min, hour, dom, month, dow] = parts;

  if (cron === "* * * * *") return "Every minute";
  if (min.startsWith("*/")) return `Every ${min.slice(2)} minutes`;
  if (hour.startsWith("*/") && min === "0") return `Every ${hour.slice(2)} hours`;
  if (hour !== "*" && min !== "*" && dom === "*" && month === "*" && dow === "*") {
    return `Daily at ${hour.padStart(2, "0")}:${min.padStart(2, "0")}`;
  }
  if (dow !== "*" && dom === "*") {
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    return `${days[Number(dow)] || dow} at ${hour.padStart(2, "0")}:${min.padStart(2, "0")}`;
  }
  return cron;
}

export function AutomationsPage() {
  const [activeTab, setActiveTab] = useState<AutoTab>("cron");
  const { data: entries, refetch } = useApi<CronEntry[]>("/cron", 15_000);
  const [showCreate, setShowCreate] = useState(false);
  const [editType, setEditType] = useState<"system" | "agent">("agent");
  const [schedule, setSchedule] = useState("0 4 * * *");
  const [description, setDescription] = useState("");
  const [command, setCommand] = useState("");
  const [prompt, setPrompt] = useState("");
  const [cwd, setCwd] = useState("/root");
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);
  const { toast } = useToast();
  const confirm = useConfirm();

  const resetForm = () => {
    setSchedule("0 4 * * *");
    setDescription("");
    setCommand("");
    setPrompt("");
    setCwd("/root");
    setEditType("agent");
  };

  const create = async () => {
    setSaving(true);
    try {
      const body: any = {
        schedule,
        description,
        type: editType,
      };
      if (editType === "agent") {
        body.prompt = prompt;
        body.cwd = cwd;
        body.command = ""; // will be generated
      } else {
        body.command = command;
      }
      await api("/cron", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      setShowCreate(false);
      resetForm();
      refetch();
      toast("Automation created", "success");
    } catch (err: any) {
      toast(err.message || "Failed to create automation", "error");
    }
    setSaving(false);
  };

  const toggle = async (id: string, enabled: boolean) => {
    setToggling(id);
    try {
      await api(`/cron/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      refetch();
    } catch (err: any) {
      toast(err.message || "Failed to toggle automation", "error");
    }
    setToggling(null);
  };

  const remove = async (id: string) => {
    if (!await confirm({ message: "Delete this automation?", variant: "danger", confirmLabel: "Delete" })) return;
    try {
      await api(`/cron/${id}`, { method: "DELETE" });
      refetch();
      toast("Automation deleted", "success");
    } catch (err: any) {
      toast(err.message || "Failed to delete", "error");
    }
  };

  const systemEntries = entries?.filter((e) => e.type === "system") ?? [];
  const agentEntries = entries?.filter((e) => e.type === "agent") ?? [];

  return (
    <div className="space-y-4 max-w-5xl">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-bold text-fg">Automations</h2>
          <Badge variant="default">{entries?.length ?? 0} jobs</Badge>
        </div>
        {activeTab === "cron" && (
          <Button size="sm" variant="primary" onClick={() => setShowCreate(true)}>
            New Automation
          </Button>
        )}
      </div>

      {/* Tab bar */}
      <div className="flex gap-2 border-b border-border">
        {(["cron", "webhooks"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === tab
                ? "border-b-2 border-blue text-blue"
                : "text-fg-dim hover:text-fg"
            }`}
          >
            {tab === "cron" ? "Cron Jobs" : "Webhooks"}
          </button>
        ))}
      </div>

      {activeTab === "webhooks" && <WebhookTab />}

      {activeTab === "cron" && <>
      {/* Agent automations */}
      <div>
        <p className="text-[10px] text-fg-dark uppercase mb-2">Agent Automations</p>
        {agentEntries.length === 0 ? (
          <Card><p className="text-sm text-fg-dim p-4 text-center">No agent automations yet</p></Card>
        ) : (
          <div className="space-y-2">
            {agentEntries.map((e) => (
              <Card key={e.id}>
                <div className="flex items-center justify-between p-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span className={`w-2 h-2 rounded-full ${e.enabled ? "bg-green" : "bg-fg-dark"}`} />
                      <span className="text-sm font-medium text-fg">{e.description || "Untitled"}</span>
                      <Badge variant="purple">Agent</Badge>
                      {!e.enabled && <Badge variant="default">disabled</Badge>}
                    </div>
                    <div className="flex items-center gap-3 text-[10px] text-fg-dark">
                      <span className="text-cyan font-mono">{e.schedule}</span>
                      <span>{describeCron(e.schedule)}</span>
                    </div>
                    <p className="text-[10px] text-fg-dim mt-1 truncate">{e.command}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0 ml-2">
                    <Button
                      size="sm"
                      variant={e.enabled ? "ghost" : "secondary"}
                      onClick={() => toggle(e.id, !e.enabled)}
                      disabled={toggling === e.id}
                    >
                      {e.enabled ? "Disable" : "Enable"}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => remove(e.id)}>
                      Delete
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* System automations */}
      <div>
        <p className="text-[10px] text-fg-dark uppercase mb-2">System Jobs</p>
        {systemEntries.length === 0 ? (
          <Card><p className="text-sm text-fg-dim p-4 text-center">No system cron jobs</p></Card>
        ) : (
          <div className="space-y-2">
            {systemEntries.map((e) => (
              <Card key={e.id}>
                <div className="flex items-center justify-between p-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span className={`w-2 h-2 rounded-full ${e.enabled ? "bg-green" : "bg-fg-dark"}`} />
                      <span className="text-sm font-medium text-fg">{e.description || "Untitled"}</span>
                      <Badge variant="warning">System</Badge>
                    </div>
                    <div className="flex items-center gap-3 text-[10px] text-fg-dark">
                      <span className="text-cyan font-mono">{e.schedule}</span>
                      <span>{describeCron(e.schedule)}</span>
                    </div>
                    <p className="text-[10px] text-fg-dim mt-1 truncate font-mono">{e.command}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0 ml-2">
                    <Button
                      size="sm"
                      variant={e.enabled ? "ghost" : "secondary"}
                      onClick={() => toggle(e.id, !e.enabled)}
                      disabled={toggling === e.id}
                    >
                      {e.enabled ? "Disable" : "Enable"}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => remove(e.id)}>
                      Delete
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Create modal */}
      <Modal open={showCreate} onClose={() => setShowCreate(false)} title="New Automation">
        <div className="space-y-4">
          {/* Type */}
          <div>
            <label className="text-xs text-fg-dim block mb-1">Type</label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setEditType("agent")}
                className={`flex-1 text-xs px-3 py-2 rounded border transition-colors ${
                  editType === "agent"
                    ? "border-magenta/60 bg-magenta/10 text-magenta"
                    : "border-border text-fg-dim hover:border-magenta/30"
                }`}
              >
                Agent Task
                <p className="text-[10px] text-fg-dark mt-0.5">Run a Claude agent on schedule</p>
              </button>
              <button
                type="button"
                onClick={() => setEditType("system")}
                className={`flex-1 text-xs px-3 py-2 rounded border transition-colors ${
                  editType === "system"
                    ? "border-orange/60 bg-orange/10 text-orange"
                    : "border-border text-fg-dim hover:border-orange/30"
                }`}
              >
                System Command
                <p className="text-[10px] text-fg-dark mt-0.5">Run a shell command on schedule</p>
              </button>
            </div>
          </div>

          {/* Schedule */}
          <div>
            <label className="text-xs text-fg-dim block mb-1">Schedule</label>
            <Input
              value={schedule}
              onChange={(e) => setSchedule(e.target.value)}
              placeholder="0 4 * * *"
              className="font-mono text-xs mb-2"
            />
            <p className="text-[10px] text-fg-dark mb-2">{describeCron(schedule)}</p>
            <div className="flex flex-wrap gap-1">
              {PRESETS.map((p) => (
                <button
                  key={p.cron}
                  type="button"
                  onClick={() => setSchedule(p.cron)}
                  className={`text-[10px] px-2 py-1 rounded border transition-colors ${
                    schedule === p.cron
                      ? "border-blue/60 bg-blue/10 text-blue"
                      : "border-border text-fg-dim hover:border-blue/30"
                  }`}
                  title={p.description}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="text-xs text-fg-dim block mb-1">Description</label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What this automation does"
            />
          </div>

          {/* Agent-specific */}
          {editType === "agent" && (
            <>
              <div>
                <label className="text-xs text-fg-dim block mb-1">Agent Prompt</label>
                <Textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="What should the agent do?"
                  rows={3}
                />
                {/* Templates */}
                <div className="mt-2">
                  <p className="text-[10px] text-fg-dark mb-1">Templates:</p>
                  <div className="flex flex-wrap gap-1">
                    {AGENT_TEMPLATES.map((t) => (
                      <button
                        key={t.label}
                        type="button"
                        onClick={() => {
                          setPrompt(t.prompt);
                          if (!description) setDescription(t.label);
                        }}
                        className="text-[10px] px-2 py-1 rounded border border-border text-fg-dim hover:border-magenta/30 hover:text-magenta transition-colors"
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div>
                <label className="text-xs text-fg-dim block mb-1">Working Directory</label>
                <Input
                  value={cwd}
                  onChange={(e) => setCwd(e.target.value)}
                  placeholder="/root"
                  className="font-mono text-xs"
                />
              </div>
            </>
          )}

          {/* System-specific */}
          {editType === "system" && (
            <div>
              <label className="text-xs text-fg-dim block mb-1">Shell Command</label>
              <Textarea
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                placeholder="/opt/scripts/maintenance.sh"
                rows={2}
                className="font-mono text-xs"
              />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => { setShowCreate(false); resetForm(); }}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={create}
              disabled={saving || !schedule || (!prompt && editType === "agent") || (!command && editType === "system")}
            >
              {saving ? "Creating..." : "Create Automation"}
            </Button>
          </div>
        </div>
      </Modal>
      </>}
    </div>
  );
}
