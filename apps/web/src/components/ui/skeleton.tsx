import { cn } from "@/lib/cn";

export type SkeletonType = "title" | "body" | "short" | "qty" | "button";

// Heights match the real content (title 24, body 16, short 16, qty number 32, button 48).
const height: Record<SkeletonType, string> = {
  title: "h-6",
  body: "h-4",
  short: "h-4",
  qty: "h-8",
  button: "h-12",
};

const width: Record<SkeletonType, string> = {
  title: "w-[180px]",
  body: "w-[240px]",
  short: "w-[120px]",
  qty: "w-12",
  button: "w-[160px]",
};

/**
 * A loading placeholder in color/border. Use it in place of cards and rows, never a spinner
 * on a blank page. Pass `stretch` to fill the container instead of the default width.
 */
export function Skeleton({
  type = "title",
  stretch = false,
  className,
}: {
  type?: SkeletonType;
  stretch?: boolean;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "rounded-control bg-border",
        height[type],
        stretch ? "w-full" : width[type],
        className,
      )}
    />
  );
}
