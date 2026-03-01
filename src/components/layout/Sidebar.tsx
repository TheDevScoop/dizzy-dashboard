import { NavLink } from "react-router-dom";
import { useChat } from "../../contexts/ChatContext.tsx";

const NAV_ITEMS = [
  { to: "/", icon: "◆", label: "Dashboard" },
  { to: "/projects", icon: "◇", label: "Projects" },
  { to: "/tasks", icon: "▷", label: "Tasks" },
  { to: "/teams", icon: "⬡", label: "Teams" },
  { to: "/chat", icon: "◈", label: "Chat" },
  { to: "/tools", icon: "⚙", label: "Tools" },
  { to: "/settings", icon: "☰", label: "Settings" },
  { to: "/sessions", icon: "◎", label: "Sessions" },
];

export function Sidebar() {
  const { terminals, streamingCount } = useChat();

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

      <nav className="flex-1 p-2 space-y-0.5">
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

      <div className="p-3 border-t border-border">
        <p className="text-xs text-fg-dark text-center">dizzy@droplet</p>
      </div>
    </aside>
  );
}
