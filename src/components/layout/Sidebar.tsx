import { NavLink } from "react-router-dom";
import { useChat } from "../../contexts/ChatContext.tsx";
import { useTheme } from "../../contexts/ThemeContext.tsx";

const NAV_ITEMS = [
  { to: "/", icon: "◆", label: "Dashboard" },
  { to: "/projects", icon: "◇", label: "Projects" },
  { to: "/tasks", icon: "▷", label: "Tasks" },
  { to: "/runs", icon: "▶", label: "Runs" },
  { to: "/templates", icon: "⊞", label: "Templates" },
  { to: "/pipelines", icon: "⟹", label: "Pipelines" },
  { to: "/teams", icon: "⬡", label: "Teams" },
  { to: "/chat", icon: "◈", label: "Chat" },
  { to: "/analytics", icon: "◫", label: "Analytics" },
  { to: "/automations", icon: "↻", label: "Automations" },
  { to: "/sessions", icon: "◎", label: "Sessions" },
  { to: "/activity", icon: "◉", label: "Activity" },
  { to: "/logs", icon: "▤", label: "Logs" },
  { to: "/database", icon: "▦", label: "Database" },
  { to: "/docker", icon: "▣", label: "Docker" },
  { to: "/deploys", icon: "▲", label: "Deploys" },
  { to: "/nginx", icon: "▬", label: "Nginx" },
  { to: "/tools", icon: "⚙", label: "Tools" },
  { to: "/settings", icon: "☰", label: "Settings" },
];

interface SidebarProps {
  onOpenPalette: () => void;
}

export function Sidebar({ onOpenPalette }: SidebarProps) {
  const { terminals, streamingCount } = useChat();
  const { theme, toggle } = useTheme();

  return (
    <aside className="w-56 bg-bg-dark border-r border-border flex flex-col h-full shrink-0">
      <div className="p-4 border-b border-border">
        <div className="flex items-center gap-2">
          <span className="text-xl">🌀</span>
          <div>
            <h1 className="text-sm font-bold text-fg">Dizzy</h1>
            <p className="text-xs text-fg-dim">Control Plane</p>
          </div>
        </div>
      </div>

      {/* Cmd+K search button */}
      <div className="px-2 pt-2">
        <button
          type="button"
          onClick={onOpenPalette}
          aria-label="Open command palette"
          className="w-full flex items-center gap-2 px-3 py-1.5 rounded-md border border-border text-fg-dim hover:text-fg hover:border-blue/40 transition-colors text-xs bg-bg-dark/50"
        >
          <span className="text-[10px]">⌘</span>
          <span className="flex-1 text-left">Search…</span>
          <kbd className="text-[9px] px-1 border border-border rounded">K</kbd>
        </button>
      </div>

      <nav className="flex-1 p-2 space-y-0.5 mt-1">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === "/"}
            className={({ isActive }) =>
              `flex items-center gap-2.5 px-3 py-2 rounded-md text-sm transition-colors ${
                isActive
                  ? "bg-blue/15 text-blue font-medium"
                  : "text-fg-dim hover:text-fg hover:bg-bg-highlight"
              }`
            }
          >
            <span className="text-xs w-4 text-center">{item.icon}</span>
            <span className="flex-1">{item.label}</span>
            {item.to === "/chat" && terminals.length > 0 && (
              <span className="flex items-center gap-1">
                <span className="text-[10px] text-fg-dark">{terminals.length}</span>
                {streamingCount > 0 && (
                  <span className="w-1.5 h-1.5 rounded-full bg-blue animate-pulse" />
                )}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="p-3 border-t border-border flex items-center justify-between">
        <p className="text-xs text-fg-dark">dizzy@droplet</p>
        <button
          type="button"
          onClick={toggle}
          title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
          className="text-xs text-fg-dim hover:text-fg transition-colors px-1.5 py-0.5 rounded hover:bg-bg-highlight"
        >
          {theme === "dark" ? "☀" : "◑"}
        </button>
      </div>
    </aside>
  );
}
