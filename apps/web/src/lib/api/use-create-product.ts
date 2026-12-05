import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createProduct, productKeys } from "./products";

/**
 * Creates a product. On success every cached product list is marked stale and the ones on screen
 * refetch, so the new product shows up with 0 in stock.
 */
export function useCreateProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: Parameters<typeof createProduct>[0]) => createProduct(body),
    // Not returned: the mutation must resolve when the POST does, not when the refetch finishes.
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: productKeys.all });
    },
  });
}
