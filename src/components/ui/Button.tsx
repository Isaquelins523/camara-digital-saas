import React from "react";
import { cn } from "@/lib/utils";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "danger" | "success";
  size?: "sm" | "md" | "lg" | "touch";
}

const VARIANT_CLASSES: Record<NonNullable<ButtonProps["variant"]>, string> = {
  primary:
    "bg-civic-900 text-white hover:bg-civic-800 border border-civic-900 shadow-sm hover:shadow-glow-civic",
  secondary:
    "bg-legislative-700 text-white hover:bg-legislative-800 border border-legislative-700 shadow-sm hover:shadow-glow-emerald",
  outline:
    "bg-surface-elevated text-ink border border-line hover:bg-surface-muted hover:border-slate-300 shadow-sm",
  ghost:
    "bg-transparent text-ink hover:bg-surface-muted border border-transparent",
  danger:
    "bg-red-700 text-white hover:bg-red-800 border border-red-700 shadow-sm",
  success:
    "bg-emerald-700 text-white hover:bg-emerald-800 border border-emerald-700 shadow-sm hover:shadow-glow-emerald",
};

const SIZE_CLASSES: Record<NonNullable<ButtonProps["size"]>, string> = {
  sm: "min-h-[36px] px-3 py-1.5 text-xs",
  md: "min-h-[44px] px-4 py-2 text-sm",
  lg: "min-h-[48px] px-5 py-2.5 text-base",
  touch: "min-h-[56px] px-6 py-3 text-lg font-bold tracking-wide",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", type = "button", ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          "inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100",
          VARIANT_CLASSES[variant],
          SIZE_CLASSES[size],
          className
        )}
        {...props}
      />
    );
  }
);

Button.displayName = "Button";
