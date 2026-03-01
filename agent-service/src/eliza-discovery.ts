const ELIZA_URL = process.env.ELIZA_URL ?? "http://localhost:2138";
const SELF_URL = process.env.AGENT_SERVICE_URL ?? "http://localhost:3100";

export async function tryRegisterWithEliza(): Promise<boolean> {
  try {
    const health = await fetch(`${ELIZA_URL}/api/status`, {
      signal: AbortSignal.timeout(3_000),
    });
    if (!health.ok) return false;

    const resp = await fetch(`${ELIZA_URL}/api/claude-agent/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        serviceUrl: SELF_URL,
        capabilities: ["coding", "deploy", "analyze", "orchestrate"],
      }),
      signal: AbortSignal.timeout(5_000),
    });

    if (resp.ok) {
      console.log(`[eliza-discovery] Registered with ElizaOS at ${ELIZA_URL}`);
      return true;
    }
    return false;
  } catch {
    console.log("[eliza-discovery] ElizaOS not detected, running standalone");
    return false;
  }
}
