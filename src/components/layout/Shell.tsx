import { useState, useEffect } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { Sidebar } from "./Sidebar.tsx";
import { CommandPalette } from "../ui/CommandPalette.tsx";
import { ToastContainer } from "../ui/Toast.tsx";

export function Shell() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const isChat = pathname === "/chat";
  const [paletteOpen, setPaletteOpen] = useState(false);

  // Global Cmd+K / Ctrl+K listener
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  // Listen for postMessage from Electrobun desktop shell
  useEffect(() => {
    const handler = (e: MessageEvent) => {
      if (e.data?.source !== "dizzy-desktop") return;
      const { type, data } = e.data;
      if (type === "navigate" && typeof data === "string") {
        navigate(data);
      } else if (type === "open-command-palette") {
        setPaletteOpen(true);
      }
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, [navigate]);

  return (
    <div className="flex h-full">
      <Sidebar onOpenPalette={() => setPaletteOpen(true)} />
      <main className={`flex-1 overflow-auto ${isChat ? "p-0" : "p-6"}`}>
        <Outlet />
      </main>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <ToastContainer />
    </div>
  );
}
