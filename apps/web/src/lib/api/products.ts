import { pageOf, productSchema, type Page, type Product } from "@dionysos/shared";
import { request } from "./client";

const productPageSchema = pageOf(productSchema);

export interface ListProductsParams {
  page: number;
  pageSize: number;
  signal?: AbortSignal;
}

export const productKeys = {
  all: ["products"] as const,
  list: (page: number, pageSize: number) => ["products", "list", { page, pageSize }] as const,
};

export function listProducts({
  page,
  pageSize,
  signal,
}: ListProductsParams): Promise<Page<Product>> {
  return request("/products", { query: { page, pageSize }, schema: productPageSchema, signal });
}
