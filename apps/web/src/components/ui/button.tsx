import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { LoaderIcon, MinusIcon, PlusIcon } from "./icons";

export type ButtonVariant = "primary" | "secondary" | "receive" | "writeOff" | "link";

const base =
  "inline-flex h-(--size-tap-min) min-w-tap shrink-0 items-center justify-center gap-2 rounded-control text-button whitespace-nowrap select-none disabled:cursor-not-allowed";

// Pressed is the :active state. Disabled keeps AA text contrast.
const variants: Record<ButtonVariant, string> = {
  primary:
    "px-6 bg-accent text-on-accent hover:bg-accent-hover active:bg-accent-pressed disabled:bg-border disabled:text-text-muted",
  secondary:
    "px-6 border border-border-strong bg-bg text-text active:bg-surface disabled:border-border disabled:text-text-muted",
  receive:
    "px-6 border border-success bg-success-tint text-success active:bg-success active:text-on-accent disabled:border-border disabled:bg-surface disabled:text-text-muted",
  writeOff:
    "px-6 border border-danger bg-danger-tint text-danger active:bg-danger active:text-on-accent disabled:border-border disabled:bg-surface disabled:text-text-muted",
  link: "px-2 text-accent active:bg-accent-tint active:text-accent-pressed disabled:text-text-muted",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  /** Shows a spinner, keeps the label and ignores clicks. The button stays focusable. */
  loading?: boolean;
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
  children: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "primary",
    loading = false,
    leadingIcon,
    trailingIcon,
    className,
    children,
    onClick,
    type = "button",
    ...rest
  },
  ref,
) {
  // Receive and Write off carry a + or - icon, as the Figma component does.
  const typeIcon =
    variant === "receive" ? <PlusIcon /> : variant === "writeOff" ? <MinusIcon /> : null;

  return (
    <button
      ref={ref}
      type={type}
      aria-busy={loading || undefined}
      onClick={(event) => {
        if (loading) {
          // Blocks a repeat tap, and a second form submit when type="submit".
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
      className={cn(base, variants[variant], className)}
      {...rest}
    >
      {loading ? (
        <LoaderIcon className="animate-spin motion-reduce:animate-none" />
      ) : (
        (leadingIcon ?? typeIcon)
      )}
      {children}
      {trailingIcon}
    </button>
  );
});
