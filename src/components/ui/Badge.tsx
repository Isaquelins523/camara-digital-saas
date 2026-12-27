import React from "react";
import { cn } from "@/lib/utils";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: "green" | "yellow" | "orange" | "red" | "navy" | "slate" | "diamond";
  dot?: boolean;
}

const VARIANT_CLASSES: Record<NonNullable<BadgeProps["variant"]>, string> = {
  green: "bg-emerald-50 text-emerald-800 border-emerald-200/90",
  yellow: "bg-amber-50 text-amber-900 border-amber-200/90",
  orange: "bg-orange-50 text-orange-900 border-orange-200/90",
  red: "bg-red-50 text-red-800 border-red-200/90",
  navy: "bg-civic-50 text-civic-900 border-civic-200/80",
  slate: "bg-slate-100/90 text-slate-700 border-slate-200/90",
  diamond: "bg-sky-50 text-sky-900 border-sky-200/90",
};

const DOT_CLASSES: Record<NonNullable<BadgeProps["variant"]>, string> = {
  green: "bg-emerald-600",
  yellow: "bg-amber-500",
  orange: "bg-orange-600",
  red: "bg-red-600",
  navy: "bg-civic-700",
  slate: "bg-slate-500",
  diamond: "bg-sky-600",
};

export function Badge({
  className,
  variant = "slate",
  dot = false,
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold leading-5 tracking-tight",
        VARIANT_CLASSES[variant],
        className
      )}
      {...props}
    >
      {dot && (
        <span
          className={cn("h-1.5 w-1.5 shrink-0 rounded-full", DOT_CLASSES[variant])}
          aria-hidden="true"
        />
      )}
      {children}
    </span>
  );
}
