import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { listMovements, productKeys } from "./products";

export const HISTORY_PAGE_SIZE = 10;

/**
 * One page of a product's movements. While another page loads, the previous one stays on screen
 * (`isPlaceholderData`). It has its own key root, apart from the product lists.
 */
export function useMovements(sku: string, page: number, pageSize = HISTORY_PAGE_SIZE) {
  return useQuery({
    queryKey: productKeys.history(sku, page, pageSize),
    queryFn: ({ signal }) => listMovements(sku, { page, pageSize, signal }),
    placeholderData: keepPreviousData,
  });
}
