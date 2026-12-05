import { forwardRef, useId, type InputHTMLAttributes } from "react";
import { describedBy, FieldFrame, mergeIds } from "./field-frame";

export interface QuantityInputProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "className" | "type" | "inputMode" | "max"
> {
  label?: string;
  /** For a write-off: shows the "Max N" helper (N is the current stock). */
  max?: number;
  error?: string;
  className?: string;
}

/**
 * A large numeric field for the warehouse floor (text/qty 26, tabular figures). It is a text
 * input with a numeric keypad, not type="number", so the form can show its own messages for
 * 0, negatives and fractions instead of the browser dropping the characters.
 */
export const QuantityInput = forwardRef<HTMLInputElement, QuantityInputProps>(
  function QuantityInput(
    { label = "Quantity", max, error, id, className, disabled, placeholder = "0", ...rest },
    ref,
  ) {
    const autoId = useId();
    const inputId = id ?? autoId;
    const hint = max === undefined ? undefined : `Max ${max}`;

    return (
      <FieldFrame
        inputId={inputId}
        label={label}
        hint={hint}
        error={error}
        // The "Max N" helper stays visible beside the error, as in the Figma error state.
        hintWithError
        disabled={disabled}
        className={className}
      >
        <input
          {...rest}
          ref={ref}
          id={inputId}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder={placeholder}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={mergeIds(
            describedBy(inputId, { hint, error, hintWithError: true }),
            rest["aria-describedby"],
          )}
          className="min-w-0 flex-1 bg-transparent text-qty text-text tabular-nums outline-none placeholder:text-text-muted disabled:text-text-muted"
        />
      </FieldFrame>
    );
  },
);
