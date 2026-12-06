import { ConflictException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { offsetOf } from "../common/pagination";
import type { Page, PageQueryDto } from "../common/pagination";
import { MovementType, Prisma } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import type { CreateProductDto, ListProductsQueryDto, MovementDto, ProductDto } from "./dto";
import { PRODUCT_SELECT, toProductDto } from "./product-row";
import { bySku, escapeLike, isUniqueViolation } from "./sku";

export const INITIAL_STOCK_REASON = "Initial stock";
const SKU_INDEX = "products_sku_lower_key";

/** One snapshot for the count and the page, so the total matches the items. */
const SNAPSHOT = { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead };

@Injectable()
export class ProductsService {
  private readonly logger = new Logger(ProductsService.name);

  constructor(private readonly prisma: PrismaService) {}

  create(dto: CreateProductDto): Promise<ProductDto> {
    return this.prisma.guard(async () => {
      try {
        // No "does it exist" pre-check: it would race. The unique index on lower(sku) decides.
        const qty = dto.qty ?? 0;
        const row = await this.prisma.product.create({
          data: {
            sku: dto.sku,
            name: dto.name,
            // A nested create is one transaction: the stock never exists without its movement.
            ...(qty > 0 && {
              qty,
              movements: {
                create: {
                  type: MovementType.RECEIVE,
                  qty,
                  balanceAfter: qty,
                  reason: INITIAL_STOCK_REASON,
                },
              },
            }),
          },
          select: PRODUCT_SELECT,
        });
        this.logger.log({ msg: "Product created", sku: row.sku, balance: row.qty });
        return toProductDto(row);
      } catch (error) {
        if (isUniqueViolation(error, SKU_INDEX)) {
          throw new ConflictException(`A product with SKU ${dto.sku} already exists`);
        }
        throw error;
      }
    });
  }

  list(query: ListProductsQueryDto): Promise<Page<ProductDto>> {
    const term = query.search ? escapeLike(query.search) : null;
    const where: Prisma.ProductWhereInput = term
      ? {
          OR: [
            { sku: { contains: term, mode: "insensitive" } },
            { name: { contains: term, mode: "insensitive" } },
          ],
        }
      : {};
    return this.prisma.guard(async () => {
      const [items, total] = await this.prisma.$transaction(
        [
          this.prisma.product.findMany({
            where,
            select: PRODUCT_SELECT,
            // Case-sensitive on purpose: Prisma cannot order by lower(sku) or lower(name). The
            // order follows the database collation, so "b-1" and "A-2" may interleave
            // differently. The id keeps pages stable when the sorted values tie.
            orderBy: [{ [query.sort ?? "sku"]: query.dir ?? "asc" }, { id: "asc" }],
            skip: offsetOf(query),
            take: query.pageSize,
          }),
          this.prisma.product.count({ where }),
        ],
        SNAPSHOT,
      );
      return { items: items.map(toProductDto), total };
    });
  }

  history(sku: string, page: PageQueryDto): Promise<Page<MovementDto>> {
    return this.prisma.guard(async () => {
      const productId = await findProductId(this.prisma, sku);
      const where = { productId };
      const [rows, total] = await this.prisma.$transaction(
        [
          this.prisma.stockMovement.findMany({
            where,
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            skip: offsetOf(page),
            take: page.pageSize,
          }),
          this.prisma.stockMovement.count({ where }),
        ],
        SNAPSHOT,
      );
      return {
        items: rows.map((row) => ({
          id: row.id,
          type: row.type,
          qty: row.qty,
          balanceAfter: row.balanceAfter,
          reason: row.reason,
          createdAt: row.createdAt.toISOString(),
        })),
        total,
      };
    });
  }
}

/** Takes the client or a transaction client, so a transaction can reuse it. */
export async function findProductId(
  db: Pick<PrismaService, "product">,
  sku: string,
): Promise<number> {
  const product = await db.product.findFirst({ where: bySku(sku), select: { id: true } });
  if (!product) throw new NotFoundException(`Product ${sku} not found`);
  return product.id;
}
