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
});
export type Product = z.infer<typeof productSchema>;
