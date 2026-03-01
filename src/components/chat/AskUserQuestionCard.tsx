import type { ToolUseBlock } from "./types.ts";

interface QuestionOption {
  label: string;
  description?: string;
}

interface Question {
  question: string;
  header?: string;
  options: QuestionOption[];
  multiSelect?: boolean;
}

interface Props {
  block: ToolUseBlock;
}

export function AskUserQuestionCard({ block }: Props) {
  const input = block.input as { questions?: Question[] };
  const questions = input.questions ?? [];

  if (questions.length === 0) return null;

  return (
    <div className="my-2 rounded-lg border border-magenta/30 bg-magenta/5 overflow-hidden">
      <div className="flex items-center gap-2 px-3 py-2 bg-magenta/10 border-b border-magenta/20">
        <span className="text-sm">❓</span>
        <span className="text-xs font-semibold text-magenta">Clarifying Question</span>
        {questions.length > 1 && (
          <span className="text-xs text-fg-dim">({questions.length} questions)</span>
        )}
      </div>
      <div className="p-3 space-y-3">
        {questions.map((q, qi) => (
          <div key={qi}>
            {q.header && (
              <span className="inline-block bg-magenta/15 text-magenta text-xs font-medium px-2 py-0.5 rounded mb-1.5">
                {q.header}
              </span>
            )}
            <p className="text-sm text-fg mb-2">{q.question}</p>
            {q.multiSelect && (
              <p className="text-xs text-fg-dim mb-1.5 italic">Multiple selections allowed</p>
            )}
            <div className="flex flex-wrap gap-1.5">
              {q.options.map((opt, oi) => (
                <div
                  key={oi}
                  className="bg-bg-highlight border border-border rounded-md px-2.5 py-1.5 text-xs"
                  title={opt.description}
                >
                  <span className="text-fg">{opt.label}</span>
                  {opt.description && (
                    <span className="text-fg-dim ml-1.5">— {opt.description}</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}
        <p className="text-xs text-fg-dark italic mt-2">
          Auto-resolved by agent in headless mode
        </p>
      </div>
    </div>
  );
}
