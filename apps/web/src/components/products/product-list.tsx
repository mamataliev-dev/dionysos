import type { Product } from "@dionysos/shared";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { AlertIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";

export type ListLayout = "table" | "cards";

function Balance({ qty }: { qty: number }) {
  const out = qty === 0;
  return (
    <span className="inline-flex items-center gap-2">
      {out && <AlertIcon className="text-danger" aria-hidden="true" />}
      <span className={cn("text-qty", out ? "text-danger" : "text-text")}>{qty}</span>
    </span>
  );
}

function Table({ items, empty }: { items: Product[]; empty?: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-container border border-border bg-bg">
      <table className="w-full table-fixed border-collapse">
        <thead>
          <tr className="border-b border-border bg-surface text-left text-small text-text-muted">
            <th scope="col" className="w-[140px] px-4 py-3 font-normal">
              SKU
            </th>
            <th scope="col" className="px-4 py-3 font-normal">
              Name
            </th>
            <th scope="col" className="w-[240px] px-4 py-3 text-right font-normal">
              In stock
            </th>
          </tr>
        </thead>
        <tbody>
          {items.length === 0 && (
            <tr>
              <td colSpan={3} className="h-(--size-empty-min) p-0 align-middle">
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
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Cards({ items }: { items: Product[] }) {
  return (
    <ul className="flex flex-col gap-3">
      {items.map((product) => {
        const out = product.qty === 0;
        return (
          <li
            key={product.sku}
            className={cn(
              "flex items-start justify-between gap-3 rounded-container border p-4",
              out ? "border-danger-tint bg-danger-tint" : "border-border bg-bg",
            )}
          >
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
}: {
  items: Product[];
  layout: ListLayout;
  empty?: ReactNode;
}) {
  return layout === "table" ? <Table items={items} empty={empty} /> : <Cards items={items} />;
}
