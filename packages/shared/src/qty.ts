import { z } from "zod";
import { hasNoNul } from "./text";

export const REASON_MAX_LENGTH = 255;

/** The balance is stored as a 32-bit integer, so no quantity can be larger. */
export const QTY_MAX = 2_147_483_647;

export const qtySchema = z
  .number({ error: "Quantity must be a number" })
  .int("Quantity must be a whole number")
  .positive("Quantity must be greater than 0")
  .max(QTY_MAX, "Quantity is too large");

/** The opening quantity of a new product: 0 (no stock) or a whole number above it. */
export const initialQtySchema = z
  .number({ error: "Quantity must be a number" })
  .int("Quantity must be a whole number")
  .nonnegative("Quantity can't be negative")
  .max(QTY_MAX, "Quantity is too large");

export const reasonSchema = z
  .string()
  .max(REASON_MAX_LENGTH, `Reason must be at most ${REASON_MAX_LENGTH} characters`)
  .refine(hasNoNul, "Reason must not contain a NUL character");
