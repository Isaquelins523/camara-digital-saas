import React from "react";
import { cn } from "@/lib/utils";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: "green" | "yellow" | "orange" | "red" | "navy" | "slate" | "diamond";
}

const VARIANT_CLASSES: Record<NonNullable<BadgeProps["variant"]>, string> = {
  green: "bg-emerald-100 text-emerald-900 border-emerald-300",
  yellow: "bg-amber-100 text-amber-950 border-amber-300",
  orange: "bg-orange-100 text-orange-950 border-orange-300",
  red: "bg-red-100 text-red-900 border-red-300",
  navy: "bg-civic-100 text-civic-950 border-civic-200",
  slate: "bg-slate-100 text-slate-800 border-slate-300",
  diamond: "bg-sky-100 text-sky-950 border-sky-300",
};

export function Badge({ className, variant = "slate", ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold leading-5",
        VARIANT_CLASSES[variant],
        className
      )}
      {...props}
    />
  );
}
