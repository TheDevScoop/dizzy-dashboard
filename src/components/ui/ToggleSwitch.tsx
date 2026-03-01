interface Props {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  size?: "sm" | "md";
}

export function ToggleSwitch({ checked, onChange, disabled = false, size = "sm" }: Props) {
  const w = size === "sm" ? "w-8" : "w-10";
  const h = size === "sm" ? "h-4" : "h-5";
  const dot = size === "sm" ? "h-3 w-3" : "h-4 w-4";
  const translate = size === "sm" ? "translate-x-4" : "translate-x-5";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`
        relative inline-flex ${w} ${h} items-center rounded-full shrink-0
        transition-colors duration-200 cursor-pointer
        ${checked ? "bg-green" : "bg-fg-dark"}
        ${disabled ? "opacity-40 cursor-not-allowed" : ""}
      `}
    >
      <span
        className={`
          inline-block ${dot} rounded-full bg-white
          transition-transform duration-200
          ${checked ? translate : "translate-x-0.5"}
        `}
      />
    </button>
  );
}
