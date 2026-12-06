import { z } from "zod";
import { initialQtySchema } from "./qty";
import { skuSchema } from "./sku";
import { hasNoNul } from "./text";

export const NAME_MAX_LENGTH = 200;

export const createProductSchema = z.object({
  sku: skuSchema,
  name: z
    .string()
    .trim()
    .min(1, "Name is required")
    .max(NAME_MAX_LENGTH, `Name must be at most ${NAME_MAX_LENGTH} characters`)
    .refine(hasNoNul, "Name must not contain a NUL character"),
  /** Opening stock. Left out or 0 means no stock and no movement. */
  qty: initialQtySchema.optional(),
});
export type CreateProduct = z.infer<typeof createProductSchema>;

export const productSchema = z.object({
  sku: skuSchema,
  name: z.string(),
  qty: z.number().int().nonnegative(),
  /** ISO 8601, set once when the product is created. */
  createdAt: z.iso.datetime(),
  /** ISO 8601, moves on every stock change. */
  updatedAt: z.iso.datetime(),
});
export type Product = z.infer<typeof productSchema>;

/** The columns the product list can be sorted by. */
export const PRODUCT_SORT_FIELDS = ["sku", "name", "createdAt", "updatedAt", "qty"] as const;
export type ProductSortField = (typeof PRODUCT_SORT_FIELDS)[number];

export const SORT_DIRECTIONS = ["asc", "desc"] as const;
export type SortDirection = (typeof SORT_DIRECTIONS)[number];

export const DEFAULT_PRODUCT_SORT: { sort: ProductSortField; dir: SortDirection } = {
  sort: "sku",
  dir: "asc",
};
