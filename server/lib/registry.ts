import { readFileSync, writeFileSync, existsSync } from "fs";
import type { Project } from "./projects.ts";

const REGISTRY_PATH = "/opt/apps/projects.json";

// Seed data — matches the original hardcoded PROJECTS array
const SEED_PROJECTS: Project[] = [
  { name: "milady", path: "/opt/apps/milady", description: "Milady AI platform (main repo)" },
  { name: "workspace", path: "/opt/apps/milady-workspace", description: "Milady development workspace" },
  { name: "plugin", path: "/opt/apps/milady-claude-plugin", description: "Milady Claude Code plugin" },
  { name: "polymarket", path: "/opt/apps/polymarket-agents", description: "Polymarket trading agents" },
  { name: "polymarket-builder", path: "/opt/apps/elizabao-plugin-polymarket-builder", description: "ElizaBao Polymarket Builder plugin" },
  { name: "agent-service", path: "/opt/apps/dizzy-dashboard/agent-service", description: "Claude Agent SDK service" },
  { name: "dashboard", path: "/opt/apps/dizzy-dashboard", description: "Dizzy Dashboard (monorepo)" },
  { name: "control", path: "/root", description: "Control plane (server management)" },
];

function readRegistry(): Project[] {
  try {
    const raw = readFileSync(REGISTRY_PATH, "utf-8");
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function writeRegistry(projects: Project[]): void {
  writeFileSync(REGISTRY_PATH, JSON.stringify(projects, null, 2) + "\n", "utf-8");
}

export function migrateIfNeeded(): void {
  if (!existsSync(REGISTRY_PATH)) {
    writeRegistry(SEED_PROJECTS);
    console.log(`[registry] Seeded ${REGISTRY_PATH} with ${SEED_PROJECTS.length} projects`);
  }
}

export function getProjects(): Project[] {
  return readRegistry();
}

export function findProject(name: string): Project | null {
  return readRegistry().find((p) => p.name === name) ?? null;
}

export function addProject(project: Project): void {
  const projects = readRegistry();
  if (projects.some((p) => p.name === project.name)) {
    throw new Error(`Project "${project.name}" already exists`);
  }
  projects.push(project);
  writeRegistry(projects);
}

export function removeProject(name: string): void {
  const projects = readRegistry();
  const filtered = projects.filter((p) => p.name !== name);
  if (filtered.length === projects.length) {
    throw new Error(`Project "${name}" not found`);
  }
  writeRegistry(filtered);
}
