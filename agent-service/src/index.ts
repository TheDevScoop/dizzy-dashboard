import { createServer } from "node:http";
import { initDB, closeDB } from "./db.js";
import { handleRequest } from "./router.js";
import { tryRegisterWithEliza } from "./eliza-discovery.js";

const PORT = parseInt(process.env.PORT ?? "3100", 10);

async function main(): Promise<void> {
  console.log("[claude-agent-service] Initializing...");

  // Initialize database
  await initDB();

  // Create HTTP server
  const server = createServer((req, res) => {
    handleRequest(req, res).catch((err) => {
      console.error("[server] Unhandled error:", err);
      if (!res.headersSent) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Internal server error" }));
      }
    });
  });

  server.listen(PORT, async () => {
    console.log(`[claude-agent-service] Listening on port ${PORT}`);

    // Try optional ElizaOS registration (non-blocking)
    const elizaConnected = await tryRegisterWithEliza();
    if (elizaConnected) {
      console.log("[claude-agent-service] ElizaOS integration active");
    } else {
      console.log("[claude-agent-service] Running standalone (no ElizaOS)");
    }
  });

  // Graceful shutdown
  const shutdown = async (signal: string) => {
    console.log(`[claude-agent-service] Received ${signal}, shutting down...`);
    server.close();
    await closeDB();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error("[claude-agent-service] Fatal error:", err);
  process.exit(1);
});
