import { PRODUCT_SORT_FIELDS, type ProductSortField } from "@dionysos/shared";
import { SortAscIcon, SortDescIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
import { SORT_LABELS, type ProductSort } from "./product-sort";

/** Sorting for the phone cards, which have no column titles to click. */
export function SortControl({
  value,
  onChange,
  className,
}: {
  value: ProductSort;
  onChange: (value: ProductSort) => void;
  className?: string;
}) {
  const ascending = value.dir === "asc";
  const Icon = ascending ? SortAscIcon : SortDescIcon;
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <label className="flex min-w-0 flex-1 items-center gap-2 text-small text-text-muted">
        <span className="shrink-0">Sort by</span>
        <select
          value={value.sort}
          onChange={(event) =>
            onChange({ sort: event.target.value as ProductSortField, dir: value.dir })
          }
          className="min-h-tap min-w-0 flex-1 rounded-control border border-border-strong bg-bg px-3 text-body text-text"
        >
          {PRODUCT_SORT_FIELDS.map((field) => (
            <option key={field} value={field}>
              {SORT_LABELS[field]}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        aria-label={
          ascending ? "Ascending, switch to descending" : "Descending, switch to ascending"
        }
        onClick={() => onChange({ sort: value.sort, dir: ascending ? "desc" : "asc" })}
        className="flex size-tap shrink-0 items-center justify-center rounded-control border border-border-strong bg-bg text-text"
      >
        <Icon size={20} aria-hidden="true" />
      </button>
    </div>
  );
}
