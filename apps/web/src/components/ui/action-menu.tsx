"use client";

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { MoreIcon } from "./icons";

export interface ActionMenuItem {
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  onSelect: () => void;
}

/**
 * A three-dots button that opens a menu of actions. Radix handles the keyboard (arrows, Escape,
 * type-ahead) and returns focus to the button when the menu closes. `label` names the button, so
 * it should include the row, because a page has many of them.
 */
export function ActionMenu({ label, items }: { label: string; items: ActionMenuItem[] }) {
  // A pick runs after the menu has closed and focus is back on the button. A dialog opened from
  // the pick then remembers the button as its opener and returns focus to it, instead of to a
  // menu item that no longer exists.
  const picked = useRef<(() => void) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        aria-label={label}
        className="flex size-tap shrink-0 items-center justify-center rounded-control text-text hover:bg-surface data-[state=open]:bg-surface"
      >
        <MoreIcon aria-hidden="true" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          onCloseAutoFocus={() => {
            const run = picked.current;
            picked.current = null;
            if (!run) return;
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(run, 0);
          }}
          className="z-40 min-w-44 rounded-container border border-border bg-bg p-1 shadow-overlay data-[state=open]:animate-fade-in motion-reduce:animate-none"
        >
          {items.map((item) => (
            <DropdownMenu.Item
              key={item.label}
              disabled={item.disabled}
              onSelect={() => {
                picked.current = item.onSelect;
              }}
              className={cn(
                "flex min-h-tap cursor-pointer items-center gap-3 rounded-control px-3 text-button text-text outline-none select-none",
                "data-[highlighted]:bg-surface data-[disabled]:cursor-not-allowed data-[disabled]:text-text-muted",
              )}
            >
              {item.icon}
              {item.label}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
