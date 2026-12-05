import { forwardRef, useId, type InputHTMLAttributes } from "react";
import { describedBy, FieldFrame, mergeIds } from "./field-frame";

export interface TextInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "className"> {
  label: string;
  hint?: string;
  error?: string;
  hintWithError?: boolean;
  className?: string;
}

/** A generic text field. Default, focus, filled, error and disabled follow the Figma states. */
export const TextInput = forwardRef<HTMLInputElement, TextInputProps>(function TextInput(
  { label, hint, error, hintWithError, id, className, disabled, ...rest },
  ref,
) {
  const autoId = useId();
  const inputId = id ?? autoId;

  return (
    <FieldFrame
      inputId={inputId}
      label={label}
      hint={hint}
      error={error}
      hintWithError={hintWithError}
      disabled={disabled}
      className={className}
    >
      <input
        {...rest}
        ref={ref}
        id={inputId}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={mergeIds(
          describedBy(inputId, { hint, error, hintWithError }),
          rest["aria-describedby"],
        )}
        className="min-w-0 flex-1 bg-transparent text-body text-text outline-none placeholder:text-text-muted disabled:text-text-muted"
      />
    </FieldFrame>
  );
});
