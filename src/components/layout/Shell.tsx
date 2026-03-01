import { Outlet, useLocation } from "react-router-dom";
import { Sidebar } from "./Sidebar.tsx";

export function Shell() {
  const { pathname } = useLocation();
  const isChat = pathname === "/chat";

  return (
    <div className="flex h-full">
      <Sidebar />
      <main className={`flex-1 overflow-auto ${isChat ? "p-0" : "p-6"}`}>
        <Outlet />
      </main>
    </div>
  );
}
