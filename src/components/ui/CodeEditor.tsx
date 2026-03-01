import type { TextareaHTMLAttributes } from "react";

interface Props extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
}

export function CodeEditor({ label, className = "", ...props }: Props) {
  return (
    <div>
      {label && (
        <label className="block text-xs font-medium text-fg-dim mb-1.5">
          {label}
        </label>
      )}
      <textarea
        className={`w-full bg-bg-dark border border-border rounded-md px-3 py-2 text-sm text-fg font-mono placeholder-fg-dark focus:outline-none focus:border-blue focus:ring-1 focus:ring-blue/50 transition-colors resize-y min-h-[200px] leading-relaxed ${className}`}
        spellCheck={false}
        {...props}
      />
    </div>
  );
}
