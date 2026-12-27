import React from "react";
import { cn } from "@/lib/utils";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ id, label, error, hint, className, ...props }, ref) => {
    const generatedId = React.useId();
    const inputId = id || generatedId;
    const errorId = `${inputId}-error`;
    const hintId = `${inputId}-hint`;

    return (
      <div className="space-y-1.5">
        {label && (
          <label htmlFor={inputId} className="block text-sm font-semibold text-ink">
            {label}
          </label>
        )}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : hint ? hintId : undefined}
          className={cn(
            "block min-h-[44px] w-full rounded-xl border border-line bg-surface-elevated px-3.5 py-2.5 text-sm text-ink shadow-sm transition-all placeholder:text-slate-400 focus:border-civic-600 focus:ring-4 focus:ring-civic-600/15",
            error && "border-red-600 focus:border-red-600 focus:ring-red-600/15",
            className
          )}
          {...props}
        />
        {hint && !error && (
          <p id={hintId} className="text-xs leading-relaxed text-ink-muted">
            {hint}
          </p>
        )}
        {error && (
          <p id={errorId} role="alert" className="text-xs font-medium text-red-700">
            {error}
          </p>
        )}
      </div>
    );
  }
);

Input.displayName = "Input";
