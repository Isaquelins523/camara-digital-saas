import React from "react";
import { AlertCircle, CheckCircle2, Info, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";

export interface AlertBannerProps {
  variant?: "info" | "success" | "warning" | "danger";
  title: string;
  children?: React.ReactNode;
  className?: string;
}

const STYLES = {
  info: "border-sky-200 border-l-sky-600 bg-sky-50/90 text-sky-950",
  success: "border-emerald-200 border-l-emerald-600 bg-emerald-50/90 text-emerald-950",
  warning: "border-amber-200 border-l-amber-600 bg-amber-50/90 text-amber-950",
  danger: "border-red-200 border-l-red-600 bg-red-50/90 text-red-950",
};

const ICON_WELLS = {
  info: "bg-sky-100 text-sky-700",
  success: "bg-emerald-100 text-emerald-700",
  warning: "bg-amber-100 text-amber-800",
  danger: "bg-red-100 text-red-700",
};

const ICONS = {
  info: Info,
  success: CheckCircle2,
  warning: AlertCircle,
  danger: ShieldAlert,
};

export function AlertBanner({
  variant = "info",
  title,
  children,
  className,
}: AlertBannerProps) {
  const Icon = ICONS[variant];
  return (
    <div
      role={variant === "danger" || variant === "warning" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-3.5 rounded-2xl border border-l-4 p-4 text-sm shadow-card",
        STYLES[variant],
        className
      )}
    >
      <div
        className={cn(
          "flex h-8 w-8 shrink-0 items-center justify-center rounded-xl",
          ICON_WELLS[variant]
        )}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="font-bold tracking-tight">{title}</p>
        {children && <div className="leading-relaxed opacity-95">{children}</div>}
      </div>
    </div>
  );
}
