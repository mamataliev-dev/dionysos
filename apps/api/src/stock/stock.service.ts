import { ConflictException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { MovementType } from "../generated/prisma/client";
import type { Prisma } from "../generated/prisma/client";
import type { ProductDto, StockOperationDto } from "../products/dto";
import { PRODUCT_SELECT, toProductDto } from "../products/product-row";
import { bySku, isValueOutOfRange } from "../products/sku";
import { PrismaService } from "../prisma/prisma.service";

type Tx = Prisma.TransactionClient;

@Injectable()
export class StockService {
  private readonly logger = new Logger(StockService.name);

  constructor(private readonly prisma: PrismaService) {}

  receive(sku: string, dto: StockOperationDto): Promise<ProductDto> {
    return this.prisma.guard(async () => {
      try {
        const received = await this.prisma.$transaction(async (tx) => {
          const found = await tx.product.findFirst({ where: bySku(sku), select: { id: true } });
          if (!found) throw new NotFoundException(`Product ${sku} not found`);
          // The increment runs in the database, so two receipts never lose an update.
          const product = await tx.product.update({
            where: { id: found.id },
            data: { qty: { increment: dto.qty } },
            select: PRODUCT_SELECT,
          });
          await recordMovement(tx, product.id, MovementType.RECEIVE, dto, product.qty);
          return toProductDto(product);
        });
        this.logMovement("Stock received", received, dto.qty);
        return received;
      } catch (error) {
        if (isValueOutOfRange(error)) {
          throw new ConflictException("The balance would be too large");
        }
        throw error;
      }
    });
  }

  ship(sku: string, dto: StockOperationDto): Promise<ProductDto> {
    return this.prisma.guard(async () => {
      const shipped = await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.product.updateMany({
          where: { ...bySku(sku), qty: { gte: dto.qty } },
          data: { qty: { decrement: dto.qty } },
        });
        // After a successful update our row lock makes this read exact. When nothing
        // was updated there is no lock, so the quantity in the message is a snapshot
        // and may already be stale.
        const product = await tx.product.findFirst({
          where: bySku(sku),
          select: PRODUCT_SELECT,
        });
        if (!product) throw new NotFoundException(`Product ${sku} not found`);
        if (count === 0) {
          throw new ConflictException(
            `Not enough stock: ${product.qty} available, ${dto.qty} requested`,
          );
        }
        await recordMovement(tx, product.id, MovementType.SHIP, dto, product.qty);
        return toProductDto(product);
      });
      this.logMovement("Stock shipped", shipped, dto.qty);
      return shipped;
    });
  }

  // Called after the transaction commits. The reason is free text, so it is not logged.
  private logMovement(msg: string, { sku, qty: balance }: ProductDto, qty: number): void {
    this.logger.log({ msg, sku, qty, balance });
  }
}

async function recordMovement(
  tx: Tx,
  productId: number,
  type: MovementType,
  dto: StockOperationDto,
  balanceAfter: number,
): Promise<void> {
  await tx.stockMovement.create({
    data: { productId, type, qty: dto.qty, balanceAfter, reason: dto.reason ?? null },
  });
}
