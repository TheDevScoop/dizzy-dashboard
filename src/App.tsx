import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Shell } from "./components/layout/Shell.tsx";
import { ChatProvider } from "./contexts/ChatContext.tsx";
import { ToastProvider } from "./contexts/ToastContext.tsx";
import { ThemeProvider } from "./contexts/ThemeContext.tsx";
import { DashboardPage } from "./components/dashboard/DashboardPage.tsx";
import { ProjectsPage } from "./components/projects/ProjectsPage.tsx";
import { TasksPage } from "./components/tasks/TasksPage.tsx";
import { ToolsPage } from "./components/tools/ToolsPage.tsx";
import { SettingsPage } from "./components/settings/SettingsPage.tsx";
import { SessionsPage } from "./components/sessions/SessionsPage.tsx";
import { ChatPage } from "./components/chat/ChatPage.tsx";
import { TeamsPage } from "./components/teams/TeamsPage.tsx";

export function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <ToastProvider>
          <ChatProvider>
            <Routes>
                <Route element={<Shell />}>
                  <Route path="/" element={<DashboardPage />} />
                  <Route path="/projects" element={<ProjectsPage />} />
                  <Route path="/tasks" element={<TasksPage />} />
                  <Route path="/teams" element={<TeamsPage />} />
                  <Route path="/chat" element={<ChatPage />} />
                  <Route path="/tools" element={<ToolsPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="/sessions" element={<SessionsPage />} />
              </Route>
            </Routes>
          </ChatProvider>
        </ToastProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}
