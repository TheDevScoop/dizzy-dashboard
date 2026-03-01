import { useApi } from "../../../hooks/useApi.ts";
import { api } from "../../../lib/api.ts";
import { Badge, Button, Spinner, ToggleSwitch, Textarea, Select } from "../../ui/index.ts";
import { useState } from "react";

interface CronEntry {
  id: string;
  schedule: string;
  command: string;
  description: string;
  type: "system" | "agent";
  enabled: boolean;
}

const SCHEDULE_PRESETS: { label: string; value: string }[] = [
  { label: "Every hour", value: "0 * * * *" },
  { label: "Every 6 hours", value: "0 */6 * * *" },
  { label: "Daily (midnight)", value: "0 0 * * *" },
  { label: "Daily (9am)", value: "0 9 * * *" },
  { label: "Weekly (Sun)", value: "0 0 * * 0" },
  { label: "Custom", value: "custom" },
];

const PROJECT_DIRS = [
  "/root",
  "/opt/apps/milady",
  "/opt/apps/milady-workspace",
  "/opt/apps/milady-claude-plugin",
  "/opt/apps/polymarket-agents",
  "/opt/apps/claude-agent-service",
  "/opt/apps/dizzy-dashboard",
];

function humanSchedule(cron: string): string {
  const parts = cron.split(/\s+/);
  if (parts.length < 5) return cron;
  const [min, hour, dom, mon, dow] = parts;

  if (min === "0" && hour === "*") return "Hourly";
  if (min === "0" && hour.startsWith("*/")) return `Every ${hour.slice(2)}h`;
  if (min === "0" && dom === "*" && mon === "*" && dow === "*") return `Daily ${hour}:00`;
  if (min === "0" && dom === "*" && mon === "*" && dow === "0") return `Weekly Sun ${hour}:00`;
  if (hour === "*" && min !== "*") return `Every hour at :${min.padStart(2, "0")}`;
  if (hour.includes(",")) return `${hour} h daily`;
  return cron;
}

export function CronTray() {
  const { data: entries, loading, refetch } = useApi<CronEntry[]>("/cron");
  const [toggling, setToggling] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);

  // Form state
  const [prompt, setPrompt] = useState("");
  const [schedulePreset, setSchedulePreset] = useState("0 0 * * *");
  const [customSchedule, setCustomSchedule] = useState("");
  const [cwd, setCwd] = useState("/root");
  const [saving, setSaving] = useState(false);

  const systemJobs = entries?.filter((e) => e.type === "system") || [];
  const agentJobs = entries?.filter((e) => e.type === "agent") || [];

  const handleToggle = async (entry: CronEntry) => {
    setToggling(entry.id);
    try {
      await api(`/cron/${entry.id}`, {
        method: "PUT",
        body: JSON.stringify({ enabled: !entry.enabled }),
      });
      await refetch();
    } finally {
      setToggling(null);
    }
  };

  const handleDelete = async (entry: CronEntry) => {
    setDeleting(entry.id);
    try {
      await api(`/cron/${entry.id}`, { method: "DELETE" });
      await refetch();
    } finally {
      setDeleting(null);
    }
  };

  const handleAdd = async () => {
    if (!prompt.trim()) return;
    setSaving(true);
    try {
      const schedule = schedulePreset === "custom" ? customSchedule : schedulePreset;
      await api("/cron", {
        method: "POST",
        body: JSON.stringify({
          schedule,
          command: "",
          description: prompt.slice(0, 60),
          type: "agent",
          prompt: prompt.trim(),
          cwd,
        }),
      });
      setPrompt("");
      setShowForm(false);
      await refetch();
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="px-4 py-3 border-b border-border bg-bg-dark/50">
        <Spinner />
      </div>
    );
  }

  const renderRow = (entry: CronEntry) => (
    <div
      key={entry.id}
      className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-bg-highlight/50 transition-colors"
    >
      <ToggleSwitch
        checked={entry.enabled}
        onChange={() => handleToggle(entry)}
        disabled={toggling === entry.id}
      />
      <span className="text-[10px] text-cyan font-mono whitespace-nowrap">
        {humanSchedule(entry.schedule)}
      </span>
      <span className="text-xs text-fg truncate flex-1 min-w-0" title={entry.command}>
        {entry.description || entry.command}
      </span>
      <Badge variant={entry.type === "agent" ? "purple" : "default"}>
        {entry.type}
      </Badge>
      {entry.type === "agent" && (
        <button
          type="button"
          onClick={() => handleDelete(entry)}
          disabled={deleting === entry.id}
          className="text-[10px] text-red hover:text-red/80 cursor-pointer disabled:opacity-40"
          title="Delete"
        >
          x
        </button>
      )}
    </div>
  );

  return (
    <div className="border-b border-border bg-bg-dark/50 max-h-80 overflow-y-auto">
      <div className="px-3 py-2 space-y-2">
        {/* System jobs */}
        {systemJobs.length > 0 && (
          <div>
            <p className="text-[10px] text-fg-dark uppercase tracking-wider mb-1 px-2">System</p>
            <div className="space-y-0.5">{systemJobs.map(renderRow)}</div>
          </div>
        )}

        {/* Agent jobs */}
        <div>
          <div className="flex items-center justify-between px-2 mb-1">
            <p className="text-[10px] text-fg-dark uppercase tracking-wider">Agent</p>
            {!showForm && (
              <button
                type="button"
                onClick={() => setShowForm(true)}
                className="text-[10px] text-magenta hover:text-magenta/80 font-semibold cursor-pointer"
              >
                + Agent Job
              </button>
            )}
          </div>
          {agentJobs.length > 0 && (
            <div className="space-y-0.5">{agentJobs.map(renderRow)}</div>
          )}
          {agentJobs.length === 0 && !showForm && (
            <p className="text-xs text-fg-dark px-2 py-1">No agent jobs scheduled</p>
          )}
        </div>

        {/* Add agent job form */}
        {showForm && (
          <div className="px-2 py-2 rounded bg-bg-highlight space-y-2">
            <Textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Agent prompt (e.g., check disk space and clean logs)"
              rows={2}
              className="text-xs"
            />
            <div className="flex gap-2">
              <Select
                value={schedulePreset}
                onChange={(e) => setSchedulePreset(e.target.value)}
                className="text-xs flex-1"
              >
                {SCHEDULE_PRESETS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </Select>
              <Select
                value={cwd}
                onChange={(e) => setCwd(e.target.value)}
                className="text-xs flex-1"
              >
                {PROJECT_DIRS.map((d) => (
                  <option key={d} value={d}>
                    {d.split("/").pop()}
                  </option>
                ))}
              </Select>
            </div>
            {schedulePreset === "custom" && (
              <input
                type="text"
                value={customSchedule}
                onChange={(e) => setCustomSchedule(e.target.value)}
                placeholder="* * * * * (min hour dom mon dow)"
                className="w-full bg-bg border border-border rounded px-2 py-1 text-xs text-fg placeholder-fg-dark focus:outline-none focus:border-blue"
              />
            )}
            <div className="flex gap-2 justify-end">
              <Button variant="ghost" size="sm" onClick={() => setShowForm(false)}>
                Cancel
              </Button>
              <Button size="sm" onClick={handleAdd} disabled={saving || !prompt.trim()}>
                {saving ? "Saving..." : "Save"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
