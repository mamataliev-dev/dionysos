import { ConflictException, Logger, NotFoundException } from "@nestjs/common";
import { createPrismaFake, prismaError } from "../../test/prisma-fake";
import { StockService } from "./stock.service";

const AT = {
  createdAt: new Date("2026-12-05T10:00:00.000Z"),
  updatedAt: new Date("2026-12-06T09:30:00.000Z"),
};
const AT_JSON = { createdAt: AT.createdAt.toISOString(), updatedAt: AT.updatedAt.toISOString() };

const setup = () => {
  const { fake, prisma } = createPrismaFake();
  return { fake, service: new StockService(prisma) };
};

let log: jest.SpyInstance;
beforeEach(() => {
  log = jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
});
afterEach(() => log.mockRestore());

describe("StockService logging", () => {
  const row = { id: 7, sku: "A-100", name: "Mug", qty: 9, ...AT };

  it("logs a receipt with the stored SKU and without the reason", async () => {
    const { fake, service } = setup();
    fake.product.findFirst.mockResolvedValue({ id: 7 });
    fake.product.update.mockResolvedValue(row);
    await service.receive("a-100", { qty: 4, reason: "private note" });
    expect(log.mock.calls).toEqual([[{ msg: "Stock received", sku: "A-100", qty: 4, balance: 9 }]]);
  });

  it("logs a write-off", async () => {
    const { fake, service } = setup();
    fake.product.updateMany.mockResolvedValue({ count: 1 });
    fake.product.findFirst.mockResolvedValue(row);
    await service.ship("a-100", { qty: 2 });
    expect(log.mock.calls).toEqual([[{ msg: "Stock shipped", sku: "A-100", qty: 2, balance: 9 }]]);
  });

  it("logs nothing when the write-off is refused", async () => {
    const { fake, service } = setup();
    fake.product.updateMany.mockResolvedValue({ count: 0 });
    fake.product.findFirst.mockResolvedValue(row);
    await expect(service.ship("A-100", { qty: 50 })).rejects.toThrow(ConflictException);
    expect(log).not.toHaveBeenCalled();
  });
});

describe("StockService.receive", () => {
  it("increments in the database and records a RECEIVE movement with the new balance", async () => {
    const { fake, service } = setup();
    fake.product.findFirst.mockResolvedValue({ id: 7 });
    fake.product.update.mockResolvedValue({ id: 7, sku: "A-100", name: "Mug", qty: 9, ...AT });
    await expect(service.receive("a-100", { qty: 4, reason: "delivery" })).resolves.toEqual({
      sku: "A-100",
      name: "Mug",
      qty: 9,
      ...AT_JSON,
    });
    expect(fake.product.findFirst.mock.calls[0][0].where).toEqual({
      sku: { equals: "a-100", mode: "insensitive" },
    });
    expect(fake.product.update).toHaveBeenCalledWith({
      where: { id: 7 },
      data: { qty: { increment: 4 } },
      select: { id: true, sku: true, name: true, qty: true, createdAt: true, updatedAt: true },
    });
    expect(fake.stockMovement.create).toHaveBeenCalledWith({
      data: { productId: 7, type: "RECEIVE", qty: 4, balanceAfter: 9, reason: "delivery" },
    });
  });

  it("stores a missing reason as null", async () => {
    const { fake, service } = setup();
    fake.product.findFirst.mockResolvedValue({ id: 7 });
    fake.product.update.mockResolvedValue({ id: 7, sku: "A-100", name: "Mug", qty: 1, ...AT });
    await service.receive("A-100", { qty: 1 });
    expect(fake.stockMovement.create.mock.calls[0][0].data.reason).toBeNull();
  });

  it("returns 404 for an unknown SKU and changes nothing", async () => {
    const { fake, service } = setup();
    fake.product.findFirst.mockResolvedValue(null);
    await expect(service.receive("Z-999", { qty: 1 })).rejects.toThrow(
      new NotFoundException("Product Z-999 not found"),
    );
    expect(fake.product.update).not.toHaveBeenCalled();
    expect(fake.stockMovement.create).not.toHaveBeenCalled();
  });

  it("maps an int overflow (P2020) to 409 and records nothing", async () => {
    const { fake, service } = setup();
    fake.product.findFirst.mockResolvedValue({ id: 7 });
    fake.product.update.mockRejectedValue(prismaError("P2020"));
    await expect(service.receive("A-100", { qty: 1 })).rejects.toThrow(
      new ConflictException("The balance would be too large"),
    );
    expect(fake.stockMovement.create).not.toHaveBeenCalled();
  });

  it("lets other errors pass through", async () => {
    const { fake, service } = setup();
    const error = new Error("boom");
    fake.product.findFirst.mockRejectedValue(error);
    await expect(service.receive("A-100", { qty: 1 })).rejects.toBe(error);
  });
});

