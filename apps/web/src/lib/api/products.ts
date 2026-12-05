import {
  movementSchema,
  pageOf,
  productSchema,
  type CreateProduct,
  type Movement,
  type Page,
  type Product,
  type StockOperation,
} from "@dionysos/shared";
import { request } from "./client";

const productPageSchema = pageOf(productSchema);
const movementPageSchema = pageOf(movementSchema);

export interface ListProductsParams {
  page: number;
  pageSize: number;
  search?: string;
  signal?: AbortSignal;
}

export const productKeys = {
  all: ["products"] as const,
  /** Every cached `Page<Product>`, whichever page or search. */
  lists: ["products", "list"] as const,
  list: (page: number, pageSize: number, search = "") =>
    ["products", "list", { page, pageSize, search }] as const,
  /** Its own root, so the list helpers for stock changes never touch `Page<Movement>`. */
  history: (sku: string, page: number, pageSize: number) =>
    ["product-history", sku, { page, pageSize }] as const,
};

export function createProduct(body: CreateProduct, signal?: AbortSignal): Promise<Product> {
  return request("/products", { method: "POST", body, schema: productSchema, signal });
}

export type StockAction = "receive" | "ship";

/** Receives or writes off stock. Resolves with the product and its new balance. */
export function changeStock(
  sku: string,
  action: StockAction,
  body: StockOperation,
  signal?: AbortSignal,
): Promise<Product> {
  return request(`/products/${encodeURIComponent(sku)}/${action}`, {
    method: "POST",
    body,
    schema: productSchema,
    signal,
  });
}

export function listProducts({
  page,
  pageSize,
  search,
  signal,
}: ListProductsParams): Promise<Page<Product>> {
  return request("/products", {
    query: { page, pageSize, search: search || undefined },
    schema: productPageSchema,
    signal,
  });
}

/** One page of a product's movements, newest first (the API sorts them). */
export function listMovements(
  sku: string,
  { page, pageSize, signal }: { page: number; pageSize: number; signal?: AbortSignal },
): Promise<Page<Movement>> {
  return request(`/products/${encodeURIComponent(sku)}/history`, {
    query: { page, pageSize },
    schema: movementPageSchema,
    signal,
  });
}
