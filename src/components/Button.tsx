import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "quiet";

const VARIANT_CLASSES: Record<Variant, string> = {
  primary:
    "bg-pen text-white hover:bg-pen-dark disabled:bg-ink-faint disabled:text-white/90",
  secondary:
    "border border-rule-strong bg-sheet text-ink hover:border-ink-faint hover:bg-paper disabled:text-ink-faint",
  quiet:
    "text-ink-soft underline decoration-rule-strong underline-offset-4 hover:text-ink hover:decoration-ink-soft disabled:text-ink-faint disabled:no-underline",
};

export function Button({
  variant = "secondary",
  className = "",
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  const shape = variant === "quiet" ? "px-1 py-1" : "rounded-md px-3.5 py-2";
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed ${shape} ${VARIANT_CLASSES[variant]} ${className}`}
      {...props}
    />
  );
}
