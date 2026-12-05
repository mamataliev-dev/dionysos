import { z } from "zod";

export const REASON_MAX_LENGTH = 255;

export const qtySchema = z
  .number({ error: "Quantity must be a number" })
  .int("Quantity must be a whole number")
  .positive("Quantity must be greater than 0");

export const reasonSchema = z
  .string()
  .max(REASON_MAX_LENGTH, `Reason must be at most ${REASON_MAX_LENGTH} characters`);
