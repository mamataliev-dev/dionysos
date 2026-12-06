import { ConflictException, Logger, NotFoundException } from "@nestjs/common";
import { createPrismaFake, prismaError } from "../../test/prisma-fake";
import { ProductsService } from "./products.service";

const AT = {
  createdAt: new Date("2026-12-05T10:00:00.000Z"),
  updatedAt: new Date("2026-12-06T09:30:00.000Z"),
};
const AT_JSON = { createdAt: AT.createdAt.toISOString(), updatedAt: AT.updatedAt.toISOString() };

const setup = () => {
  const { fake, prisma } = createPrismaFake();
  return { fake, service: new ProductsService(prisma) };
};

describe("ProductsService", () => {
  let log: jest.SpyInstance;
  beforeEach(() => {
    log = jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
  });
  afterEach(() => log.mockRestore());

  describe("create", () => {
    it("logs the new product without its name", async () => {
      const { fake, service } = setup();
      fake.product.create.mockResolvedValue({ sku: "A-100", name: "Mug", qty: 5, ...AT });
      await service.create({ sku: "A-100", name: "Mug", qty: 5 });
      expect(log.mock.calls).toEqual([[{ msg: "Product created", sku: "A-100", balance: 5 }]]);
    });

    it("creates the product as entered and returns sku, name and qty", async () => {
      const { fake, service } = setup();
      fake.product.create.mockResolvedValue({ sku: "a-100", name: "Mug", qty: 0, ...AT });
      await expect(service.create({ sku: "a-100", name: "Mug" })).resolves.toEqual({
        sku: "a-100",
        name: "Mug",
        qty: 0,
        ...AT_JSON,
      });
      expect(fake.product.create).toHaveBeenCalledWith({
        data: { sku: "a-100", name: "Mug" },
        select: { id: true, sku: true, name: true, qty: true, createdAt: true, updatedAt: true },
      });
      expect(fake.product.findFirst).not.toHaveBeenCalled(); // no racy pre-check
    });

    it("records the opening stock as a RECEIVE movement in the same create", async () => {
      const { fake, service } = setup();
      fake.product.create.mockResolvedValue({ sku: "A-100", name: "Mug", qty: 5, ...AT });
      await expect(service.create({ sku: "A-100", name: "Mug", qty: 5 })).resolves.toMatchObject({
        qty: 5,
      });
      expect(fake.product.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            sku: "A-100",
            name: "Mug",
            qty: 5,
            movements: {
              create: { type: "RECEIVE", qty: 5, balanceAfter: 5, reason: "Initial stock" },
            },
          },
        }),
      );
    });

    it("writes no movement when the opening quantity is 0", async () => {
      const { fake, service } = setup();
      fake.product.create.mockResolvedValue({ sku: "A-100", name: "Mug", qty: 0, ...AT });
      await service.create({ sku: "A-100", name: "Mug", qty: 0 });
      expect(fake.product.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: { sku: "A-100", name: "Mug" } }),
      );
    });

    it("maps a unique violation on the lower(sku) index to 409", async () => {
      const { fake, service } = setup();
      fake.product.create.mockRejectedValue(
        prismaError("P2002", { constraint: { index: "products_sku_lower_key" } }),
      );
      await expect(service.create({ sku: "A-100", name: "Mug" })).rejects.toThrow(
        new ConflictException("A product with SKU A-100 already exists"),
      );
    });

    it("lets a unique violation on another index pass through", async () => {
      const { fake, service } = setup();
      const error = prismaError("P2002", { constraint: { index: "other" } });
      fake.product.create.mockRejectedValue(error);
      await expect(service.create({ sku: "A-100", name: "Mug" })).rejects.toBe(error);
    });
  });

  describe("list", () => {
    const query = (extra: object = {}) => ({ page: 1, pageSize: 20, ...extra });

    it("lists without a filter, sorted by sku then id, with the total", async () => {
      const { fake, service } = setup();
      fake.product.findMany.mockResolvedValue([{ sku: "A-1", name: "x", qty: 1, ...AT }]);
      fake.product.count.mockResolvedValue(41);
      const page = await service.list(query({ page: 3, pageSize: 10 }));
      expect(page).toEqual({ items: [{ sku: "A-1", name: "x", qty: 1, ...AT_JSON }], total: 41 });
      expect(fake.product.findMany).toHaveBeenCalledWith({
        where: {},
        select: { id: true, sku: true, name: true, qty: true, createdAt: true, updatedAt: true },
        orderBy: [{ sku: "asc" }, { id: "asc" }],
        skip: 20,
        take: 10,
      });
      expect(fake.product.count).toHaveBeenCalledWith({ where: {} });
    });

    it("sorts by the requested field and direction", async () => {
      const { fake, service } = setup();
      fake.product.findMany.mockResolvedValue([]);
      fake.product.count.mockResolvedValue(0);
      await service.list(query({ sort: "qty", dir: "desc" }));
      expect(fake.product.findMany.mock.calls[0][0].orderBy).toEqual([
        { qty: "desc" },
        { id: "asc" },
      ]);
    });

    it("searches SKU or name case-insensitively and escapes LIKE wildcards", async () => {
      const { fake, service } = setup();
      fake.product.findMany.mockResolvedValue([]);
      fake.product.count.mockResolvedValue(0);
      await service.list(query({ search: "50%_" }));
      const where = {
        OR: [
          { sku: { contains: "50\\%\\_", mode: "insensitive" } },
          { name: { contains: "50\\%\\_", mode: "insensitive" } },
        ],
      };
      expect(fake.product.findMany.mock.calls[0][0].where).toEqual(where);
      expect(fake.product.count).toHaveBeenCalledWith({ where });
    });

    it("treats an empty search as no filter", async () => {
      const { fake, service } = setup();
      fake.product.findMany.mockResolvedValue([]);
      fake.product.count.mockResolvedValue(0);
      await service.list(query({ search: "" }));
      expect(fake.product.findMany.mock.calls[0][0].where).toEqual({});
    });

    it("reads the page and the count in one repeatable-read transaction", async () => {
      const { fake, service } = setup();
      fake.product.findMany.mockResolvedValue([]);
      fake.product.count.mockResolvedValue(0);
      await service.list(query());
      expect(fake.$transaction.mock.calls[0][1]).toEqual({ isolationLevel: "RepeatableRead" });
    });
  });

  describe("history", () => {
    const row = (id: number, createdAt: string) => ({
      id,
      productId: 7,
      type: "SHIP",
      qty: 2,
      balanceAfter: 3,
      reason: null,
      createdAt: new Date(createdAt),
    });

    it("returns 404 for an unknown SKU and reads no movements", async () => {
      const { fake, service } = setup();
      fake.product.findFirst.mockResolvedValue(null);
      await expect(service.history("Z-999", { page: 1, pageSize: 20 })).rejects.toThrow(
        new NotFoundException("Product Z-999 not found"),
      );
      expect(fake.stockMovement.findMany).not.toHaveBeenCalled();
    });

    it("reads newest first for the product, paginated, and maps rows to the API shape", async () => {
      const { fake, service } = setup();
      fake.product.findFirst.mockResolvedValue({ id: 7 });
      fake.stockMovement.findMany.mockResolvedValue([row(9, "2026-12-05T10:00:00.000Z")]);
      fake.stockMovement.count.mockResolvedValue(11);
      const page = await service.history("a-100", { page: 2, pageSize: 5 });
      expect(fake.product.findFirst.mock.calls[0][0].where).toEqual({
        sku: { equals: "a-100", mode: "insensitive" },
      });
      expect(fake.stockMovement.findMany).toHaveBeenCalledWith({
        where: { productId: 7 },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: 5,
        take: 5,
      });
      expect(page).toEqual({
        items: [
          {
            id: 9,
            type: "SHIP",
            qty: 2,
            balanceAfter: 3,
            reason: null,
            createdAt: "2026-12-05T10:00:00.000Z",
          },
        ],
        total: 11,
      });
    });
  });
});
