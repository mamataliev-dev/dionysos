import type { Product } from "@dionysos/shared";
import { useEffect, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AlertIcon, HistoryIcon, MinusIcon, PlusIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";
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

function Balance({ qty }: { qty: number }) {
  const out = qty === 0;
  const highlighted = useChangeHighlight(qty);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-control px-2",
        highlighted && "bg-accent-tint",
      )}
    >
      {out && <AlertIcon className="text-danger" aria-hidden="true" />}
      <span data-testid="balance" className={cn("text-qty", out ? "text-danger" : "text-text")}>
        {qty}
      </span>
    </span>
  );
}

// From md to lg the table has little room, so its action buttons show only their icon. The
// accessible name is the aria-label, so nothing changes for assistive tech.
const tableAction = "px-4 max-lg:px-0";

function Label({ table, children }: { table: boolean; children: ReactNode }) {
  return table ? <span className="max-lg:sr-only">{children}</span> : <>{children}</>;
}

/**
 * Receive and Write off for one product. The names include the product, because a page has many
 * of them. A write-off is off when there is nothing to write off.
 */
function StockActions({
  product,
  onAction,
  onHistory,
  layout,
}: {
  product: Product;
  onAction: StockActionHandler;
  onHistory?: HistoryHandler;
  layout: ListLayout;
}) {
  const table = layout === "table";
  const variant = (kind: StockKind) =>
    table ? "secondary" : kind === "receive" ? "receive" : "writeOff";
  return (
    <>
      <Button
        variant={variant("receive")}
        leadingIcon={table ? <PlusIcon /> : undefined}
        aria-label={`Receive ${product.name}`}
        className={table ? tableAction : "flex-auto px-4"}
        onClick={() => onAction(product, "receive")}
      >
        <Label table={table}>Receive</Label>
      </Button>
      <Button
        variant={variant("ship")}
        leadingIcon={table ? <MinusIcon /> : undefined}
        aria-label={`Write off ${product.name}`}
        className={table ? tableAction : "flex-auto px-4"}
        disabled={product.qty === 0}
        onClick={() => onAction(product, "ship")}
      >
        <Label table={table}>Write off</Label>
      </Button>
      {onHistory && (
        <Button
          variant="link"
          leadingIcon={<HistoryIcon />}
          aria-label={`History of ${product.name}`}
          className={table ? "max-lg:px-0" : "px-3"}
          onClick={() => onHistory(product)}
        >
          <Label table={table}>History</Label>
        </Button>
      )}
    </>
  );
}

function Table({
  items,
  empty,
  onAction,
  onHistory,
}: {
  items: Product[];
  empty?: ReactNode;
  onAction?: StockActionHandler;
  onHistory?: HistoryHandler;
}) {
  const columns = onAction ? 4 : 3;
  return (
    <div className="overflow-hidden rounded-container border border-border bg-bg">
      <table aria-label="Products" className="w-full table-fixed border-collapse">
        <thead>
          <tr className="border-b border-border bg-surface text-left text-small text-text-muted">
            <th scope="col" className="w-[140px] px-4 py-3 font-normal">
              SKU
            </th>
            <th scope="col" className="px-4 py-3 font-normal">
              Name
            </th>
            <th
              scope="col"
              className={cn(
                "px-4 py-3 text-right font-normal",
                onAction ? "w-[160px]" : "w-[240px]",
              )}
            >
              In stock
            </th>
            {onAction && (
              <th
                scope="col"
                className="w-(--size-actions-icons) px-4 py-3 text-right font-normal lg:w-[420px]"
              >
                Actions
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
                  "h-16 border-b border-border last:border-b-0",
                  out ? "bg-danger-tint" : "hover:bg-surface",
                )}
              >
                <td className="px-4 py-4 align-middle font-mono text-sku break-words text-text-muted">
                  {product.sku}
                </td>
                <td className="px-4 py-4 align-middle text-body break-words text-text">
                  {product.name}
                </td>
                <td className="px-4 py-3 align-middle">
                  <div className="flex items-center justify-end gap-3">
                    {out && <Badge>Out of stock</Badge>}
                    <Balance qty={product.qty} />
                  </div>
                </td>
                {onAction && (
                  <td className="px-4 py-3 align-middle">
                    <div className="flex items-center justify-end gap-2">
                      <StockActions
                        product={product}
                        onAction={onAction}
                        onHistory={onHistory}
                        layout="table"
                      />
                    </div>
                  </td>
                )}
              </tr>
            );
          })}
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
          <li
            key={product.sku}
            className={cn(
              "flex flex-col gap-3 rounded-container border p-4",
              out ? "border-danger-tint bg-danger-tint" : "border-border bg-bg",
            )}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-body break-words text-text">{product.name}</p>
                <p className="font-mono text-sku break-words text-text-muted">{product.sku}</p>
              </div>
              <div className="flex shrink-0 flex-col items-end">
                <Balance qty={product.qty} />
                {out ? (
                  <span className="text-caption text-danger">Out of stock</span>
                ) : (
                  <span className="text-caption text-text-muted">in stock</span>
                )}
              </div>
            </div>
            {onAction && (
              <div className="flex flex-wrap gap-3">
                <StockActions
                  product={product}
                  onAction={onAction}
                  onHistory={onHistory}
                  layout="cards"
                />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function ProductList({
  items,
  layout,
  empty,
  onAction,
  onHistory,
}: {
  items: Product[];
  layout: ListLayout;
  empty?: ReactNode;
  onAction?: StockActionHandler;
  onHistory?: HistoryHandler;
}) {
  return layout === "table" ? (
    <Table items={items} empty={empty} onAction={onAction} onHistory={onHistory} />
  ) : (
    <Cards items={items} onAction={onAction} onHistory={onHistory} />
  );
}
