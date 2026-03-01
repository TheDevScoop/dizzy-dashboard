import { useState, useEffect, useRef } from "react";
import { api } from "../../lib/api.ts";

interface Skill {
  name: string;
  description?: string;
  hasContent: boolean;
}

interface Props {
  filter: string;
  onSelect: (command: string) => void;
  onClose: () => void;
}

export function SlashCommandMenu({ filter, onSelect, onClose }: Props) {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api<Skill[]>("/skills").then(setSkills).catch(() => {});
  }, []);

  const query = filter.toLowerCase();
  const filtered = skills.filter(
    (s) =>
      s.name.toLowerCase().includes(query) ||
      (s.description ?? "").toLowerCase().includes(query),
  );

  // Reset selection when filter changes
  useEffect(() => {
    setSelectedIndex(0);
  }, [filter]);

  // Scroll selected item into view
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const item = list.children[selectedIndex] as HTMLElement | undefined;
    item?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex]);

  // Keyboard nav is handled by parent — expose via global handler
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((i) => Math.min(i + 1, filtered.length - 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((i) => Math.max(i - 1, 0));
      } else if (e.key === "Tab" || (e.key === "Enter" && filtered.length > 0)) {
        e.preventDefault();
        if (filtered[selectedIndex]) {
          onSelect(filtered[selectedIndex].name);
        }
      } else if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  }, [filtered, selectedIndex, onSelect, onClose]);

  if (filtered.length === 0 && skills.length > 0) {
    return (
      <div className="absolute bottom-full left-0 right-0 mb-1 bg-bg-surface border border-border rounded-md shadow-lg p-3 z-20">
        <p className="text-xs text-fg-dark">No matching commands</p>
      </div>
    );
  }

  if (skills.length === 0) return null;

  return (
    <div
      ref={listRef}
      className="absolute bottom-full left-0 right-0 mb-1 bg-bg-surface border border-border rounded-md shadow-lg py-1 z-20 max-h-64 overflow-y-auto"
    >
      {filtered.map((skill, i) => (
        <button
          key={skill.name}
          type="button"
          onClick={() => onSelect(skill.name)}
          className={`w-full flex items-start gap-2.5 px-3 py-2 text-left transition-colors cursor-pointer ${
            i === selectedIndex
              ? "bg-blue/15 text-fg"
              : "text-fg-dim hover:bg-bg-highlight hover:text-fg"
          }`}
        >
          <span className="text-xs text-blue font-mono mt-0.5 shrink-0">
            /{skill.name}
          </span>
          {skill.description && (
            <span className="text-xs text-fg-dark truncate">
              {skill.description.length > 80
                ? skill.description.slice(0, 80) + "..."
                : skill.description}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
