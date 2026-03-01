export interface CallbackPayload {
  taskId: string;
  status: "completed" | "failed" | "progress";
  result?: string;
  error?: string;
  sessionId?: string;
  metadata?: Record<string, unknown>;
}

/**
 * POST task results back to ElizaOS (or any callback URL).
 */
export async function sendCallback(
  url: string,
  payload: CallbackPayload,
): Promise<boolean> {
  try {
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });

    if (!resp.ok) {
      console.error(
        `[callback] Failed to POST to ${url}: ${resp.status} ${resp.statusText}`,
      );
      return false;
    }

    console.log(`[callback] Delivered to ${url} (task=${payload.taskId})`);
    return true;
  } catch (err) {
    console.error(
      `[callback] Error posting to ${url}:`,
      err instanceof Error ? err.message : err,
    );
    return false;
  }
}
