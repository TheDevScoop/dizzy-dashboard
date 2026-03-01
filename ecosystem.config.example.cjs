module.exports = {
  apps: [
    {
      name: "dizzy-dashboard",
      script: "server/index.ts",
      interpreter: "bun",
      cwd: "/opt/apps/dizzy-dashboard",
      env: {
        PORT: 3200,
        NODE_ENV: "production",
      },
      max_memory_restart: "256M",
      error_file: "/opt/logs/dizzy-dashboard-error.log",
      out_file: "/opt/logs/dizzy-dashboard-out.log",
    },
    {
      name: "claude-agent",
      script: "agent-service/dist/index.js",
      cwd: "/opt/apps/dizzy-dashboard",
      env: {
        PORT: "3100",
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://user:pass@host:port/dbname?sslmode=require",
        AGENT_MODEL: "claude-sonnet-4-6",
        ORCHESTRATOR_MODEL: "claude-sonnet-4-6",
        CLAUDECODE: "",
        CLAUDE_CODE_ENTRYPOINT: "",
      },
      max_restarts: 10,
      restart_delay: 5000,
      max_memory_restart: "1G",
    },
  ],
};
