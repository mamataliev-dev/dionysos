import type { Prisma } from "../generated/prisma/client";

/**
 * Escapes LIKE wildcards. Prisma's case-insensitive filters compile to ILIKE and
 * do NOT escape `%` and `_` themselves, so every text filter must go through here.
 * Without it, `A-10_` would match `A-100`.
 */
export const escapeLike = (term: string): string => term.replace(/[\\%_]/g, "\\$&");

/** Matches one product by SKU, ignoring letter case (the unique index is on lower(sku)). */
export const bySku = (sku: string): Prisma.ProductWhereInput => ({
  sku: { equals: escapeLike(sku), mode: "insensitive" },
});

/** The part of a Prisma error that the driver adapter fills in from the PostgreSQL error. */
type AdapterCause = { originalCode?: unknown; constraint?: { index?: unknown } };

const adapterCause = (error: object): AdapterCause =>
  (error as { meta?: { driverAdapterError?: { cause?: AdapterCause } } }).meta?.driverAdapterError
    ?.cause ?? {};

const isKnownError = (error: unknown, code: string): error is object =>
  typeof error === "object" && error !== null && (error as { code?: unknown }).code === code;

/** True when `error` is a unique violation on the index named `index` (Prisma P2002). */
export const isUniqueViolation = (error: unknown, index: string): boolean =>
  isKnownError(error, "P2002") && adapterCause(error).constraint?.index === index;

/**
 * True for an int4 overflow: Prisma P2020, or the raw PostgreSQL error 22003
 * ("numeric value out of range") if it is not wrapped.
 */
export const isValueOutOfRange = (error: unknown): boolean =>
  isKnownError(error, "P2020") ||
  (typeof error === "object" &&
    error !== null &&
    ((error as { code?: unknown }).code === "22003" ||
      adapterCause(error).originalCode === "22003"));
