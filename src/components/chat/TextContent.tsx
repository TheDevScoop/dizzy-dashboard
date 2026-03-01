interface Props {
  text: string;
}

interface Segment {
  type: "text" | "code_block" | "inline_code" | "bold";
  content: string;
  lang?: string;
}

function parseText(text: string): Segment[] {
  const segments: Segment[] = [];
  const lines = text.split("\n");
  let inCodeBlock = false;
  let codeLang = "";
  let codeLines: string[] = [];

  for (const line of lines) {
    if (!inCodeBlock && line.startsWith("```")) {
      inCodeBlock = true;
      codeLang = line.slice(3).trim();
      codeLines = [];
      continue;
    }
    if (inCodeBlock && line.startsWith("```")) {
      segments.push({
        type: "code_block",
        content: codeLines.join("\n"),
        lang: codeLang,
      });
      inCodeBlock = false;
      codeLang = "";
      codeLines = [];
      continue;
    }
    if (inCodeBlock) {
      codeLines.push(line);
      continue;
    }
    // Parse inline formatting
    segments.push({ type: "text", content: line + "\n" });
  }

  // Unclosed code block
  if (inCodeBlock) {
    segments.push({
      type: "code_block",
      content: codeLines.join("\n"),
      lang: codeLang,
    });
  }

  return segments;
}

function InlineText({ text }: { text: string }) {
  // Parse **bold** and `inline code`
  const parts: JSX.Element[] = [];
  const regex = /(\*\*(.+?)\*\*|`([^`]+)`)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      parts.push(<span key={key++}>{text.slice(lastIdx, match.index)}</span>);
    }
    if (match[2]) {
      parts.push(
        <strong key={key++} className="text-fg font-semibold">
          {match[2]}
        </strong>,
      );
    } else if (match[3]) {
      parts.push(
        <code
          key={key++}
          className="bg-bg-highlight text-magenta px-1 py-0.5 rounded text-xs"
        >
          {match[3]}
        </code>,
      );
    }
    lastIdx = match.index + match[0].length;
  }

  if (lastIdx < text.length) {
    parts.push(<span key={key++}>{text.slice(lastIdx)}</span>);
  }

  return <>{parts}</>;
}

export function TextContent({ text }: Props) {
  const segments = parseText(text);

  return (
    <div className="whitespace-pre-wrap break-words text-sm leading-relaxed">
      {segments.map((seg, i) => {
        if (seg.type === "code_block") {
          return (
            <div key={i} className="my-2 rounded-md overflow-hidden">
              {seg.lang && (
                <div className="bg-bg-surface px-3 py-1 text-xs text-fg-dim border-b border-border">
                  {seg.lang}
                </div>
              )}
              <pre className="bg-bg-dark p-3 text-xs overflow-x-auto">
                <code>{seg.content}</code>
              </pre>
            </div>
          );
        }
        return (
          <span key={i}>
            <InlineText text={seg.content} />
          </span>
        );
      })}
    </div>
  );
}
