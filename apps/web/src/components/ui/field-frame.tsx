import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { AlertIcon } from "./icons";

/** The ids a field's helper and error text get, so the input can point at them. */
export function fieldIds(inputId: string) {
  return { hint: `${inputId}-hint`, error: `${inputId}-error` };
}

/**
 * The label, the framed field and the helper/error text shared by the text and quantity inputs.
 * The label is always visible (a placeholder is only an example). An error shows an icon and
 * a message under the field. By default it replaces the hint, and `hintWithError` keeps both.
 */
export function FieldFrame({
  inputId,
  label,
  hint,
  error,
  hintWithError = false,
  disabled = false,
  className,
  children,
}: {
  inputId: string;
  label: string;
  hint?: string;
  error?: string;
  hintWithError?: boolean;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const ids = fieldIds(inputId);
  const showHint = Boolean(hint) && (!error || hintWithError);

  return (
    <div className={cn("flex w-full flex-col gap-2", className)}>
      <label
        htmlFor={inputId}
        className={cn("text-small", disabled ? "text-text-muted" : "text-text")}
      >
        {label}
      </label>
      <div
        className={cn(
          "flex min-h-tap w-full items-center gap-2 overflow-hidden rounded-control border p-3",
          disabled
            ? "border-border bg-surface"
            : cn("bg-bg", error ? "field-ring-error" : "border-border-strong field-ring"),
        )}
      >
        {children}
      </div>
      {error && (
        <p id={ids.error} className="flex items-start gap-1 text-small text-danger">
          <AlertIcon size={20} className="shrink-0" />
          {error}
        </p>
      )}
      {showHint && (
        <p id={ids.hint} className="text-small text-text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}

/** The aria-describedby value for an input: its error and/or its hint, whichever show. */
export function describedBy(
  inputId: string,
  {
    hint,
    error,
    hintWithError = false,
  }: { hint?: string; error?: string; hintWithError?: boolean },
): string | undefined {
  const ids = fieldIds(inputId);
  const parts: string[] = [];
  if (error) parts.push(ids.error);
  if (hint && (!error || hintWithError)) parts.push(ids.hint);
  return parts.length > 0 ? parts.join(" ") : undefined;
}

/** Joins the computed aria-describedby ids with any the caller passed. */
export function mergeIds(...ids: Array<string | undefined>): string | undefined {
  const joined = ids.filter(Boolean).join(" ");
  return joined || undefined;
}