describe("StockService.ship", () => {
  it("is one conditional update (qty >= n), then records a SHIP movement", async () => {
    const { fake, service } = setup();
    fake.product.updateMany.mockResolvedValue({ count: 1 });
    fake.product.findFirst.mockResolvedValue({ id: 7, sku: "A-100", name: "Mug", qty: 3, ...AT });
    await expect(service.ship("A-100", { qty: 2, reason: "damaged" })).resolves.toEqual({
      sku: "A-100",
      name: "Mug",
      qty: 3,
      ...AT_JSON,
    });
    expect(fake.product.updateMany).toHaveBeenCalledWith({
      where: { sku: { equals: "A-100", mode: "insensitive" }, qty: { gte: 2 } },
      data: { qty: { decrement: 2 } },
    });
    expect(fake.stockMovement.create).toHaveBeenCalledWith({
      data: { productId: 7, type: "SHIP", qty: 2, balanceAfter: 3, reason: "damaged" },
    });
    expect(fake.product.update).not.toHaveBeenCalled(); // never a read-then-write
  });

  it("allows writing off the whole balance", async () => {
    const { fake, service } = setup();
    fake.product.updateMany.mockResolvedValue({ count: 1 });
    fake.product.findFirst.mockResolvedValue({ id: 7, sku: "A-100", name: "Mug", qty: 0, ...AT });
    await expect(service.ship("A-100", { qty: 5 })).resolves.toMatchObject({ qty: 0 });
    expect(fake.stockMovement.create.mock.calls[0][0].data.balanceAfter).toBe(0);
  });

  it("returns 409 with the available quantity when stock is too low, recording nothing", async () => {
    const { fake, service } = setup();
    fake.product.updateMany.mockResolvedValue({ count: 0 });
    fake.product.findFirst.mockResolvedValue({ id: 7, sku: "A-100", name: "Mug", qty: 2, ...AT });
    await expect(service.ship("A-100", { qty: 5 })).rejects.toThrow(
      new ConflictException("Not enough stock: 2 available, 5 requested"),
    );
    expect(fake.stockMovement.create).not.toHaveBeenCalled();
  });

  it("returns 404 when nothing was updated and the SKU does not exist", async () => {
    const { fake, service } = setup();
    fake.product.updateMany.mockResolvedValue({ count: 0 });
    fake.product.findFirst.mockResolvedValue(null);
    await expect(service.ship("Z-999", { qty: 1 })).rejects.toThrow(
      new NotFoundException("Product Z-999 not found"),
    );
    expect(fake.stockMovement.create).not.toHaveBeenCalled();
  });

  it("escapes LIKE wildcards in the SKU for both queries", async () => {
    const { fake, service } = setup();
    fake.product.updateMany.mockResolvedValue({ count: 0 });
    fake.product.findFirst.mockResolvedValue(null);
    await expect(service.ship("A-10_", { qty: 1 })).rejects.toBeInstanceOf(NotFoundException);
    expect(fake.product.updateMany.mock.calls[0][0].where.sku.equals).toBe("A-10\\_");
    expect(fake.product.findFirst.mock.calls[0][0].where.sku.equals).toBe("A-10\\_");
  });
});
