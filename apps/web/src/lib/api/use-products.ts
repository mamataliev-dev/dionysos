import { keepPreviousData, skipToken, useQuery } from "@tanstack/react-query";
import type { ProductSortField, SortDirection } from "@dionysos/shared";
import { listProducts, productKeys } from "./products";

/**
 * One page of products, optionally filtered by `search`. `pageSize` is null until the viewport is
 * known, and the query is skipped until then. While another page or search loads, the previous
 * result stays on screen (`isPlaceholderData`).
 */
export function useProducts(
  page: number,
  pageSize: number | null,
  search = "",
  sort?: ProductSortField,
  dir?: SortDirection,
) {
  return useQuery({
    queryKey: productKeys.list(page, pageSize ?? 0, search, sort, dir),
    queryFn:
      pageSize === null
        ? skipToken
        : ({ signal }) => listProducts({ page, pageSize, search, sort, dir, signal }),
    placeholderData: keepPreviousData,
  });
}
