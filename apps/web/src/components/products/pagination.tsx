import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/ui/icons";

/**
 * Previous and Next with a status line. With `range` the line reads "1–7 of 20" (the table and the
 * history); without it, "Page 1 of 3". It is hidden for a single page unless `alwaysVisible` is
 * set, which keeps a table's footer in place however few rows it has.
 */
export function Pagination({
  page,
  pageCount,
  onPageChange,
  range,
  alwaysVisible = false,
  label = "Pagination",
  className = "pt-4",
}: {
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  range?: { from: number; to: number; total: number };
  alwaysVisible?: boolean;
  label?: string;
  className?: string;
}) {
  if (pageCount <= 1 && !alwaysVisible) return null;

  return (
    <nav aria-label={label} className={cn("flex items-center justify-between gap-2", className)}>
      <Button
        variant="secondary"
        className="px-4"
        leadingIcon={<ChevronLeftIcon />}
        disabled={page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        Previous
      </Button>
      <p aria-live="polite" className="text-small text-text-muted">
        {range ? `${range.from}–${range.to} of ${range.total}` : `Page ${page} of ${pageCount}`}
      </p>
      <Button
        variant="secondary"
        className="px-4"
        trailingIcon={<ChevronRightIcon />}
        disabled={page >= pageCount}
        onClick={() => onPageChange(page + 1)}
      >
        Next
      </Button>
    </nav>
  );
}
