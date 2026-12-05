import { z } from "zod";
import { skuSchema } from "./sku";

export const createProductSchema = z.object({
  sku: skuSchema,
  name: z.string().trim().min(1, "Name is required"),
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
