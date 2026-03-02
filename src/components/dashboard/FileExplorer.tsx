import { useState, useCallback } from "react";
import { api } from "../../lib/api.ts";
import { useApi } from "../../hooks/useApi.ts";
import { useToast } from "../../contexts/ToastContext.tsx";
import { Card, CardHeader, CardTitle, Badge, Button } from "../ui/index.ts";

interface FileEntry {
  name: string;
  path: string;
  type: "file" | "dir";
  size?: number;
  ext?: string;
  modified?: string;
}

interface DirListing {
  project: string;
  path: string;
  entries: FileEntry[];
}

interface FileContent {
  path: string;
  name: string;
  ext: string;
  size: number;
  modified: string;
  content: string;
  lines: number;
}

const EXT_COLORS: Record<string, string> = {
  ".ts": "text-blue",
  ".tsx": "text-cyan",
  ".js": "text-yellow",
  ".jsx": "text-yellow",
  ".json": "text-orange",
  ".md": "text-green",
  ".css": "text-magenta",
  ".html": "text-orange",
  ".py": "text-blue",
  ".sh": "text-green",
  ".toml": "text-orange",
  ".yaml": "text-orange",
  ".yml": "text-orange",
};

function fileIcon(entry: FileEntry): string {
  if (entry.type === "dir") return "📁";
  const ext = entry.ext ?? "";
  const icons: Record<string, string> = {
    ".ts": "⟨⟩", ".tsx": "⚛", ".js": "⟨⟩", ".jsx": "⚛",
    ".json": "{}", ".md": "📝", ".css": "🎨", ".html": "🌐",
    ".sh": "⬥", ".py": "🐍", ".sql": "🗄",
    ".toml": "⚙", ".yaml": "⚙", ".yml": "⚙",
  };
  return icons[ext] ?? "·";
}

