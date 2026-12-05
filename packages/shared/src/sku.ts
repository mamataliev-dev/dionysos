import { z } from "zod";

export const SKU_MIN_LENGTH = 3;
export const SKU_MAX_LENGTH = 20;

/** LETTERS-DIGITS, e.g. `A-100`, 3-20 characters. Stored as entered. */
export const skuSchema = z
  .string()
  .min(SKU_MIN_LENGTH, `SKU must be at least ${SKU_MIN_LENGTH} characters`)
  .max(SKU_MAX_LENGTH, `SKU must be at most ${SKU_MAX_LENGTH} characters`)
  .regex(/^[A-Za-z]+-\d+$/, "SKU must look like A-100: letters, a dash, then digits");

/** SKUs are unique and looked up case-insensitively. */
export const normalizeSku = (sku: string): string => sku.toLowerCase();
