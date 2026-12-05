import type { Page, Product, StockOperation } from "@dionysos/shared";
import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { changeStock, productKeys, type StockAction } from "./products";

export interface StockChange {
  sku: string;
  action: StockAction;
  body: StockOperation;
}

/** How much the balance moves: up for a receive, down for a write-off. */
export const stockDelta = ({ action, body }: Pick<StockChange, "action" | "body">) =>
  action === "receive" ? body.qty : -body.qty;

/** Sets the balance of one product in every cached list, whichever page or search it is in. */
function updateBalance(client: QueryClient, sku: string, next: (qty: number) => number) {
  client.setQueriesData<Page<Product>>({ queryKey: productKeys.lists }, (page) =>
    page
      ? {
          ...page,
          items: page.items.map((item) =>
            item.sku === sku ? { ...item, qty: next(item.qty) } : item,
          ),
        }
      : page,
  );
}

/**
 * Receives or writes off stock.
 *
 * The balance changes in every cached list as soon as the request is sent. If the server refuses
 * (409, 404, 503, no network), that same change is taken back, so any other change made to the
 * balance in the meantime is kept. On success the server's balance replaces the guess. Either way
 * the lists are refetched, so the screen ends up with what the server has. The mutation resolves
 * when the POST does, not when the refetch finishes.
 */
export function useStockMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ sku, action, body }: StockChange) => changeStock(sku, action, body),
    onMutate: async (change) => {
      // A list fetched before this change would put the old balance back over the guess.
      await queryClient.cancelQueries({ queryKey: productKeys.lists });
      // A stale list may hold less than the write-off. Showing a negative balance is worse than
      // waiting for the server, so the guess is skipped (and so is its rollback).
      const delta = stockDelta(change);
      const cached = queryClient.getQueriesData<Page<Product>>({ queryKey: productKeys.lists });
      const applied = !cached.some(([, page]) =>
        page?.items.some((item) => item.sku === change.sku && item.qty + delta < 0),
      );
      if (applied) updateBalance(queryClient, change.sku, (qty) => qty + delta);
      return { applied };
    },
    onError: (_error, change, context) => {
      if (context?.applied) {
        updateBalance(queryClient, change.sku, (qty) => qty - stockDelta(change));
      }
    },
    onSuccess: (product) => {
      updateBalance(queryClient, product.sku, () => product.qty);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: productKeys.all });
    },
  });
}
