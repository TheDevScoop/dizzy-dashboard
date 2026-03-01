import type { HTMLAttributes } from "react";

type Variant = "default" | "success" | "warning" | "danger" | "info" | "purple";

const variants: Record<Variant, string> = {
  default: "bg-bg-highlight text-fg-dim",
  success: "bg-green/15 text-green",
  warning: "bg-orange/15 text-orange",
  danger: "bg-red/15 text-red",
  info: "bg-cyan/15 text-cyan",
  purple: "bg-magenta/15 text-magenta",
};

interface Props extends HTMLAttributes<HTMLSpanElement> {
  variant?: Variant;
}

export function Badge({ variant = "default", className = "", ...props }: Props) {
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${variants[variant]} ${className}`}
      {...props}
    />
  );
}
