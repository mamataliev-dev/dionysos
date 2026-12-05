import { z } from "zod";
import { qtySchema, reasonSchema } from "./qty";

export const movementTypeSchema = z.enum(["RECEIVE", "SHIP"]);
export type MovementType = z.infer<typeof movementTypeSchema>;

/** Body of `POST /products/{sku}/receive` and `/ship`. */
export const stockOperationSchema = z.object({
  qty: qtySchema,
  reason: reasonSchema.optional(),
});
export type StockOperation = z.infer<typeof stockOperationSchema>;

export const movementSchema = z.object({
  id: z.number().int(),
  type: movementTypeSchema,
  qty: qtySchema,
  balanceAfter: z.number().int().nonnegative(),
  reason: reasonSchema.nullable(),
  createdAt: z.string(),
});
export type Movement = z.infer<typeof movementSchema>;
