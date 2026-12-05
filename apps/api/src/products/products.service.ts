import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { DatabaseService, isPgError, UNIQUE_VIOLATION } from "../database/database.service";
import type { Queryable } from "../database/database.service";
import { offsetOf } from "../common/pagination";
import type { Page, PageQueryDto } from "../common/pagination";
import type { CreateProductDto, ListProductsQueryDto, MovementDto, ProductDto } from "./dto";

export const SKU_UNIQUE_INDEX = "products_sku_lower_key";

/** Escapes LIKE wildcards so a search for `50%_off` matches that text literally. */
export const escapeLike = (term: string): string => term.replace(/[\\%_]/g, "\\$&");

interface ProductRow {
  sku: string;
  name: string;
  qty: number;
}

interface MovementRow {
  id: number;
  type: "RECEIVE" | "SHIP";
  qty: number;
  balance_after: number;
  reason: string | null;
  created_at: Date;
}

@Injectable()
export class ProductsService {
  constructor(private readonly db: DatabaseService) {}

  async create(dto: CreateProductDto): Promise<ProductDto> {
    try {
      // No "does it exist" pre-check: it would race. The unique index on lower(sku) decides.
      const { rows } = await this.db.query<ProductRow>(
        "INSERT INTO products (sku, name) VALUES ($1, $2) RETURNING sku, name, qty",
        [dto.sku, dto.name],
      );
      return toProduct(rows[0]);
    } catch (error) {
      if (isPgError(error, UNIQUE_VIOLATION, SKU_UNIQUE_INDEX)) {
        throw new ConflictException(`A product with SKU ${dto.sku} already exists`);
      }
      throw error;
    }
  }

  async list(query: ListProductsQueryDto): Promise<Page<ProductDto>> {
    const pattern = query.search ? `%${escapeLike(query.search)}%` : null;
    const where = "($1::text IS NULL OR sku ILIKE $1 OR name ILIKE $1)";
    // One statement, so the total and the page come from the same snapshot. The
    // LEFT JOIN keeps the total when the requested page is past the last row.
    const { rows } = await this.db.query<ProductRow & { id: number | null; total: string }>(
      `SELECT c.total, p.id, p.sku, p.name, p.qty
         FROM (SELECT count(*) AS total FROM products WHERE ${where}) c
         LEFT JOIN LATERAL (
           SELECT id, sku, name, qty FROM products WHERE ${where}
            ORDER BY lower(sku), id LIMIT $2 OFFSET $3
         ) p ON true
        ORDER BY lower(p.sku), p.id`,
      [pattern, query.pageSize, offsetOf(query)],
    );
    return {
      items: rows.filter((row) => row.sku !== null).map(toProduct),
      total: Number(rows[0]?.total ?? 0),
    };
  }

  async history(sku: string, page: PageQueryDto): Promise<Page<MovementDto>> {
    const id = await findProductId(this.db, sku);
    const { rows } = await this.db.query<MovementRow & { total: string }>(
      `SELECT c.total, m.id, m.type, m.qty, m.balance_after, m.reason, m.created_at
         FROM (SELECT count(*) AS total FROM stock_movements WHERE product_id = $1) c
         LEFT JOIN LATERAL (
           SELECT id, type, qty, balance_after, reason, created_at FROM stock_movements
            WHERE product_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3
         ) m ON true
        ORDER BY m.created_at DESC, m.id DESC`,
      [id, page.pageSize, offsetOf(page)],
    );
    return {
      items: rows
        .filter((row) => row.id !== null)
        .map((row) => ({
          id: row.id,
          type: row.type,
          qty: row.qty,
          balanceAfter: row.balance_after,
          reason: row.reason,
          createdAt: row.created_at.toISOString(),
        })),
      total: Number(rows[0]?.total ?? 0),
    };
  }
}

export async function findProductId(db: Queryable, sku: string): Promise<number> {
  const { rows } = await db.query<{ id: number }>(
    "SELECT id FROM products WHERE lower(sku) = lower($1)",
    [sku],
  );
  if (!rows[0]) throw new NotFoundException(`Product ${sku} not found`);
  return rows[0].id;
}

function toProduct(row: ProductRow | undefined): ProductDto {
  if (!row) throw new Error("query returned no row");
  return { sku: row.sku, name: row.name, qty: row.qty };
}
