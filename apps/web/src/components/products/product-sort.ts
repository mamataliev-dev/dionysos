import { DEFAULT_PRODUCT_SORT, type ProductSortField, type SortDirection } from "@dionysos/shared";

export interface ProductSort {
  sort: ProductSortField;
  dir: SortDirection;
}

export const DEFAULT_SORT: ProductSort = DEFAULT_PRODUCT_SORT;

/** The column titles, in table order. The phone control uses the same names. */
export const SORT_LABELS: Record<ProductSortField, string> = {
  sku: "SKU",
  name: "Name",
  createdAt: "Created at",
  updatedAt: "Updated at",
  qty: "In stock",
};

/** A click on the active column flips it. A click on another column starts it ascending. */
export function nextSort(current: ProductSort, field: ProductSortField): ProductSort {
  if (current.sort === field) return { sort: field, dir: current.dir === "asc" ? "desc" : "asc" };
  return { sort: field, dir: "asc" };
}
