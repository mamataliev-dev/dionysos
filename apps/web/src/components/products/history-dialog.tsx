"use client";

import type { Movement } from "@dionysos/shared";
import { Banner } from "@/components/ui/banner";
import { MinusIcon, PlusIcon } from "@/components/ui/icons";
import { Pagination } from "./pagination";
import { ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { errorMessage, isServerDown, SERVER_DOWN_MESSAGE } from "@/lib/api/errors";
import { HISTORY_PAGE_SIZE, useMovements } from "@/lib/api/use-movements";
import { useIsDesktop } from "@/lib/use-page-size";
import { useState, type RefObject } from "react";

export interface HistoryTarget {
  sku: string;
  name: string;
}

const TYPE_LABEL = { RECEIVE: "Received", SHIP: "Written off" } as const;
const SKELETON_ROWS = 5;

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function formatMovementDate(iso: string): string {
  return dateFormat.format(new Date(iso)).replace(/\//g, ".");
}

const signedQty = (movement: Movement) =>
  movement.type === "RECEIVE" ? `+${movement.qty}` : `−${movement.qty}`;
const qtyColor = (movement: Movement) =>
  movement.type === "RECEIVE" ? "text-success" : "text-danger";

function Cards({ items }: { items: Movement[] }) {
  return (
    <ul>
      {items.map((movement) => {
        const receive = movement.type === "RECEIVE";
        const Icon = receive ? PlusIcon : MinusIcon;
        return (
          <li key={movement.id} className="flex h-28 gap-3 border-b border-border py-3">
            <span
              aria-hidden="true"
              className={cn(
                "flex size-10 shrink-0 items-center justify-center rounded-full",
                receive ? "bg-success-tint text-success" : "bg-danger-tint text-danger",
              )}
            >
              <Icon />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-3">
                <p className="text-body text-text">{TYPE_LABEL[movement.type]}</p>
                <p className={cn("text-body font-semibold", qtyColor(movement))}>
                  {signedQty(movement)}
                </p>
              </div>
              <p className="text-small text-text-muted">Balance after: {movement.balanceAfter}</p>
              {movement.reason && (
                <p
                  title={movement.reason}
                  className="mt-1 line-clamp-2 text-small break-words text-text"
                >
                  {movement.reason}
                </p>
              )}
              <p className="text-caption text-text-muted">
                {formatMovementDate(movement.createdAt)}
              </p>
            </div>
          </li>
        );
      })}
      {/* Fills a short page up to a full one, so the sheet keeps the same height. */}
      {Array.from({ length: Math.max(0, HISTORY_PAGE_SIZE - items.length) }, (_, index) => (
        <li key={`spacer-${index}`} aria-hidden="true" className="h-28" />
      ))}
    </ul>
  );
}

function Table({ items }: { items: Movement[] }) {
  return (
    <table aria-label="Movements" className="w-full table-fixed border-collapse">
      <thead>
        <tr className="bg-surface text-left text-caption text-text-muted">
          <th scope="col" className="w-[190px] px-4 py-2 font-normal">
            Date
          </th>
          <th scope="col" className="w-[150px] px-4 py-2 font-normal">
            Type
          </th>
          <th scope="col" className="w-[80px] px-4 py-2 text-right font-normal">
            Qty
          </th>
          <th scope="col" className="w-[140px] px-4 py-2 text-right font-normal">
            Balance after
          </th>
          <th scope="col" className="px-4 py-2 font-normal">
            Reason
          </th>
        </tr>
      </thead>
      <tbody>
        {items.map((movement) => (
          <tr key={movement.id} className="border-b border-border text-small text-text">
            <td className="px-4 py-3">{formatMovementDate(movement.createdAt)}</td>
            <td className="px-4 py-3">{TYPE_LABEL[movement.type]}</td>
            <td className={cn("px-4 py-3 text-right", qtyColor(movement))}>
              {signedQty(movement)}
            </td>
            <td className="px-4 py-3 text-right">{movement.balanceAfter}</td>
            <td className="px-4 py-3 break-words">{movement.reason ?? "—"}</td>
          </tr>
        ))}
        {/* Fills a short page up to a full one, so the dialog keeps the same height. */}
        {Array.from({ length: Math.max(0, HISTORY_PAGE_SIZE - items.length) }, (_, index) => (
          <tr key={`spacer-${index}`} aria-hidden="true" className="text-small">
            <td colSpan={5} className="px-4 py-3">
              &nbsp;
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function RowsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading history" className="flex flex-col gap-4">
      {Array.from({ length: SKELETON_ROWS }, (_, index) => (
        <div key={index} className="flex flex-col gap-2">
          <Skeleton type="body" stretch />
          <Skeleton type="short" />
        </div>
      ))}
    </div>
  );
}

/**
 * The movement history of one product: a bottom sheet on a phone, a wide dialog on desktop.
 * Mount it when History is picked and unmount it on `onClose`. `stock` is the balance the list
 * shows now. The dialog is modal, so no stock change can be made while it is open.
 */
export function HistoryDialog({
  target,
  stock,
  onClose,
  fallbackFocusRef,
}: {
  target: HistoryTarget;
  stock?: number;
  onClose: () => void;
  /** Where focus goes if the button that opened the dialog is gone or disabled. */
  fallbackFocusRef?: RefObject<HTMLElement | null>;
}) {
  const desktop = useIsDesktop();
  const [page, setPage] = useState(1);
  const query = useMovements(target.sku, page);
  const { data, error, isError, isFetching, refetch } = query;
  const stale = query.isPlaceholderData;

  const pageCount = data ? Math.ceil(data.total / HISTORY_PAGE_SIZE) : 0;
  if (data && !stale && data.items.length === 0 && data.total > 0 && page > 1) {
    setPage(Math.max(1, pageCount));
  }
  const from = data && data.items.length > 0 ? (page - 1) * HISTORY_PAGE_SIZE + 1 : 0;
  const to = from === 0 ? 0 : from + (data?.items.length ?? 0) - 1;

  let body;
  if (!data && isError) {
    body = (
      <Banner
        message={isServerDown(error) ? SERVER_DOWN_MESSAGE : errorMessage(error)}
        onRetry={() => void refetch()}
        retrying={isFetching}
      />
    );
  } else if (!data) {
    body = <RowsSkeleton />;
  } else if (data.total === 0) {
    body = <p className="py-8 text-center text-body text-text-muted">No movements yet</p>;
  } else {
    body = (
      <>
        {isError && (
          <Banner
            message={isServerDown(error) ? SERVER_DOWN_MESSAGE : errorMessage(error)}
            onRetry={() => void refetch()}
            retrying={isFetching}
          />
        )}
        <div aria-busy={stale}>
          {desktop ? <Table items={data.items} /> : <Cards items={data.items} />}
        </div>
        <Pagination
          label="History pages"
          className=""
          alwaysVisible
          page={page}
          pageCount={pageCount}
          onPageChange={setPage}
          range={{ from, to, total: data.total }}
        />
      </>
    );
  }

  return (
    <ResponsiveDialog
      open
      wide
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="History"
      fallbackFocusRef={fallbackFocusRef}
    >
      <div>
        <p className="text-body font-semibold break-words text-text">{target.name}</p>
        <p className="text-small text-text-muted">
          <span className="font-mono text-sku">{target.sku}</span>
          {stock !== undefined && <span className="ml-3">In stock: {stock}</span>}
        </p>
      </div>
      {body}
    </ResponsiveDialog>
  );
}
