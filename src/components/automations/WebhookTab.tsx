import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { api } from "../../lib/api.ts";
import { useToast } from "../../contexts/ToastContext.tsx";
import { useConfirm } from "../../contexts/ConfirmContext.tsx";
import {
  Card,
  CardHeader,
  CardTitle,
  Badge,
  Button,
  Input,
  Textarea,
  Select,
  Modal,
} from "../ui/index.ts";
import { formatRelative } from "../../lib/format.ts";

interface WebhookRule {
  id: string;
  event: string;
  repoFilter: string;
  action: "template" | "custom";
  templateId?: string;
  customPrompt?: string;
  enabled: boolean;
  createdAt: string;
}

interface WebhookEvent {
  id: string;
  event: string;
  repo: string;
  action: string;
  matchedRule: string | null;
  actionTaken: string | null;
  timestamp: string;
}

interface Template {
  id: string;
  name: string;
}

const EVENT_TYPES = [
  { value: "*", label: "All Events" },
  { value: "pull_request.opened", label: "PR Opened" },
  { value: "pull_request.closed", label: "PR Closed" },
  { value: "pull_request.synchronize", label: "PR Updated" },
  { value: "issues.opened", label: "Issue Opened" },
  { value: "issues.commented", label: "Issue Commented" },
  { value: "push", label: "Push" },
  { value: "release.published", label: "Release Published" },
];

