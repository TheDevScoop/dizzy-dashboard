import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { SkillsTab } from "./SkillsTab.tsx";
import { McpTab } from "./McpTab.tsx";
import { HooksTab } from "./HooksTab.tsx";
import { AgentsTab } from "./AgentsTab.tsx";
import { PermissionsTab } from "./PermissionsTab.tsx";
import { MemoryTab } from "./MemoryTab.tsx";
import { RulesTab } from "./RulesTab.tsx";
import { PluginsTab } from "./PluginsTab.tsx";
import { VariablesTab } from "./VariablesTab.tsx";

type Tab = "skills" | "mcp" | "hooks" | "agents" | "plugins" | "rules" | "memory" | "permissions" | "variables";

export function ToolsPage() {
  const [tab, setTab] = useState<Tab>("skills");
  const { data: skills } = useApi<any[]>("/skills");
  const { data: mcpServers } = useApi<any[]>("/mcp");
  const { data: hooks } = useApi<any[]>("/hooks");
  const { data: agents } = useApi<any[]>("/agents");
  const { data: plugins } = useApi<any[]>("/plugins");
  const { data: rules } = useApi<any[]>("/rules");
  const { data: memory } = useApi<any[]>("/memory");
  const { data: pluginPerms } = useApi<{ permissions: { allow?: string[] } }>("/skills/plugins");
  const { data: variables } = useApi<any[]>("/variables");

  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: "skills", label: "Skills", count: skills?.length ?? 0 },
    { key: "agents", label: "Subagents", count: agents?.length ?? 0 },
    { key: "mcp", label: "MCP", count: mcpServers?.length ?? 0 },
    { key: "hooks", label: "Hooks", count: hooks?.length ?? 0 },
    { key: "plugins", label: "Plugins", count: plugins?.length ?? 0 },
    { key: "rules", label: "Rules", count: rules?.length ?? 0 },
    { key: "memory", label: "Memory", count: memory?.reduce((a: number, p: any) => a + p.files.length, 0) ?? 0 },
    { key: "permissions", label: "Permissions", count: pluginPerms?.permissions?.allow?.length ?? 0 },
    { key: "variables", label: "Variables", count: variables?.length ?? 0 },
  ];

  return (
    <div className="space-y-6 max-w-6xl">
      <h2 className="text-lg font-bold text-fg">Tools & Configuration</h2>

      <div className="flex gap-1 border-b border-border pb-px overflow-x-auto">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-3 py-2 text-sm transition-colors cursor-pointer rounded-t-md whitespace-nowrap ${
              tab === t.key
                ? "text-blue border-b-2 border-blue bg-blue/5 font-medium"
                : "text-fg-dim hover:text-fg"
            }`}
          >
            {t.label}
            <span className="ml-1 text-xs text-fg-dark">({t.count})</span>
          </button>
        ))}
      </div>

      {tab === "skills" && <SkillsTab />}
      {tab === "agents" && <AgentsTab />}
      {tab === "mcp" && <McpTab />}
      {tab === "hooks" && <HooksTab />}
      {tab === "plugins" && <PluginsTab />}
      {tab === "rules" && <RulesTab />}
      {tab === "memory" && <MemoryTab />}
      {tab === "permissions" && <PermissionsTab />}
      {tab === "variables" && <VariablesTab />}
    </div>
  );
}
