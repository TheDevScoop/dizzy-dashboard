import { useApi } from "../../hooks/useApi.ts";
import { Card, CardHeader, CardTitle, Badge, Spinner } from "../ui/index.ts";

export function PermissionsTab() {
  const { data: pluginData, loading } = useApi<{
    permissions: { allow?: string[] };
  }>("/skills/plugins");

  if (loading) return <Spinner />;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Allowed Tools</CardTitle>
      </CardHeader>
      <div className="flex flex-wrap gap-1.5">
        {pluginData?.permissions?.allow?.length ? (
          pluginData.permissions.allow.map((perm, i) => (
            <Badge key={i} variant="default" className="font-mono text-xs">
              {perm}
            </Badge>
          ))
        ) : (
          <p className="text-sm text-fg-dim">No permissions configured</p>
        )}
      </div>
    </Card>
  );
}
