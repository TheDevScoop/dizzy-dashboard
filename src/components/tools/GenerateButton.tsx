import { useState, useRef } from "react";
import { api, sseUrl } from "../../lib/api.ts";
import { Button, Spinner } from "../ui/index.ts";

interface Props {
  type: "skill" | "hook" | "mcp" | "persona";
  onComplete: () => void;
}

type Phase = "idle" | "input" | "streaming" | "done" | "error";

export function GenerateButton({ type, onComplete }: Props) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [description, setDescription] = useState("");
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const sourceRef = useRef<EventSource | null>(null);

  const handleGenerate = async () => {
    if (!description.trim()) return;
    setPhase("streaming");
    setProgress("Submitting to agent...");
    setError("");

    try {
      const res = await api<{ id: string }>(`/generate/${type}`, {
        method: "POST",
        body: JSON.stringify({ description: description.trim() }),
      });

      const taskId = res.id;
      setProgress("Agent is working...");

      const source = new EventSource(sseUrl(`/tasks/${taskId}/stream`));
      sourceRef.current = source;

      source.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data);
          if (parsed.type === "assistant" && parsed.data?.content) {
            const textBlock = parsed.data.content.find(
              (b: any) => b.type === "text"
            );
            if (textBlock) {
              setProgress(textBlock.text.slice(0, 200));
            }
            const toolBlock = parsed.data.content.find(
              (b: any) => b.type === "tool_use"
            );
            if (toolBlock) {
              setProgress(`Using ${toolBlock.name}...`);
            }
          }
          if (parsed.type === "result") {
            setPhase("done");
            source.close();
            sourceRef.current = null;
            onComplete();
            // Auto-reset after a moment
            setTimeout(() => {
              setPhase("idle");
              setDescription("");
              setProgress("");
            }, 2000);
          }
          if (parsed.type === "error") {
            setPhase("error");
            setError(parsed.data?.error ?? "Generation failed");
            source.close();
            sourceRef.current = null;
          }
        } catch {}
      };

      source.onerror = () => {
        setPhase("error");
        setError("Stream connection lost");
        source.close();
        sourceRef.current = null;
      };
    } catch (err) {
      setPhase("error");
      setError(err instanceof Error ? err.message : "Failed to start generation");
    }
  };

  const handleCancel = () => {
    sourceRef.current?.close();
    sourceRef.current = null;
    setPhase("idle");
    setDescription("");
    setProgress("");
    setError("");
  };

  if (phase === "idle") {
    return (
      <Button
        variant="ghost"
        size="sm"
        onClick={() => setPhase("input")}
      >
        + Generate
      </Button>
    );
  }

  if (phase === "input") {
    return (
      <div className="flex flex-col gap-2 p-3 bg-bg-dark rounded-lg border border-border">
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={`Describe the ${type} you want to create...`}
          className="w-full bg-bg border border-border rounded-md px-3 py-2 text-sm text-fg placeholder-fg-dark focus:outline-none focus:border-blue resize-none"
          rows={3}
          autoFocus
        />
        <div className="flex gap-2 justify-end">
          <Button variant="ghost" size="sm" onClick={handleCancel}>
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={handleGenerate}
            disabled={!description.trim()}
          >
            Generate
          </Button>
        </div>
      </div>
    );
  }

  if (phase === "streaming") {
    return (
      <div className="p-3 bg-bg-dark rounded-lg border border-blue/30 space-y-2">
        <div className="flex items-center gap-2">
          <Spinner size="sm" />
          <span className="text-xs text-blue font-medium">Generating...</span>
        </div>
        <p className="text-xs text-fg-dim line-clamp-3 font-mono">{progress}</p>
        <Button variant="ghost" size="sm" onClick={handleCancel}>
          Cancel
        </Button>
      </div>
    );
  }

  if (phase === "done") {
    return (
      <div className="p-3 bg-green/10 rounded-lg border border-green/30">
        <span className="text-xs text-green font-medium">
          Created successfully
        </span>
      </div>
    );
  }

  // error
  return (
    <div className="p-3 bg-red/10 rounded-lg border border-red/30 space-y-2">
      <span className="text-xs text-red font-medium">{error}</span>
      <div>
        <Button variant="ghost" size="sm" onClick={handleCancel}>
          Dismiss
        </Button>
      </div>
    </div>
  );
}
