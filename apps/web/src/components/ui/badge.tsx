import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * The "Out of stock" badge. The words carry the meaning and the red tint only supports them,
 * so zero stock can be read without color.
 */
export function Badge({
  children = "Out of stock",
  className,
}: {
  children?: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-control bg-danger-tint px-2 py-1 text-caption whitespace-nowrap text-danger",
        className,
      )}
    >
      {children}
    </span>
  );
}
