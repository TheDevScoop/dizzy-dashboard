import type { ChatMessage, ContentBlock } from "./types.ts";
import { TextContent } from "./TextContent.tsx";
import { ToolUseCard } from "./ToolUseCard.tsx";
import { AskUserQuestionCard } from "./AskUserQuestionCard.tsx";

interface Props {
  message: ChatMessage;
}

export function MessageBubble({ message }: Props) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end mb-3">
        <div className="max-w-[75%] bg-blue/15 border border-blue/20 rounded-lg px-4 py-2.5">
          <p className="text-sm text-fg whitespace-pre-wrap">{message.content as string}</p>
        </div>
      </div>
    );
  }

  if (message.role === "system") {
    return (
      <div className="flex justify-center mb-3">
        <div className="bg-red/10 border border-red/20 rounded-lg px-4 py-2 max-w-[85%]">
          <p className="text-xs text-red text-center">{message.content as string}</p>
        </div>
      </div>
    );
  }

  // Assistant message
  const blocks = message.content as ContentBlock[];

  if (!blocks || blocks.length === 0) {
    return (
      <div className="mb-3">
        <div className="flex items-center gap-2 text-fg-dim text-xs">
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-blue animate-pulse" />
          Thinking...
        </div>
      </div>
    );
  }

  return (
    <div className="mb-3 max-w-[90%]">
      {blocks.map((block, i) => {
        if (block.type === "text") {
          return <TextContent key={i} text={block.text} />;
        }
        if (block.type === "tool_use" && block.name === "AskUserQuestion") {
          return <AskUserQuestionCard key={i} block={block} />;
        }
        if (block.type === "tool_use") {
          return <ToolUseCard key={i} block={block} />;
        }
        if (block.type === "tool_result") {
          return null; // Tool results rendered inline with tool_use cards
        }
        return null;
      })}
    </div>
  );
}
