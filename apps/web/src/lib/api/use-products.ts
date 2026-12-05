import { keepPreviousData, skipToken, useQuery } from "@tanstack/react-query";
import { listProducts, productKeys } from "./products";

/**
 * One page of products. `pageSize` is null until the viewport is known, and the query waits
 * for it, so the first load makes a single request with the right size. The previous page
 * stays on screen while the next one loads.
 */
export function useProducts(page: number, pageSize: number | null) {
  return useQuery({
    queryKey: productKeys.list(page, pageSize ?? 0),
    queryFn:
      pageSize === null ? skipToken : ({ signal }) => listProducts({ page, pageSize, signal }),
    placeholderData: keepPreviousData,
  });
}
