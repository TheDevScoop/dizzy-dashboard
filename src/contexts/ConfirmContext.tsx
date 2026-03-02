import { createContext, useContext, useState, useCallback, useEffect, useRef, type ReactNode } from "react";

interface ConfirmOptions {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "danger" | "warning" | "default";
}

interface ConfirmContextValue {
  confirm: (options: ConfirmOptions | string) => Promise<boolean>;
}

const ConfirmContext = createContext<ConfirmContextValue | null>(null);

export function useConfirm() {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error("useConfirm must be used inside ConfirmProvider");
  return ctx.confirm;
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{
    open: boolean;
    options: ConfirmOptions;
    resolve: ((value: boolean) => void) | null;
  }>({ open: false, options: { message: "" }, resolve: null });

  const confirmRef = useRef<HTMLButtonElement>(null);

  const confirm = useCallback((input: ConfirmOptions | string): Promise<boolean> => {
    const options = typeof input === "string" ? { message: input } : input;
    return new Promise((resolve) => {
      setState({ open: true, options, resolve });
    });
  }, []);

  const handleClose = useCallback((result: boolean) => {
    state.resolve?.(result);
    setState({ open: false, options: { message: "" }, resolve: null });
  }, [state.resolve]);

  // Focus confirm button when dialog opens
  useEffect(() => {
    if (state.open) {
      setTimeout(() => confirmRef.current?.focus(), 20);
    }
  }, [state.open]);

  // Handle Escape key
  useEffect(() => {
    if (!state.open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleClose(false);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [state.open, handleClose]);

  const variantClass =
    state.options.variant === "danger"
      ? "border-red/60 bg-red/10 text-red hover:bg-red/20"
      : state.options.variant === "warning"
        ? "border-orange/60 bg-orange/10 text-orange hover:bg-orange/20"
        : "border-blue/60 bg-blue/10 text-blue hover:bg-blue/20";

  return (
    <ConfirmContext.Provider value={{ confirm }}>
      {children}
      {state.open && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm"
          onClick={() => handleClose(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-title"
        >
          <div
            className="w-full max-w-sm mx-4 bg-bg-surface border border-border rounded-lg shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 border-b border-border">
              <h2 id="confirm-title" className="text-sm font-semibold text-fg">
                {state.options.title || "Confirm"}
              </h2>
            </div>
            <div className="px-5 py-4">
              <p className="text-sm text-fg-dim">{state.options.message}</p>
            </div>
            <div className="flex justify-end gap-2 px-5 py-3 border-t border-border">
              <button
                type="button"
                onClick={() => handleClose(false)}
                className="px-3 py-1.5 text-xs rounded border border-border text-fg-dim hover:text-fg hover:bg-bg-highlight transition-colors"
              >
                {state.options.cancelLabel || "Cancel"}
              </button>
              <button
                ref={confirmRef}
                type="button"
                onClick={() => handleClose(true)}
                className={`px-3 py-1.5 text-xs rounded border transition-colors ${variantClass}`}
              >
                {state.options.confirmLabel || "Confirm"}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}
