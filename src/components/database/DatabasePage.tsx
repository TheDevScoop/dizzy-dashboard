import { useState } from "react";
import { useApi } from "../../hooks/useApi.ts";
import { api } from "../../lib/api.ts";
import { useToast } from "../../contexts/ToastContext.tsx";
import { Card, CardHeader, CardTitle, Badge, Button, Textarea, Spinner } from "../ui/index.ts";

interface DbStatus {
  connected: boolean;
  version?: string;
  info?: string;
  error?: string;
}

interface Database {
  name: string;
  size: string;
}

interface TableInfo {
  name: string;
  size: string;
  columns: number;
}

interface TableDetail {
  name: string;
  rowCount: number;
  columns: { name: string; type: string; nullable: boolean; default: string | null }[];
}

export function DatabasePage() {
  const { data: status } = useApi<DbStatus>("/database/status", 30_000);
  const { data: databases } = useApi<Database[]>("/database/databases", 30_000);
  const [selectedDb, setSelectedDb] = useState("defaultdb");
  const { data: tables, refetch: refetchTables } = useApi<TableInfo[]>(
    `/database/tables?db=${selectedDb}`,
    30_000
  );
  const [selectedTable, setSelectedTable] = useState<string | null>(null);
  const [tableDetail, setTableDetail] = useState<TableDetail | null>(null);
  const [tableRows, setTableRows] = useState<string | null>(null);
  const [sql, setSql] = useState("");
  const [queryResult, setQueryResult] = useState<string | null>(null);
  const [queryError, setQueryError] = useState<string | null>(null);
  const [querying, setQuerying] = useState(false);
  const { toast } = useToast();

  const inspectTable = async (name: string) => {
    setSelectedTable(name);
    setTableRows(null);
    try {
      const detail = await api<TableDetail>(`/database/tables/${name}?db=${selectedDb}`);
      setTableDetail(detail);
    } catch (err: any) {
      toast(err.message || "Failed to inspect table", "error");
    }
  };

  const previewRows = async (name: string) => {
    try {
      const data = await api<{ result: string }>(`/database/tables/${name}/rows?db=${selectedDb}&limit=20`);
      setTableRows(data.result);
    } catch (err: any) {
      setTableRows(`Error: ${err.message}`);
    }
  };

  const runQuery = async () => {
    if (!sql.trim()) return;
    setQuerying(true);
    setQueryResult(null);
    setQueryError(null);
    try {
      const data = await api<{ result: string; error?: string; warning?: boolean }>(
        "/database/query",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sql, db: selectedDb }),
        }
      );
      if (data.error) {
        setQueryError(data.error);
      } else {
        setQueryResult(data.result);
      }
    } catch (err: any) {
      setQueryError(err.message);
    }
    setQuerying(false);
  };

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-bold text-fg">Database Explorer</h2>
          {status?.connected ? (
            <Badge variant="success">Connected</Badge>
          ) : (
            <Badge variant="danger">Disconnected</Badge>
          )}
        </div>
        {databases && (
          <select
            value={selectedDb}
            onChange={(e) => { setSelectedDb(e.target.value); setSelectedTable(null); }}
            className="text-xs bg-bg-dark border border-border rounded px-2 py-1.5 text-fg"
          >
            {databases.map((db) => (
              <option key={db.name} value={db.name}>
                {db.name} ({db.size})
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="grid grid-cols-[240px_1fr] gap-4">
        {/* Table list */}
        <div>
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Tables</CardTitle>
              <Badge variant="default">{tables?.length ?? 0}</Badge>
            </CardHeader>
            <div className="space-y-0.5 max-h-[50vh] overflow-auto">
              {tables?.map((t) => (
                <button
                  key={t.name}
                  type="button"
                  onClick={() => inspectTable(t.name)}
                  className={`w-full text-left px-3 py-2 text-xs transition-colors ${
                    selectedTable === t.name
                      ? "bg-blue/10 text-blue"
                      : "text-fg-dim hover:text-fg hover:bg-bg-highlight"
                  }`}
                >
                  <div className="font-medium">{t.name}</div>
                  <div className="text-[10px] text-fg-dark mt-0.5">
                    {t.columns} cols · {t.size}
                  </div>
                </button>
              )) ?? (
                <p className="text-xs text-fg-dim p-3">No tables found</p>
              )}
            </div>
          </Card>
        </div>

        {/* Main area */}
        <div className="space-y-4">
          {/* Table detail */}
          {tableDetail && (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <CardTitle className="text-sm">{tableDetail.name}</CardTitle>
                  <Badge variant="info">{tableDetail.rowCount} rows</Badge>
                </div>
                <Button size="sm" variant="secondary" onClick={() => previewRows(tableDetail.name)}>
                  Preview Data
                </Button>
              </CardHeader>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="text-left p-2 text-fg-dim font-medium">Column</th>
                      <th className="text-left p-2 text-fg-dim font-medium">Type</th>
                      <th className="text-left p-2 text-fg-dim font-medium">Nullable</th>
                      <th className="text-left p-2 text-fg-dim font-medium">Default</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tableDetail.columns.map((col) => (
                      <tr key={col.name} className="border-b border-border/50 hover:bg-bg-highlight/50">
                        <td className="p-2 text-fg font-medium">{col.name}</td>
                        <td className="p-2 text-cyan">{col.type}</td>
                        <td className="p-2 text-fg-dim">{col.nullable ? "YES" : "NO"}</td>
                        <td className="p-2 text-fg-dark">{col.default || "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Row preview */}
              {tableRows && (
                <div className="border-t border-border mt-2 pt-2">
                  <pre className="font-mono text-[10px] leading-4 bg-bg-dark p-3 rounded overflow-auto max-h-60 text-fg-dim">
                    {tableRows}
                  </pre>
                </div>
              )}
            </Card>
          )}

          {/* Query editor */}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">SQL Query</CardTitle>
              <Button size="sm" variant="primary" onClick={runQuery} disabled={querying || !sql.trim()}>
                {querying ? "Running..." : "Execute"}
              </Button>
            </CardHeader>
            <Textarea
              value={sql}
              onChange={(e) => setSql(e.target.value)}
              placeholder="SELECT * FROM ..."
              rows={4}
              className="font-mono text-xs"
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                  e.preventDefault();
                  runQuery();
                }
              }}
            />
            <p className="text-[10px] text-fg-dark mt-1 px-1">Ctrl+Enter to execute</p>

            {queryError && (
              <div className="mt-2 p-2 rounded bg-red/10 border border-red/30 text-xs text-red">
                {queryError}
              </div>
            )}
            {queryResult && (
              <pre className="mt-2 font-mono text-[10px] leading-4 bg-bg-dark p-3 rounded overflow-auto max-h-60 text-fg-dim">
                {queryResult}
              </pre>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
