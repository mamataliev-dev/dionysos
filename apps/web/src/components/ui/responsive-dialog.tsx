"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useRef, type CSSProperties, type ReactNode, type RefObject } from "react";
import { cn } from "@/lib/cn";
import { CloseIcon } from "./icons";

/**
 * One container for the actions that open over the list. Below the md breakpoint (768 px) it
 * is a bottom sheet with a grabber. From md up it is a centered 480 px dialog. Radix handles
 * the focus trap, Escape and the scrim click. Focus returns to the element that opened it.
 */
export function ResponsiveDialog({
  open,
  onOpenChange,
  title,
  description,
  initialFocusRef,
  actions,
  wide = false,
  fallbackFocusRef,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Optional text the dialog is announced with. */
  description?: string;
  /** The field to focus on open (for example the quantity). Without it, the first control gets it. */
  initialFocusRef?: RefObject<HTMLElement | null>;
  /** Buttons for the footer. Wrap them in <DialogActions>. */
  actions?: ReactNode;
  /** A 960 px dialog from md up, for tables. The phone sheet is the same either way. */
  wide?: boolean;
  /** Where focus goes when the opener is gone or disabled. Without it, focus is not moved. */
  fallbackFocusRef?: RefObject<HTMLElement | null>;
  children?: ReactNode;
}) {
  // Radix only returns focus to its own <Dialog.Trigger>. This dialog is opened from state by
  // any button, so it remembers what had focus when it opened and returns focus there.
  const opener = useRef<HTMLElement | null>(null);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-text/40 data-[state=open]:animate-fade-in motion-reduce:animate-none" />
        <Dialog.Content
          {...(description ? {} : { "aria-describedby": undefined })}
          onOpenAutoFocus={(event) => {
            opener.current =
              document.activeElement instanceof HTMLElement ? document.activeElement : null;
            const target = initialFocusRef?.current;
            if (target) {
              event.preventDefault();
              target.focus();
            }
          }}
          onCloseAutoFocus={(event) => {
            // Skip Radix's own handling, which would focus a trigger that does not exist.
            event.preventDefault();
            const target = opener.current;
            opener.current = null;
            // The opener can be gone, or disabled (Write off is off once the stock is 0), and a
            // disabled button cannot take focus. Then focus goes to the fallback so it is not lost.
            const usable =
              target?.isConnected &&
              !(target as { disabled?: boolean }).disabled &&
              target.getAttribute("aria-disabled") !== "true";
            (usable ? target : fallbackFocusRef?.current)?.focus();
          }}
          style={{ "--dialog-width": wide ? "960px" : "480px" } as CSSProperties}
          className={cn(
            // Phone: a bottom sheet.
            "fixed inset-x-0 bottom-0 z-50 flex max-h-[90dvh] outline-none flex-col gap-4 overflow-y-auto rounded-t-container bg-bg px-4 pt-2 pb-6 shadow-overlay",
            "data-[state=open]:animate-sheet-in motion-reduce:animate-none",
            // Desktop: a centered dialog.
            "md:inset-auto md:top-1/2 md:left-1/2 md:w-(--dialog-width) md:max-w-[calc(100vw-32px)] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-container md:px-6 md:pt-4",
            "md:data-[state=open]:animate-dialog-in",
          )}
        >
          <div aria-hidden="true" className="flex justify-center md:hidden">
            <div className="h-1 w-9 rounded-[2px] bg-border-strong" />
          </div>
          <div className="flex items-center gap-2">
            <Dialog.Title className="min-w-0 flex-1 text-title">{title}</Dialog.Title>
            <Dialog.Close
              aria-label="Close"
              className="flex size-tap shrink-0 items-center justify-center rounded-control text-text hover:bg-surface"
            >
              <CloseIcon />
            </Dialog.Close>
          </div>
          {description && (
            <Dialog.Description className="text-small text-text-muted">
              {description}
            </Dialog.Description>
          )}
          {children}
          {actions}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/**
 * The footer buttons. Put Cancel first and the confirm button second. On a phone they stack
 * full width with the confirm button on top. On desktop they sit in one row, right-aligned,
 * so the keyboard order matches what you see there.
 */
export function DialogActions({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col-reverse gap-2 md:flex-row md:justify-end [&>*]:w-full md:[&>*]:w-auto">
      {children}
    </div>
  );
}
