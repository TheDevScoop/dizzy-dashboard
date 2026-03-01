import type { TrayName } from "./index.ts";

interface TrayCount {
  mcp: number;
  hooks: number;
  cron: number;
}

interface Props {
  activeTray: TrayName | null;
  onToggle: (tray: TrayName) => void;
  counts: TrayCount;
}

const trays: { key: TrayName; label: string; color: string; border: string }[] = [
  { key: "mcp", label: "MCP", color: "bg-blue/15 text-blue", border: "border-blue" },
  { key: "hooks", label: "Hooks", color: "bg-magenta/15 text-magenta", border: "border-magenta" },
  { key: "cron", label: "Cron", color: "bg-orange/15 text-orange", border: "border-orange" },
];

export function TrayBar({ activeTray, onToggle, counts }: Props) {
  return (
    <div className="flex items-center gap-1.5 px-3 py-1.5 border-b border-border bg-bg-dark shrink-0">
      {trays.map(({ key, label, color, border }) => {
        const active = activeTray === key;
        const count = counts[key];
        return (
          <button
            key={key}
            type="button"
            onClick={() => onToggle(key)}
            className={`
              inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium
              transition-colors cursor-pointer
              ${active ? `bg-bg-highlight border-b-2 ${border}` : `${color} hover:bg-bg-highlight`}
            `}
          >
            {label}
            {count > 0 && (
              <span className={`inline-flex items-center justify-center min-w-[1rem] h-4 px-1 rounded-full text-[10px] font-semibold ${color}`}>
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
