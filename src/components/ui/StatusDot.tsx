type Status = "online" | "offline" | "warning" | "busy";

const colors: Record<Status, string> = {
  online: "bg-green",
  offline: "bg-fg-dark",
  warning: "bg-orange",
  busy: "bg-yellow",
};

interface Props {
  status: Status;
  pulse?: boolean;
  className?: string;
}

export function StatusDot({ status, pulse = false, className = "" }: Props) {
  return (
    <span className={`relative inline-flex h-2.5 w-2.5 ${className}`}>
      {pulse && status === "online" && (
        <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${colors[status]} opacity-75`} />
      )}
      <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${colors[status]}`} />
    </span>
  );
}
