import type { Product, ProductSortField } from "@dionysos/shared";
import { useEffect, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { ActionMenu } from "@/components/ui/action-menu";
import {
  AlertIcon,
  HistoryIcon,
  MinusIcon,
  PlusIcon,
  SortAscIcon,
  SortDescIcon,
  SortNoneIcon,
} from "@/components/ui/icons";
import { PAGE_SIZE } from "@/lib/use-page-size";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format-date";
import { SORT_LABELS, type ProductSort } from "./product-sort";
import type { StockKind } from "./stock-form-schema";

export type ListLayout = "table" | "cards";

/** Called when Receive or Write off is picked for a product. Without it the list has no actions. */
export type StockActionHandler = (product: Product, kind: StockKind) => void;

/** Called when History is picked for a product. */
export type HistoryHandler = (product: Product) => void;

const HIGHLIGHT_MS = 1500;

/** True for a moment after the balance changes, so the change is easy to see. */
function useChangeHighlight(qty: number): boolean {
  const [previous, setPrevious] = useState(qty);
  const [highlighted, setHighlighted] = useState(false);
  if (previous !== qty) {
    setPrevious(qty);
    setHighlighted(true);
  }
  useEffect(() => {
    if (!highlighted) return;
    const timer = setTimeout(() => setHighlighted(false), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [highlighted, qty]);
  return highlighted;
}

function Balance({
  qty,
  plain = false,
  large = false,
}: {
  qty: number;
  plain?: boolean;
  /** A bigger number, for the phone card. The icon keeps its size. */
  large?: boolean;
}) {
  const out = qty === 0;
  const highlighted = useChangeHighlight(qty);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-control px-2",
        highlighted && "bg-accent-tint",
      )}
    >
      {out && (
        <AlertIcon size={plain ? 20 : undefined} className="text-danger" aria-hidden="true" />
      )}
      <span
        data-testid="balance"
        className={cn(
          plain ? (large ? "text-title" : "text-body") : "text-qty",
          out ? "text-danger" : "text-text",
          // The table shows the icon and "Out of stock" instead of a 0; screen readers still get it.
          plain && out && "sr-only",
        )}
      >
        {qty}
      </span>
    </span>
  );
}

/**
 * The three-dots menu of one product: Receive, Write off and History. Its name includes the
 * product, because a page has many of them. A write-off is off when there is nothing to write off.
 */
function RowActions({
  product,
  onAction,
  onHistory,
}: {
  product: Product;
  onAction: StockActionHandler;
  onHistory?: HistoryHandler;
}) {
  return (
    <ActionMenu
      label={`Actions for ${product.name}`}
      items={[
        { label: "Receive", icon: <PlusIcon />, onSelect: () => onAction(product, "receive") },
        {
          label: "Write off",
          icon: <MinusIcon />,
          disabled: product.qty === 0,
          onSelect: () => onAction(product, "ship"),
        },
        ...(onHistory
          ? [{ label: "History", icon: <HistoryIcon />, onSelect: () => onHistory(product) }]
          : []),
      ]}
    />
  );
}

// The date columns need room, so they show from lg (1024 px) up.
const dateHead = "hidden w-[130px] px-4 font-normal lg:table-cell";
const dateCell = "hidden px-4 py-3 align-middle text-body text-text lg:table-cell";

/**
 * A column title. With `onSort` it is a button with an arrow: both arrows when the column is not
 * the sorted one, one arrow for the direction when it is. `aria-sort` tells screen readers which
 * column is sorted.
 */
function SortHeader({
  field,
  sort,
  onSort,
  className,
  alignEnd = false,
}: {
  field: ProductSortField;
  sort?: ProductSort;
  onSort?: (field: ProductSortField) => void;
  className: string;
  alignEnd?: boolean;
}) {
  const label = SORT_LABELS[field];
  const dir = sort?.sort === field ? sort.dir : null;
  const active = dir !== null;
  const Icon = dir === null ? SortNoneIcon : dir === "asc" ? SortAscIcon : SortDescIcon;
  return (
    <th
      scope="col"
      className={cn(className, onSort ? "py-0" : "py-3")}
      aria-sort={
        !onSort ? undefined : dir === null ? "none" : dir === "asc" ? "ascending" : "descending"
      }
    >
      {onSort ? (
        <button
          type="button"
          onClick={() => onSort(field)}
          className={cn(
            "inline-flex min-h-tap items-center gap-1 rounded-control hover:text-text",
            alignEnd && "flex-row-reverse",
            active && "text-text",
          )}
        >
          {label}
          <Icon size={16} aria-hidden="true" className={cn(!active && "opacity-60")} />
        </button>
      ) : (
        label
      )}
    </th>
  );
}

