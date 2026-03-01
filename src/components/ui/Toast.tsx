import { useToast, type Toast } from "../../contexts/ToastContext.tsx";

const VARIANT_STYLES: Record<Toast["variant"], string> = {
  success: "border-green/50 bg-bg text-green",
  error:   "border-red/50 bg-bg text-red",
  warning: "border-orange/50 bg-bg text-orange",
  info:    "border-blue/50 bg-bg text-blue",
};

const VARIANT_ICONS: Record<Toast["variant"], string> = {
  success: "✓",
  error:   "✕",
  warning: "⚠",
  info:    "◈",
};

function ToastItem({ toast }: { toast: Toast }) {
  const { dismiss } = useToast();
  return (
    <div
      className={`flex items-start gap-2.5 px-3 py-2.5 rounded-lg border shadow-lg text-sm font-medium animate-slide-in ${VARIANT_STYLES[toast.variant]}`}
      style={{ minWidth: "240px", maxWidth: "360px" }}
    >
      <span className="text-xs mt-px shrink-0">{VARIANT_ICONS[toast.variant]}</span>
      <span className="flex-1 text-fg text-xs leading-relaxed">{toast.message}</span>
      <button
        type="button"
        onClick={() => dismiss(toast.id)}
        className="text-fg-dim hover:text-fg text-xs transition-colors shrink-0 mt-px"
      >
        ✕
      </button>
    </div>
  );
}

export function ToastContainer() {
  const { toasts } = useToast();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-4 right-4 z-[100] flex flex-col gap-2 pointer-events-none">
      {toasts.map((t) => (
        <div key={t.id} className="pointer-events-auto">
          <ToastItem toast={t} />
        </div>
      ))}
    </div>
  );
}
