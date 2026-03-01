import { useState, useEffect } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { Card, CardHeader, CardTitle, Badge, Button, Input, Select, ToggleSwitch } from "../ui/index.ts";
import { api } from "../../lib/api.ts";

type Section = "permissions" | "model" | "env" | "hooks" | "advanced" | "raw" | "identity";

export function SettingsPage() {
  const { data: settings, refetch: refetchSettings } = useApi<any>("/config/settings");
  const [section, setSection] = useState<Section>("permissions");

  // Permission management
  const [allowRules, setAllowRules] = useState<string[]>([]);
  const [denyRules, setDenyRules] = useState<string[]>([]);
  const [askRules, setAskRules] = useState<string[]>([]);
  const [newAllow, setNewAllow] = useState("");
  const [newDeny, setNewDeny] = useState("");
  const [newAsk, setNewAsk] = useState("");

  // Model & performance
  const [model, setModel] = useState("");
  const [effortLevel, setEffortLevel] = useState("");

  // Environment
  const [envVars, setEnvVars] = useState<[string, string][]>([]);
  const [newEnvKey, setNewEnvKey] = useState("");
  const [newEnvVal, setNewEnvVal] = useState("");

  // Advanced toggles
  const [autoMemory, setAutoMemory] = useState(true);
  const [respectGitignore, setRespectGitignore] = useState(true);

  // Advanced settings
  const [advMaxThinking, setAdvMaxThinking] = useState("");
  const [advMaxOutput, setAdvMaxOutput] = useState("");
  const [advAutocompact, setAdvAutocompact] = useState("");
  const [advToolSearch, setAdvToolSearch] = useState("");
  const [advAgentTeams, setAdvAgentTeams] = useState(false);
  const [advBackgroundTasks, setAdvBackgroundTasks] = useState(true);
  const [advPromptSuggestions, setAdvPromptSuggestions] = useState(true);
  const [adv1MContext, setAdv1MContext] = useState(true);
  const [advCleanupDays, setAdvCleanupDays] = useState("");

  // Raw JSON
  const [rawJson, setRawJson] = useState("");
  const [rawError, setRawError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!settings) return;
    const perms = settings.permissions ?? {};
    setAllowRules(perms.allow ?? []);
    setDenyRules(perms.deny ?? []);
    setAskRules(perms.ask ?? []);
    setModel(settings.model ?? "");
    setEffortLevel(settings.env?.CLAUDE_CODE_EFFORT_LEVEL ?? "");
    setAutoMemory(settings.env?.CLAUDE_CODE_DISABLE_AUTO_MEMORY !== "1");
    setRespectGitignore(settings.respectGitignore !== false);
    const env = settings.env ?? {};
    setEnvVars(Object.entries(env) as [string, string][]);
    setRawJson(JSON.stringify(settings, null, 2));
    // Advanced
    setAdvMaxThinking(env.MAX_THINKING_TOKENS ?? "");
    setAdvMaxOutput(env.CLAUDE_CODE_MAX_OUTPUT_TOKENS ?? "");
    setAdvAutocompact(env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE ?? "");
    setAdvToolSearch(env.ENABLE_TOOL_SEARCH ?? "");
    setAdvAgentTeams(env.CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS === "true");
    setAdvBackgroundTasks(env.CLAUDE_CODE_DISABLE_BACKGROUND_TASKS !== "1");
    setAdvPromptSuggestions(env.CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION !== "false");
    setAdv1MContext(env.CLAUDE_CODE_DISABLE_1M_CONTEXT !== "1");
    setAdvCleanupDays(settings.cleanupPeriodDays?.toString() ?? "");
  }, [settings]);

  const saveAll = async (partial?: any) => {
    const current = { ...settings, ...partial };
    // Merge permissions
    current.permissions = {
      ...current.permissions,
      allow: partial?.permissions?.allow ?? allowRules,
      deny: partial?.permissions?.deny ?? denyRules.length ? denyRules : undefined,
      ask: partial?.permissions?.ask ?? askRules.length ? askRules : undefined,
    };
    // Clean undefined arrays
    if (!current.permissions.deny?.length) delete current.permissions.deny;
    if (!current.permissions.ask?.length) delete current.permissions.ask;

    await api("/config/settings", {
      method: "PUT",
      body: JSON.stringify(current),
    });
    setSaved(true);
    refetchSettings();
    setTimeout(() => setSaved(false), 2000);
  };

  const addRule = (type: "allow" | "deny" | "ask") => {
    const input = type === "allow" ? newAllow : type === "deny" ? newDeny : newAsk;
    const setter = type === "allow" ? setAllowRules : type === "deny" ? setDenyRules : setAskRules;
    const clear = type === "allow" ? setNewAllow : type === "deny" ? setNewDeny : setNewAsk;
    if (!input.trim()) return;
    setter((prev) => [...prev, input.trim()]);
    clear("");
  };

  const removeRule = (type: "allow" | "deny" | "ask", idx: number) => {
    const setter = type === "allow" ? setAllowRules : type === "deny" ? setDenyRules : setAskRules;
    setter((prev) => prev.filter((_, i) => i !== idx));
  };

  const savePermissions = () => {
    saveAll({ permissions: { allow: allowRules, deny: denyRules, ask: askRules } });
  };

  const saveModel = () => {
    const env = { ...settings?.env };
    if (effortLevel) env.CLAUDE_CODE_EFFORT_LEVEL = effortLevel;
    else delete env.CLAUDE_CODE_EFFORT_LEVEL;
    if (!autoMemory) env.CLAUDE_CODE_DISABLE_AUTO_MEMORY = "1";
    else delete env.CLAUDE_CODE_DISABLE_AUTO_MEMORY;
    saveAll({ model: model || undefined, env, respectGitignore });
  };

  const saveEnv = () => {
    const env: Record<string, string> = {};
    for (const [k, v] of envVars) {
      if (k.trim()) env[k.trim()] = v;
    }
    saveAll({ env });
  };

  const saveAdvanced = () => {
    const env = { ...settings?.env };
    if (advMaxThinking) env.MAX_THINKING_TOKENS = advMaxThinking;
    else delete env.MAX_THINKING_TOKENS;
    if (advMaxOutput) env.CLAUDE_CODE_MAX_OUTPUT_TOKENS = advMaxOutput;
    else delete env.CLAUDE_CODE_MAX_OUTPUT_TOKENS;
    if (advAutocompact) env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE = advAutocompact;
    else delete env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE;
    if (advToolSearch) env.ENABLE_TOOL_SEARCH = advToolSearch;
    else delete env.ENABLE_TOOL_SEARCH;
    if (advAgentTeams) env.CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS = "true";
    else delete env.CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS;
    if (!advBackgroundTasks) env.CLAUDE_CODE_DISABLE_BACKGROUND_TASKS = "1";
    else delete env.CLAUDE_CODE_DISABLE_BACKGROUND_TASKS;
    if (!advPromptSuggestions) env.CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION = "false";
    else delete env.CLAUDE_CODE_ENABLE_PROMPT_SUGGESTION;
    if (!adv1MContext) env.CLAUDE_CODE_DISABLE_1M_CONTEXT = "1";
    else delete env.CLAUDE_CODE_DISABLE_1M_CONTEXT;
    const partial: any = { env };
    if (advCleanupDays) partial.cleanupPeriodDays = parseInt(advCleanupDays, 10);
    saveAll(partial);
  };

  const saveRaw = async () => {
    try {
      const parsed = JSON.parse(rawJson);
      setRawError("");
      await api("/config/settings", { method: "PUT", body: JSON.stringify(parsed) });
      setSaved(true);
      refetchSettings();
      setTimeout(() => setSaved(false), 2000);
    } catch (e: any) {
      setRawError(e.message);
    }
  };

  const sections: { key: Section; label: string }[] = [
    { key: "permissions", label: "Permissions" },
    { key: "model", label: "Model & Behavior" },
    { key: "env", label: "Environment" },
    { key: "advanced", label: "Advanced" },
    { key: "raw", label: "Raw JSON" },
    { key: "identity", label: "Identity" },
  ];

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-fg">Settings</h2>
        {saved && <Badge variant="success">Saved</Badge>}
      </div>

      <div className="flex gap-1 border-b border-border pb-px">
        {sections.map((s) => (
          <button
            key={s.key}
            onClick={() => setSection(s.key)}
            className={`px-4 py-2 text-sm transition-colors cursor-pointer rounded-t-md ${
              section === s.key
                ? "text-blue border-b-2 border-blue bg-blue/5 font-medium"
                : "text-fg-dim hover:text-fg"
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {/* Permissions */}
      {section === "permissions" && (
        <div className="space-y-6">
          {(["allow", "deny", "ask"] as const).map((type) => {
            const rules = type === "allow" ? allowRules : type === "deny" ? denyRules : askRules;
            const input = type === "allow" ? newAllow : type === "deny" ? newDeny : newAsk;
            const setInput = type === "allow" ? setNewAllow : type === "deny" ? setNewDeny : setNewAsk;
            const color = type === "allow" ? "success" : type === "deny" ? "danger" : "warning";
            return (
              <Card key={type}>
                <CardHeader>
                  <CardTitle className="capitalize">{type} Rules</CardTitle>
                  <Badge variant={color}>{rules.length}</Badge>
                </CardHeader>
                <div className="flex flex-wrap gap-1.5 mb-3">
                  {rules.map((r, i) => (
                    <span
                      key={i}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-bg-dark border border-border text-xs font-mono text-fg group"
                    >
                      {r}
                      <button
                        type="button"
                        onClick={() => removeRule(type, i)}
                        className="text-fg-dark hover:text-red cursor-pointer opacity-0 group-hover:opacity-100"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-2">
                  <Input
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder='Bash(npm run *), Read(.env), WebFetch(domain:example.com)'
                    className="flex-1"
                    onKeyDown={(e) => e.key === "Enter" && addRule(type)}
                  />
                  <Button size="sm" variant="secondary" onClick={() => addRule(type)}>Add</Button>
                </div>
              </Card>
            );
          })}
          <Button onClick={savePermissions}>Save Permissions</Button>
        </div>
      )}

      {/* Model & Behavior */}
      {section === "model" && (
        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Model Selection</CardTitle></CardHeader>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-fg-dim mb-1.5">Default Model</label>
                <Select value={model} onChange={(e: any) => setModel(e.target.value)}>
                  <option value="">system default (opus)</option>
                  <option value="opus">opus</option>
                  <option value="sonnet">sonnet</option>
                  <option value="haiku">haiku</option>
                </Select>
              </div>
              <div>
                <label className="block text-xs font-medium text-fg-dim mb-1.5">Effort Level</label>
                <Select value={effortLevel} onChange={(e: any) => setEffortLevel(e.target.value)}>
                  <option value="">default (high)</option>
                  <option value="low">low</option>
                  <option value="medium">medium</option>
                  <option value="high">high</option>
                </Select>
              </div>
            </div>
          </Card>
          <Card>
            <CardHeader><CardTitle>Behavior</CardTitle></CardHeader>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-sm text-fg">Auto Memory</span>
                  <p className="text-xs text-fg-dark">Automatically save patterns and corrections</p>
                </div>
                <ToggleSwitch checked={autoMemory} onChange={(v) => setAutoMemory(v)} />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-sm text-fg">Respect .gitignore</span>
                  <p className="text-xs text-fg-dark">Skip files matching .gitignore patterns</p>
                </div>
                <ToggleSwitch checked={respectGitignore} onChange={(v) => setRespectGitignore(v)} />
              </div>
            </div>
          </Card>
          <Button onClick={saveModel}>Save</Button>
        </div>
      )}

      {/* Environment Variables */}
      {section === "env" && (
        <Card>
          <CardHeader><CardTitle>Environment Variables</CardTitle></CardHeader>
          <p className="text-xs text-fg-dark mb-3">Injected as environment variables in Claude Code sessions</p>
          <div className="space-y-2">
            {envVars.map(([k, v], i) => (
              <div key={i} className="flex gap-2 items-center">
                <Input
                  value={k}
                  onChange={(e) => {
                    const next = [...envVars];
                    next[i] = [e.target.value, v];
                    setEnvVars(next);
                  }}
                  className="flex-1 font-mono"
                  placeholder="KEY"
                />
                <Input
                  value={v}
                  onChange={(e) => {
                    const next = [...envVars];
                    next[i] = [k, e.target.value];
                    setEnvVars(next);
                  }}
                  className="flex-1 font-mono"
                  placeholder="value"
                />
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setEnvVars(envVars.filter((_, j) => j !== i))}
                  className="text-red hover:text-red"
                >
                  ×
                </Button>
              </div>
            ))}
            <div className="flex gap-2 items-center">
              <Input value={newEnvKey} onChange={(e) => setNewEnvKey(e.target.value)} className="flex-1 font-mono" placeholder="NEW_KEY" />
              <Input value={newEnvVal} onChange={(e) => setNewEnvVal(e.target.value)} className="flex-1 font-mono" placeholder="value" />
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  if (newEnvKey.trim()) {
                    setEnvVars([...envVars, [newEnvKey.trim(), newEnvVal]]);
                    setNewEnvKey("");
                    setNewEnvVal("");
                  }
                }}
              >
                Add
              </Button>
            </div>
          </div>
          <div className="mt-4">
            <Button onClick={saveEnv}>Save Environment</Button>
          </div>
        </Card>
      )}

      {/* Advanced */}
      {section === "advanced" && (
        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle>Performance</CardTitle></CardHeader>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-fg-dim mb-1.5">Max Thinking Tokens</label>
                  <Input
                    type="number"
                    value={advMaxThinking}
                    onChange={(e) => setAdvMaxThinking(e.target.value)}
                    placeholder="31999"
                    className="font-mono"
                  />
                  <p className="text-[10px] text-fg-dark mt-1">Extended thinking budget (default 31999)</p>
                </div>
                <div>
                  <label className="block text-xs font-medium text-fg-dim mb-1.5">Max Output Tokens</label>
                  <Input
                    type="number"
                    value={advMaxOutput}
                    onChange={(e) => setAdvMaxOutput(e.target.value)}
                    placeholder="32000"
                    className="font-mono"
                  />
                  <p className="text-[10px] text-fg-dark mt-1">Max output tokens (default 32000)</p>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-fg-dim mb-1.5">Autocompact Threshold (%)</label>
                <div className="flex items-center gap-3">
                  <Input
                    type="number"
                    min="0"
                    max="100"
                    value={advAutocompact}
                    onChange={(e) => setAdvAutocompact(e.target.value)}
                    placeholder="80"
                    className="w-24 font-mono"
                  />
                  <p className="text-[10px] text-fg-dark">Context window % before auto-compaction (0-100)</p>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-fg-dim mb-1.5">Tool Search</label>
                <Select value={advToolSearch} onChange={(e: any) => setAdvToolSearch(e.target.value)}>
                  <option value="">auto (default)</option>
                  <option value="true">enabled</option>
                  <option value="false">disabled</option>
                </Select>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader><CardTitle>Features</CardTitle></CardHeader>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-sm text-fg">Agent Teams</span>
                  <p className="text-xs text-fg-dark">Enable experimental multi-agent team coordination</p>
                </div>
                <ToggleSwitch checked={advAgentTeams} onChange={(v) => setAdvAgentTeams(v)} />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-sm text-fg">Background Tasks</span>
                  <p className="text-xs text-fg-dark">Allow background task execution</p>
                </div>
                <ToggleSwitch checked={advBackgroundTasks} onChange={(v) => setAdvBackgroundTasks(v)} />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-sm text-fg">Prompt Suggestions</span>
                  <p className="text-xs text-fg-dark">Show suggested prompts after responses</p>
                </div>
                <ToggleSwitch checked={advPromptSuggestions} onChange={(v) => setAdvPromptSuggestions(v)} />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-sm text-fg">1M Context Window</span>
                  <p className="text-xs text-fg-dark">Enable extended 1M token context</p>
                </div>
                <ToggleSwitch checked={adv1MContext} onChange={(v) => setAdv1MContext(v)} />
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader><CardTitle>Maintenance</CardTitle></CardHeader>
            <div>
              <label className="block text-xs font-medium text-fg-dim mb-1.5">Session Cleanup (days)</label>
              <div className="flex items-center gap-3">
                <Input
                  type="number"
                  value={advCleanupDays}
                  onChange={(e) => setAdvCleanupDays(e.target.value)}
                  placeholder="30"
                  className="w-24 font-mono"
                />
                <p className="text-[10px] text-fg-dark">Delete inactive sessions older than N days (default 30)</p>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader><CardTitle>Hook Events Reference</CardTitle></CardHeader>
            <div className="text-xs text-fg-dim">
              {[
                "SessionStart", "SessionEnd", "UserPromptSubmit",
                "PreToolUse", "PostToolUse", "PostToolUseFailure",
                "PermissionRequest", "Notification", "Stop",
                "SubagentStart", "SubagentStop", "TeammateIdle",
                "TaskCompleted", "ConfigChange",
                "WorktreeCreate", "WorktreeRemove", "PreCompact",
              ].map((ev) => (
                <Badge key={ev} variant="default" className="mr-1 mb-1">{ev}</Badge>
              ))}
            </div>
          </Card>

          <Button onClick={saveAdvanced}>Save Advanced</Button>
        </div>
      )}

      {/* Raw JSON */}
      {section === "raw" && (
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <CardTitle>settings.local.json</CardTitle>
              <span className="text-xs text-fg-dark font-mono">~/.claude/settings.local.json</span>
            </div>
            <div className="flex items-center gap-2">
              {rawError && <Badge variant="danger">Invalid JSON</Badge>}
              <Button size="sm" onClick={saveRaw}>Save</Button>
            </div>
          </CardHeader>
          <textarea
            className="w-full h-96 bg-bg-dark border border-border rounded p-3 text-xs font-mono text-fg resize-y focus:outline-none focus:border-blue"
            value={rawJson}
            onChange={(e) => setRawJson(e.target.value)}
            spellCheck={false}
          />
        </Card>
      )}

      {/* Identity */}
      {section === "identity" && (
        <Card>
          <CardHeader><CardTitle>Identity</CardTitle></CardHeader>
          <div className="grid grid-cols-2 gap-y-2 text-sm">
            <span className="text-fg-dim">GitHub</span>
            <span className="text-fg font-mono">Dizzy-isy-is-not-a-bot</span>
            <span className="text-fg-dim">Email</span>
            <span className="text-fg font-mono">dizzyisnotabot@proton.me</span>
            <span className="text-fg-dim">SSH Key</span>
            <span className="text-fg font-mono">/root/.ssh/id_ed25519_dizzy</span>
            <span className="text-fg-dim">Owner</span>
            <span className="text-fg font-mono">@Dexploarer</span>
          </div>
        </Card>
      )}
    </div>
  );
}
