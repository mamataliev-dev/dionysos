import { pageOf, productSchema, type Page, type Product } from "@dionysos/shared";
import { request } from "./client";

const productPageSchema = pageOf(productSchema);

export interface ListProductsParams {
  page: number;
  pageSize: number;
  search?: string;
  signal?: AbortSignal;
}

export const productKeys = {
  all: ["products"] as const,
  list: (page: number, pageSize: number, search = "") =>
    ["products", "list", { page, pageSize, search }] as const,
};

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
