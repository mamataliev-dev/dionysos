import { ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { DatabaseService, isPgError } from "../database/database.service";
import type { Queryable } from "../database/database.service";
import type { ProductDto, StockOperationDto } from "../products/dto";

const NUMERIC_OUT_OF_RANGE = "22003";

type MovementType = "RECEIVE" | "SHIP";

interface UpdatedRow {
  id: number;
  sku: string;
  name: string;
  qty: number;
}

@Injectable()
export class StockService {
  constructor(private readonly db: DatabaseService) {}

  async receive(sku: string, dto: StockOperationDto): Promise<ProductDto> {
    try {
      return await this.db.transaction(async (tx) => {
        const { rows } = await tx.query<UpdatedRow>(
          `UPDATE products SET qty = qty + $2, updated_at = now()
            WHERE lower(sku) = lower($1) RETURNING id, sku, name, qty`,
          [sku, dto.qty],
        );
        const product = rows[0];
        if (!product) throw new NotFoundException(`Product ${sku} not found`);
        await recordMovement(tx, product.id, "RECEIVE", dto, product.qty);
        return toProduct(product);
      });
    } catch (error) {
      if (isPgError(error, NUMERIC_OUT_OF_RANGE)) {
        throw new ConflictException("The balance would be too large");
      }
      throw error;
    }
  }

  async ship(sku: string, dto: StockOperationDto): Promise<ProductDto> {
    return this.db.transaction(async (tx) => {
      // The check and the decrement are one statement, so two write-offs at the
      // same time cannot both pass. CHECK (qty >= 0) is the last line of defense.
      const { rows } = await tx.query<UpdatedRow>(
        `UPDATE products SET qty = qty - $2, updated_at = now()
          WHERE lower(sku) = lower($1) AND qty >= $2 RETURNING id, sku, name, qty`,
        [sku, dto.qty],
      );
      const product = rows[0];
      if (product) {
        await recordMovement(tx, product.id, "SHIP", dto, product.qty);
        return toProduct(product);
      }
      // Nothing was updated: either the SKU is unknown or the stock is too low.
      const found = await tx.query<{ qty: number }>(
        "SELECT qty FROM products WHERE lower(sku) = lower($1)",
        [sku],
      );
      if (!found.rows[0]) throw new NotFoundException(`Product ${sku} not found`);
      throw new ConflictException(
        `Not enough stock: ${found.rows[0].qty} available, ${dto.qty} requested`,
      );
    });
  }
}

async function recordMovement(
  tx: Queryable,
  productId: number,
  type: MovementType,
  dto: StockOperationDto,
  balanceAfter: number,
): Promise<void> {
  await tx.query(
    `INSERT INTO stock_movements (product_id, type, qty, balance_after, reason)
     VALUES ($1, $2, $3, $4, $5)`,
    [productId, type, dto.qty, balanceAfter, dto.reason ?? null],
  );
}

const toProduct = (row: UpdatedRow): ProductDto => ({
  sku: row.sku,
  name: row.name,
  qty: row.qty,
});
