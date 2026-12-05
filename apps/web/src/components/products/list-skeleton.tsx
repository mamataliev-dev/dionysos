import { Skeleton } from "@/components/ui/skeleton";
import type { ListLayout } from "./product-list";

export function ListSkeleton({ layout, count }: { layout: ListLayout; count: number }) {
  const rows = Array.from({ length: count }, (_, index) => index);

  if (layout === "table") {
    return (
      <div
        role="status"
        aria-label="Loading products"
        className="overflow-hidden rounded-container border border-border bg-bg"
      >
        <div className="h-11 border-b border-border bg-surface" />
        {rows.map((row) => (
          <div
            key={row}
            className="flex h-16 items-center gap-6 border-b border-border px-4 last:border-b-0"
          >
            <Skeleton type="short" className="w-[108px]" />
            <Skeleton type="body" className="flex-1" />
            <Skeleton type="qty" className="ml-auto" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <ul role="status" aria-label="Loading products" className="flex flex-col gap-3">
      {rows.map((row) => (
        <li
          key={row}
          className="flex items-start justify-between gap-3 rounded-container border border-border bg-bg p-4"
        >
          <div className="flex flex-col gap-2">
            <Skeleton type="body" />
            <Skeleton type="short" />
          </div>
          <Skeleton type="qty" />
        </li>
      ))}
    </ul>
  );
}
