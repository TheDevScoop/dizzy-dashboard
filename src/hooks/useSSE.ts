import { useState, useEffect, useRef } from "react";
import { sseUrl } from "../lib/api.ts";

export function useSSE(path: string | null) {
  const [messages, setMessages] = useState<any[]>([]);
  const [connected, setConnected] = useState(false);
  const sourceRef = useRef<EventSource | null>(null);

  useEffect(() => {
    if (!path) return;

    const source = new EventSource(sseUrl(path));
    sourceRef.current = source;
    setConnected(true);

    source.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        setMessages((prev) => [...prev, data]);
        if (data.type === "result" || data.type === "error" || data.type === "cancelled") {
          source.close();
          setConnected(false);
        }
      } catch {
        // Non-JSON message
      }
    };

    source.onerror = () => {
      source.close();
      setConnected(false);
    };

    return () => {
      source.close();
      setConnected(false);
    };
  }, [path]);

  const clear = () => setMessages([]);

  return { messages, connected, clear };
}
