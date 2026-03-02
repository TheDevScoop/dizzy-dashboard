import { BrowserRouter, Routes, Route } from "react-router-dom";
import { Shell } from "./components/layout/Shell.tsx";
import { ChatProvider } from "./contexts/ChatContext.tsx";
import { ToastProvider } from "./contexts/ToastContext.tsx";
import { ThemeProvider } from "./contexts/ThemeContext.tsx";
import { ConfirmProvider } from "./contexts/ConfirmContext.tsx";
import { DashboardPage } from "./components/dashboard/DashboardPage.tsx";
import { ProjectsPage } from "./components/projects/ProjectsPage.tsx";
import { TasksPage } from "./components/tasks/TasksPage.tsx";
import { ToolsPage } from "./components/tools/ToolsPage.tsx";
import { SettingsPage } from "./components/settings/SettingsPage.tsx";
import { SessionsPage } from "./components/sessions/SessionsPage.tsx";
import { ChatPage } from "./components/chat/ChatPage.tsx";
import { TeamsPage } from "./components/teams/TeamsPage.tsx";
import { NotificationsPage } from "./components/notifications/NotificationsPage.tsx";
import { LogViewerPage } from "./components/logs/LogViewerPage.tsx";
import { DatabasePage } from "./components/database/DatabasePage.tsx";
import { DockerPage } from "./components/docker/DockerPage.tsx";
import { DeploysPage } from "./components/deploys/DeploysPage.tsx";
import { NginxPage } from "./components/nginx/NginxPage.tsx";
import { AutomationsPage } from "./components/automations/AutomationsPage.tsx";
import { RunsPage } from "./components/runs/RunsPage.tsx";
import { TemplatesPage } from "./components/templates/TemplatesPage.tsx";
import { AnalyticsPage } from "./components/analytics/AnalyticsPage.tsx";
import { PipelinesPage } from "./components/pipelines/PipelinesPage.tsx";

export function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <ToastProvider>
          <ConfirmProvider>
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
                  <Route path="/activity" element={<NotificationsPage />} />
                  <Route path="/logs" element={<LogViewerPage />} />
                  <Route path="/database" element={<DatabasePage />} />
                  <Route path="/docker" element={<DockerPage />} />
                  <Route path="/deploys" element={<DeploysPage />} />
                  <Route path="/nginx" element={<NginxPage />} />
                  <Route path="/automations" element={<AutomationsPage />} />
                  <Route path="/runs" element={<RunsPage />} />
                  <Route path="/templates" element={<TemplatesPage />} />
                  <Route path="/analytics" element={<AnalyticsPage />} />
                  <Route path="/pipelines" element={<PipelinesPage />} />
              </Route>
            </Routes>
          </ChatProvider>
          </ConfirmProvider>
        </ToastProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}
