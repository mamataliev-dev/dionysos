import type { ProductDto } from "./dto";

/** The columns a product response is built from. */
export const PRODUCT_SELECT = {
  id: true,
  sku: true,
  name: true,
  qty: true,
  createdAt: true,
  updatedAt: true,
} as const;

export interface ProductRow {
  sku: string;
  name: string;
  qty: number;
  createdAt: Date;
  updatedAt: Date;
}

export const toProductDto = (row: ProductRow): ProductDto => ({
  sku: row.sku,
  name: row.name,
  qty: row.qty,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});
