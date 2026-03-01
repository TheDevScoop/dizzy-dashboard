export interface ProjectVariables {
  project: {
    name: string;
    path: string;
    description: string;
  };
  git: {
    branch: string;
    dirty: boolean;
    changedFiles: number;
    lastCommit: string;
  } | null;
  claudeMd: string | null;
  skills: Array<{ name: string; description?: string }>;
  agents: Array<{ name: string; description?: string }>;
  memory: Array<{ name: string; preview: string }>;
  tasks: {
    total: number;
    recent: Array<{
      type: string;
      prompt: string;
      status: string;
      error?: string;
      created_at: string;
    }>;
    errorRate: number;
    commonTypes: Array<{ type: string; count: number }>;
  };
  mcp: Array<{ name: string; type?: string }>;
  system: {
    cpuLoad: number;
    memoryPercent: number;
    diskPercent: string;
  };
}

export interface SmartSuggestion {
  label: string;
  prompt: string;
  reason: string;
}
