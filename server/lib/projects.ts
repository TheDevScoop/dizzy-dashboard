export interface Project {
  name: string;
  path: string;
  description: string;
}

export const PROJECTS: Project[] = [
  { name: "milady", path: "/opt/apps/milady", description: "Milady AI platform (main repo)" },
  { name: "workspace", path: "/opt/apps/milady-workspace", description: "Milady development workspace" },
  { name: "plugin", path: "/opt/apps/milady-claude-plugin", description: "Milady Claude Code plugin" },
  { name: "polymarket", path: "/opt/apps/polymarket-agents", description: "Polymarket trading agents" },
  { name: "polymarket-builder", path: "/opt/apps/elizabao-plugin-polymarket-builder", description: "ElizaBao Polymarket Builder plugin" },
  { name: "agent-service", path: "/opt/apps/dizzy-dashboard/agent-service", description: "Claude Agent SDK service" },
  { name: "dashboard", path: "/opt/apps/dizzy-dashboard", description: "Dizzy Dashboard (monorepo)" },
  { name: "control", path: "/root", description: "Control plane (server management)" },
];