export function WebhookTab() {
  const { data: rules, refetch: refetchRules } = useApi<WebhookRule[]>(
    "/webhooks/rules",
    10_000,
  );
  const { data: events } = useApi<WebhookEvent[]>(
    "/webhooks/events?limit=50",
    10_000,
  );
  const { data: templates } = useApi<Template[]>("/templates");
  const { toast } = useToast();
  const confirm = useConfirm();

  const [showCreate, setShowCreate] = useState(false);
  const [editEvent, setEditEvent] = useState("*");
  const [editRepoFilter, setEditRepoFilter] = useState("*");
  const [editAction, setEditAction] = useState<"template" | "custom">("custom");
  const [editTemplateId, setEditTemplateId] = useState("");
  const [editPrompt, setEditPrompt] = useState("");
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState<string | null>(null);

  const resetForm = () => {
    setEditEvent("*");
    setEditRepoFilter("*");
    setEditAction("custom");
    setEditTemplateId("");
    setEditPrompt("");
  };

  const create = async () => {
    setSaving(true);
    try {
      await api("/webhooks/rules", {
        method: "POST",
        body: JSON.stringify({
          event: editEvent,
          repoFilter: editRepoFilter,
          action: editAction,
          templateId: editAction === "template" ? editTemplateId : undefined,
          customPrompt: editAction === "custom" ? editPrompt : undefined,
        }),
      });
      setShowCreate(false);
      resetForm();
      refetchRules();
      toast("Webhook rule created", "success");
    } catch (err: any) {
      toast(err.message || "Failed to create rule", "error");
    }
    setSaving(false);
  };

  const toggle = async (id: string, enabled: boolean) => {
    setToggling(id);
    try {
      await api(`/webhooks/rules/${id}`, {
        method: "PUT",
        body: JSON.stringify({ enabled }),
      });
      refetchRules();
    } catch (err: any) {
      toast(err.message || "Failed to toggle rule", "error");
    }
    setToggling(null);
  };

  const remove = async (id: string) => {
    if (
      !(await confirm({
        message: "Delete this webhook rule?",
        variant: "danger",
        confirmLabel: "Delete",
      }))
    )
      return;
    try {
      await api(`/webhooks/rules/${id}`, { method: "DELETE" });
      refetchRules();
      toast("Rule deleted", "success");
    } catch (err: any) {
      toast(err.message || "Failed to delete", "error");
    }
  };

  const webhookUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/webhooks/github`
      : "/api/webhooks/github";

  return (
    <div className="space-y-4">
      {/* Setup info */}
      <Card>
        <CardHeader>
          <CardTitle>Webhook URL</CardTitle>
          <Button size="sm" variant="primary" onClick={() => setShowCreate(true)}>
            New Rule
          </Button>
        </CardHeader>
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <code className="flex-1 text-xs font-mono bg-bg-dark px-3 py-2 rounded border border-border text-cyan select-all">
              {webhookUrl}
            </code>
          </div>
          <p className="text-[10px] text-fg-dark">
            Add this URL in your GitHub repo Settings → Webhooks. Set content
            type to <code>application/json</code>.
          </p>
        </div>
      </Card>

      {/* Rules */}
      <div>
        <p className="text-[10px] text-fg-dark uppercase mb-2">
          Automation Rules
        </p>
        {!rules?.length ? (
          <Card>
            <p className="text-sm text-fg-dim p-4 text-center">
              No webhook rules yet
            </p>
          </Card>
        ) : (
          <div className="space-y-2">
            {rules.map((r) => (
              <Card key={r.id}>
                <div className="flex items-center justify-between p-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span
                        className={`w-2 h-2 rounded-full ${r.enabled ? "bg-green" : "bg-fg-dark"}`}
                      />
                      <Badge variant="info">
                        {EVENT_TYPES.find((e) => e.value === r.event)?.label ??
                          r.event}
                      </Badge>
                      <Badge variant="default">{r.repoFilter}</Badge>
                      <Badge variant={r.action === "template" ? "purple" : "warning"}>
                        {r.action}
                      </Badge>
                      {!r.enabled && <Badge variant="default">disabled</Badge>}
                    </div>
                    <p className="text-[10px] text-fg-dim truncate">
                      {r.action === "template"
                        ? `Template: ${templates?.find((t) => t.id === r.templateId)?.name ?? r.templateId}`
                        : r.customPrompt?.slice(0, 120)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0 ml-2">
                    <Button
                      size="sm"
                      variant={r.enabled ? "ghost" : "secondary"}
                      onClick={() => toggle(r.id, !r.enabled)}
                      disabled={toggling === r.id}
                    >
                      {r.enabled ? "Disable" : "Enable"}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => remove(r.id)}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Recent events */}
      <div>
        <p className="text-[10px] text-fg-dark uppercase mb-2">
          Recent Events
        </p>
        <Card padding={false}>
          {!events?.length ? (
            <p className="text-sm text-fg-dim p-4 text-center">
              No webhook events received yet
            </p>
          ) : (
            <div className="max-h-72 overflow-auto">
              {events.map((e) => (
                <div
                  key={e.id}
                  className="flex items-center gap-3 px-3 py-2 border-b border-border last:border-b-0 text-xs"
                >
                  <Badge variant={e.matchedRule ? "success" : "default"}>
                    {e.event}
                  </Badge>
                  <span className="text-fg-dim truncate flex-1">
                    {e.repo}
                  </span>
                  <span className="text-fg-dark shrink-0">
                    {e.matchedRule ? "matched" : "no match"}
                  </span>
                  <span className="text-fg-dark shrink-0">
                    {formatRelative(e.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Create modal */}
      <Modal
        open={showCreate}
        onClose={() => setShowCreate(false)}
        title="New Webhook Rule"
      >
        <div className="space-y-4">
          <div>
            <label className="text-xs text-fg-dim block mb-1">
              Event Type
            </label>
            <Select
              value={editEvent}
              onChange={(e) => setEditEvent(e.target.value)}
            >
              {EVENT_TYPES.map((et) => (
                <option key={et.value} value={et.value}>
                  {et.label}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label className="text-xs text-fg-dim block mb-1">
              Repository Filter
            </label>
            <Input
              value={editRepoFilter}
              onChange={(e) => setEditRepoFilter(e.target.value)}
              placeholder="* or */dizzy-* or owner/repo"
            />
            <p className="text-[10px] text-fg-dark mt-1">
              Use * as wildcard. Example: */dizzy-* matches any org&apos;s
              dizzy- repos.
            </p>
          </div>

          <div>
            <label className="text-xs text-fg-dim block mb-1">Action</label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setEditAction("custom")}
                className={`flex-1 text-xs px-3 py-2 rounded border transition-colors ${
                  editAction === "custom"
                    ? "border-orange/60 bg-orange/10 text-orange"
                    : "border-border text-fg-dim hover:border-orange/30"
                }`}
              >
                Custom Prompt
              </button>
              <button
                type="button"
                onClick={() => setEditAction("template")}
                className={`flex-1 text-xs px-3 py-2 rounded border transition-colors ${
                  editAction === "template"
                    ? "border-magenta/60 bg-magenta/10 text-magenta"
                    : "border-border text-fg-dim hover:border-magenta/30"
                }`}
              >
                Run Template
              </button>
            </div>
          </div>

          {editAction === "custom" ? (
            <div>
              <label className="text-xs text-fg-dim block mb-1">Prompt</label>
              <Textarea
                value={editPrompt}
                onChange={(e) => setEditPrompt(e.target.value)}
                placeholder="Review the changes in {{event.pull_request.html_url}}"
                rows={3}
              />
              <p className="text-[10px] text-fg-dark mt-1">
                Use {"{{event.field}}"} to inject webhook payload values.
              </p>
            </div>
          ) : (
            <div>
              <label className="text-xs text-fg-dim block mb-1">
                Template
              </label>
              <Select
                value={editTemplateId}
                onChange={(e) => setEditTemplateId(e.target.value)}
              >
                <option value="">Select a template...</option>
                {templates?.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
              {!templates?.length && (
                <p className="text-[10px] text-orange mt-1">
                  No templates found. Create templates first.
                </p>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="ghost"
              onClick={() => {
                setShowCreate(false);
                resetForm();
              }}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={create}
              disabled={
                saving ||
                (editAction === "custom" && !editPrompt) ||
                (editAction === "template" && !editTemplateId)
              }
            >
              {saving ? "Creating..." : "Create Rule"}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