function Table({
  items,
  empty,
  sort,
  onSort,
  onAction,
  onHistory,
}: {
  items: Product[];
  empty?: ReactNode;
  sort?: ProductSort;
  onSort?: (field: ProductSortField) => void;
  onAction?: StockActionHandler;
  onHistory?: HistoryHandler;
}) {
  // Counts the two date columns, which are hidden below lg. A span larger than the visible
  // column count is clamped by the browser, so one number works at every width.
  const columns = (onAction ? 4 : 3) + 2;
  return (
    <div className="overflow-hidden rounded-container border border-border bg-bg">
      <table aria-label="Products" className="w-full table-fixed border-collapse">
        <thead>
          <tr className="border-b border-border bg-surface text-left text-small text-text-muted">
            <SortHeader
              field="sku"
              sort={sort}
              onSort={onSort}
              className="w-[200px] px-4 font-normal"
            />
            <SortHeader field="name" sort={sort} onSort={onSort} className="px-4 font-normal" />
            <SortHeader field="createdAt" sort={sort} onSort={onSort} className={dateHead} />
            <SortHeader field="updatedAt" sort={sort} onSort={onSort} className={dateHead} />
            <SortHeader
              field="qty"
              sort={sort}
              onSort={onSort}
              alignEnd
              className={cn("px-4 text-right font-normal", onAction ? "w-[160px]" : "w-[240px]")}
            />
            {onAction && (
              <th scope="col" className="w-24 px-4 py-3 text-right font-normal">
                <span className="sr-only">Actions</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {items.length === 0 && (
            <tr>
              <td colSpan={columns} className="h-(--size-empty-min) p-0 align-middle">
                {empty}
              </td>
            </tr>
          )}
          {items.map((product) => {
            const out = product.qty === 0;
            return (
              <tr
                key={product.sku}
                className={cn(
                  "h-18 border-b border-border",
                  out ? "bg-danger-tint" : "hover:bg-surface",
                )}
              >
                {/* py-3, so two lines of the SKU or the name still fit the row height. The column
                    holds any 20-character SKU in two lines. */}
                <td className="px-4 py-3 align-middle text-body text-text">
                  <p className="line-clamp-2 break-words">{product.sku}</p>
                </td>
                <td className="px-4 py-3 align-middle text-body text-text">
                  <p className="line-clamp-2 break-words">{product.name}</p>
                </td>
                <td className={dateCell}>{formatDate(product.createdAt)}</td>
                <td className={dateCell}>{formatDate(product.updatedAt)}</td>
                <td className="px-4 py-2 align-middle">
                  <div className="flex justify-end">
                    <div className="flex flex-col items-center">
                      <Balance qty={product.qty} plain />
                      {out && <Badge className="py-0">Out of stock</Badge>}
                    </div>
                  </div>
                </td>
                {onAction && (
                  <td className="px-4 py-3 align-middle">
                    <div className="flex items-center justify-end">
                      <RowActions product={product} onAction={onAction} onHistory={onHistory} />
                    </div>
                  </td>
                )}
              </tr>
            );
          })}
          {/* Fills a short page up to a full one, so the table keeps the same height. One cell
              without a colSpan: spanning the hidden date columns would reserve room for them. */}
          {items.length > 0 &&
            Array.from({ length: Math.max(0, PAGE_SIZE.desktop - items.length) }, (_, index) => (
              <tr key={`spacer-${index}`} aria-hidden="true" className="h-18">
                <td className="p-0" />
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}

function Cards({
  items,
  onAction,
  onHistory,
}: {
  items: Product[];
  onAction?: StockActionHandler;
  onHistory?: HistoryHandler;
}) {
  return (
    <ul aria-label="Products" className="flex flex-col gap-3">
      {items.map((product) => {
        const out = product.qty === 0;
        return (
          // A fixed height, so every page of cards is as tall as a full one.
          <li
            key={product.sku}
            className={cn(
              "flex h-36 items-center gap-3 rounded-container border p-4",
              out ? "border-danger-tint bg-danger-tint" : "border-border bg-bg",
            )}
          >
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 text-body break-words text-text">{product.name}</p>
              <p className="truncate font-mono text-sku text-text-muted">{product.sku}</p>
              <p className="truncate text-small text-text-muted">
                Created {formatDate(product.createdAt)}
              </p>
              <p className="truncate text-small text-text-muted">
                Updated {formatDate(product.updatedAt)}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-center">
              <Balance qty={product.qty} plain large />
              {out ? (
                <Badge className="py-0">Out of stock</Badge>
              ) : (
                <span className="text-caption text-text-muted">in stock</span>
              )}
            </div>
            {onAction && <RowActions product={product} onAction={onAction} onHistory={onHistory} />}
          </li>
        );
      })}
      {/* Fills a short page up to a full one, so the list keeps the same height. */}
      {items.length > 0 &&
        Array.from({ length: Math.max(0, PAGE_SIZE.phone - items.length) }, (_, index) => (
          <li key={`spacer-${index}`} aria-hidden="true" className="h-36" />
        ))}
    </ul>
  );
}

export function ProductList({
  items,
  layout,
  empty,
  sort,
  onSort,
  onAction,
  onHistory,
}: {
  items: Product[];
  layout: ListLayout;
  empty?: ReactNode;
  /** The sorted column, and what a click on a column title does. Without `onSort` titles are plain text. The cards have no titles; the page sorts them with `SortControl`. */
  sort?: ProductSort;
  onSort?: (field: ProductSortField) => void;
  onAction?: StockActionHandler;
  onHistory?: HistoryHandler;
}) {
  return layout === "table" ? (
    <Table
      items={items}
      empty={empty}
      sort={sort}
      onSort={onSort}
      onAction={onAction}
      onHistory={onHistory}
    />
  ) : (
    <Cards items={items} onAction={onAction} onHistory={onHistory} />
  );
}
