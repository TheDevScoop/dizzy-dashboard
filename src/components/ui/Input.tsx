import type { InputHTMLAttributes, TextareaHTMLAttributes } from "react";

const inputBase =
  "w-full bg-bg-dark border border-border rounded-md px-3 py-2 text-sm text-fg placeholder-fg-dark focus:outline-none focus:border-blue focus:ring-1 focus:ring-blue/50 transition-colors";

export function Input({ className = "", ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`${inputBase} ${className}`} {...props} />;
}

export function Textarea({ className = "", ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`${inputBase} resize-y min-h-[80px] ${className}`} {...props} />;
}

export function Select({
  className = "",
  ...props
}: InputHTMLAttributes<HTMLSelectElement> & { children: React.ReactNode }) {
  return (
    <select
      className={`${inputBase} cursor-pointer ${className}`}
      {...(props as any)}
    />
  );
}