function fmtSize(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}K`;
  return `${(bytes / 1024 / 1024).toFixed(1)}M`;
}

function FileViewer({ file, onClose }: { file: FileContent; onClose: () => void }) {
  const lines = file.content.split("\n");
  const extColor = EXT_COLORS[file.ext] ?? "text-fg-dim";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-bg-dark/80 backdrop-blur-sm">
      <div className="bg-bg rounded-xl border border-border shadow-2xl w-full max-w-4xl max-h-[85vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <div className="flex items-center gap-2">
            <span className={`text-xs font-mono ${extColor}`}>{file.ext || "txt"}</span>
            <span className="text-sm font-medium text-fg">{file.name}</span>
            <span className="text-xs text-fg-dark">{file.lines} lines · {fmtSize(file.size)}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close file viewer"
            className="text-fg-dim hover:text-fg transition-colors text-sm px-2 py-1 rounded hover:bg-bg-highlight"
          >
            ✕ close
          </button>
        </div>
        {/* Content */}
        <div className="overflow-auto flex-1 p-0">
          <table className="w-full text-xs font-mono border-collapse">
            <tbody>
              {lines.map((line, i) => (
                <tr key={i} className="hover:bg-bg-highlight/40 group">
                  <td className="select-none w-12 text-right pr-4 pl-3 py-px text-fg-dark group-hover:text-fg-dim border-r border-border/40 sticky left-0 bg-bg group-hover:bg-bg-highlight/40">
                    {i + 1}
                  </td>
                  <td className="pl-4 pr-3 py-px text-fg whitespace-pre">
                    {line || "\u200b"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export function FileExplorer() {
  const { toast } = useToast();
  const { data: projectList } = useApi<{ name: string }[]>("/projects");
  const [project, setProject] = useState("milady");
  const [currentPath, setCurrentPath] = useState("");
  const [listing, setListing] = useState<DirListing | null>(null);
  const [loading, setLoading] = useState(false);
  const [fileContent, setFileContent] = useState<FileContent | null>(null);
  const [fileLoading, setFileLoading] = useState(false);

  const loadDir = useCallback(async (proj: string, relPath: string) => {
    setLoading(true);
    try {
      const enc = encodeURIComponent(relPath);
      const data = await api<DirListing>(`/files/${proj}?path=${enc}`);
      setListing(data);
      setCurrentPath(relPath);
    } catch (err: any) {
      toast(err.message || "Failed to load directory", "error");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadFile = async (proj: string, relPath: string) => {
    setFileLoading(true);
    try {
      const enc = encodeURIComponent(relPath);
      const data = await api<FileContent>(`/files/${proj}/content?path=${enc}`);
      setFileContent(data);
    } catch (err: any) {
      toast(err.message || "Failed to load file", "error");
    } finally {
      setFileLoading(false);
    }
  };

  const selectProject = (proj: string) => {
    setProject(proj);
    setListing(null);
    setCurrentPath("");
    loadDir(proj, "");
  };

  // Breadcrumb parts
  const breadcrumbs = currentPath
    ? ["", ...currentPath.split("/")].filter((_, i, arr) => !(i === 0 && arr.length === 1))
    : [];
  const bcPaths = breadcrumbs.map((_, i, arr) => arr.slice(1, i + 1).join("/"));

  return (
    <>
      {fileContent && (
        <FileViewer file={fileContent} onClose={() => setFileContent(null)} />
      )}
      <Card>
        <CardHeader>
          <CardTitle>File Explorer</CardTitle>
          {loading && <span className="text-[10px] text-fg-dim animate-pulse">loading…</span>}
        </CardHeader>

        <div className="space-y-3">
          {/* Project selector */}
          <div className="flex flex-wrap gap-1">
            {projectList?.map((p) => (
              <button
                key={p.name}
                type="button"
                onClick={() => selectProject(p.name)}
                className={`text-[10px] px-2 py-1 rounded border transition-colors ${
                  project === p.name
                    ? "border-teal/60 bg-teal/10 text-teal"
                    : "border-border text-fg-dim hover:border-teal/40 hover:text-fg"
                }`}
              >
                {p.name}
              </button>
            ))}
            {!listing && (
              <Button size="sm" variant="secondary" onClick={() => loadDir(project, "")}>
                Browse
              </Button>
            )}
          </div>

          {listing && (
            <>
              {/* Breadcrumb */}
              <div className="flex items-center gap-1 text-[10px] text-fg-dim overflow-x-auto">
                <button
                  type="button"
                  onClick={() => loadDir(project, "")}
                  className="hover:text-teal transition-colors shrink-0"
                >
                  {project}
                </button>
                {breadcrumbs.slice(1).map((part, i) => (
                  <span key={i} className="flex items-center gap-1 shrink-0">
                    <span className="text-fg-dark">/</span>
                    <button
                      type="button"
                      onClick={() => loadDir(project, bcPaths[i + 1])}
                      className="hover:text-teal transition-colors"
                    >
                      {part}
                    </button>
                  </span>
                ))}
              </div>

              {/* Entries */}
              <div className="space-y-px max-h-72 overflow-y-auto pr-0.5">
                {currentPath && (
                  <button
                    type="button"
                    onClick={() => {
                      const parent = currentPath.split("/").slice(0, -1).join("/");
                      loadDir(project, parent);
                    }}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-bg-highlight text-fg-dim text-xs"
                  >
                    <span>↑</span>
                    <span>..</span>
                  </button>
                )}
                {listing.entries.map((entry) => {
                  const extColor = EXT_COLORS[entry.ext ?? ""] ?? "text-fg-dim";
                  return (
                    <button
                      key={entry.path}
                      type="button"
                      disabled={fileLoading}
                      onClick={() => {
                        if (entry.type === "dir") {
                          loadDir(project, entry.path);
                        } else {
                          loadFile(project, entry.path);
                        }
                      }}
                      className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-bg-highlight text-left transition-colors group"
                    >
                      <span className={`text-[11px] w-4 text-center shrink-0 ${entry.type === "dir" ? "text-yellow" : extColor}`}>
                        {fileIcon(entry)}
                      </span>
                      <span className={`text-xs flex-1 truncate ${entry.type === "dir" ? "text-fg font-medium" : "text-fg"}`}>
                        {entry.name}
                      </span>
                      {entry.size !== undefined && entry.type === "file" && (
                        <span className="text-[10px] text-fg-dark shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                          {fmtSize(entry.size)}
                        </span>
                      )}
                    </button>
                  );
                })}
                {listing.entries.length === 0 && (
                  <p className="text-xs text-fg-dim text-center py-4">Empty directory</p>
                )}
              </div>
            </>
          )}

          {!listing && !loading && (
            <div className="text-center py-6">
              <p className="text-xs text-fg-dim mb-2">Select a project to browse files</p>
            </div>
          )}
        </div>
      </Card>
    </>
  );
}
