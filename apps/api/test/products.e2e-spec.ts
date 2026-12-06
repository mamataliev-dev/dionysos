import {
  ConflictException,
  INestApplication,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { Prisma } from "../src/generated/prisma/client";
import { PrismaService, isUnavailable } from "../src/prisma/prisma.service";
import { escapeLike } from "../src/products/sku";
import { configureApp } from "../src/setup";

const AT = {
  createdAt: new Date("2026-12-05T10:00:00.000Z"),
  updatedAt: new Date("2026-12-06T09:30:00.000Z"),
};
const AT_JSON = { createdAt: AT.createdAt.toISOString(), updatedAt: AT.updatedAt.toISOString() };

// Prisma faked: these tests check routes, validation, error bodies and the
// arguments passed to the client. The real queries are checked in
// stock.e2e-spec.ts against a real database.
process.env.DATABASE_URL = "postgresql://user:s3cret@127.0.0.1:1/db";

const prismaError = (code: string, cause: object = {}) =>
  new Prisma.PrismaClientKnownRequestError("boom", {
    code,
    clientVersion: "test",
    meta: { driverAdapterError: { cause } },
  });

describe("products and stock routes (database faked)", () => {
  let app: INestApplication;
  const fake = {
    product: {
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      count: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    stockMovement: { create: jest.fn(), findMany: jest.fn(), count: jest.fn() },
    $transaction: jest.fn(),
    guard: <T>(work: () => Promise<T>) => work(),
    onModuleDestroy: async () => undefined,
  };
  const http = () => request(app.getHttpServer());
  const resetFake = () => {
    for (const group of [fake.product, fake.stockMovement]) {
      for (const fn of Object.values(group)) fn.mockReset();
    }
    fake.$transaction.mockReset();
    // Arrays resolve to their results (batch form); callbacks run with the fake as `tx`.
    fake.$transaction.mockImplementation(async (arg: unknown) =>
      typeof arg === "function" ? arg(fake) : Promise.all(arg as Promise<unknown>[]),
    );
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(fake)
      .compile();
    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();
  });
  afterAll(() => app.close());
  beforeEach(resetFake);

  describe("POST /api/products", () => {
    it("creates a product and returns 201", async () => {
      fake.product.create.mockResolvedValue({ sku: "A-100", name: "Mug", qty: 0, ...AT });
      const res = await http()
        .post("/api/products")
        .send({ sku: "A-100", name: "  Mug " })
        .expect(201);
      expect(res.body).toEqual({ sku: "A-100", name: "Mug", qty: 0, ...AT_JSON });
      expect(fake.product.create.mock.calls[0][0].data).toEqual({ sku: "A-100", name: "Mug" });
    });

    it.each([
      ["missing sku", { name: "Mug" }],
      ["missing name", { sku: "A-100" }],
      ["blank name", { sku: "A-100", name: "   " }],
      ["no dash", { sku: "A100", name: "Mug" }],
      ["no digits", { sku: "A-", name: "Mug" }],
      ["digits first", { sku: "1-A", name: "Mug" }],
      ["too long", { sku: `${"A".repeat(20)}-1`, name: "Mug" }],
    ])("rejects %s with 400 and writes nothing", async (_label, body) => {
      const res = await http().post("/api/products").send(body).expect(400);
      expect(res.body.statusCode).toBe(400);
      expect(fake.product.create).not.toHaveBeenCalled();
    });

    it("returns 409 when the unique index rejects the SKU", async () => {
      fake.product.create.mockRejectedValue(
        prismaError("P2002", { constraint: { index: "products_sku_lower_key" } }),
      );
      const res = await http()
        .post("/api/products")
        .send({ sku: "a-100", name: "Mug" })
        .expect(409);
      expect(res.body).toEqual({
        statusCode: 409,
        error: "Conflict",
        message: "A product with SKU a-100 already exists",
      });
    });

    it("returns 503 when the database is unavailable", async () => {
      fake.product.create.mockRejectedValue(
        new ServiceUnavailableException("database unavailable"),
      );
      const res = await http()
        .post("/api/products")
        .send({ sku: "A-100", name: "Mug" })
        .expect(503);
      expect(res.body.message).toBe("database unavailable");
    });
  });

  describe("name length and NUL characters", () => {
    it("accepts a name of exactly 200 characters", async () => {
      const name = "x".repeat(200);
      fake.product.create.mockResolvedValue({ sku: "A-100", name, qty: 0, ...AT });
      await http().post("/api/products").send({ sku: "A-100", name }).expect(201);
    });

    it.each([
      ["of 201 characters", "x".repeat(201)],
      ["with a NUL character", "a\0b"],
    ])("rejects a name %s with 400 and writes nothing", async (_label, name) => {
      await http().post("/api/products").send({ sku: "A-100", name }).expect(400);
      expect(fake.product.create).not.toHaveBeenCalled();
    });

    it("rejects a NUL character in search with 400", async () => {
      await http().get("/api/products?search=a%00b").expect(400);
      expect(fake.product.findMany).not.toHaveBeenCalled();
    });

    it.each(["receive", "ship"])("%s rejects a NUL character in reason or SKU", async (action) => {
      await http()
        .post(`/api/products/A-100/${action}`)
        .send({ qty: 1, reason: "a\0b" })
        .expect(400);
      await http().post(`/api/products/a%00b/${action}`).send({ qty: 1 }).expect(400);
      expect(fake.$transaction).not.toHaveBeenCalled();
    });

    it("history rejects a NUL character in the SKU", async () => {
      const res = await http().get("/api/products/a%00b/history").expect(400);
      expect(res.body.message).toBe("sku must not contain a NUL character");
      expect(fake.product.findFirst).not.toHaveBeenCalled();
    });
  });

  describe("GET /api/products", () => {
    const list = (items: unknown[] = [], total = 0) => {
      fake.product.findMany.mockResolvedValue(items);
      fake.product.count.mockResolvedValue(total);
    };

    it("returns a page with defaults and the total, in one snapshot", async () => {
      list([{ sku: "A-100", name: "Mug", qty: 3, ...AT }], 41);
      const res = await http().get("/api/products").expect(200);
      expect(res.body).toEqual({
        items: [{ sku: "A-100", name: "Mug", qty: 3, ...AT_JSON }],
        total: 41,
      });
      const args = fake.product.findMany.mock.calls[0][0];
      expect(args).toMatchObject({ where: {}, skip: 0, take: 20 });
      expect(args.orderBy).toEqual([{ sku: "asc" }, { id: "asc" }]);
      expect(fake.$transaction.mock.calls[0][1]).toEqual({ isolationLevel: "RepeatableRead" });
    });

    it("passes search, page and pageSize on, escaping LIKE wildcards", async () => {
      list();
      await http()
        .get("/api/products")
        .query({ search: "50%_x", page: 3, pageSize: 10 })
        .expect(200);
      const args = fake.product.findMany.mock.calls[0][0];
      expect(args).toMatchObject({ skip: 20, take: 10 });
      expect(args.where).toEqual({
        OR: [
          { sku: { contains: "50\\%\\_x", mode: "insensitive" } },
          { name: { contains: "50\\%\\_x", mode: "insensitive" } },
        ],
      });
      expect(fake.product.count.mock.calls[0][0].where).toEqual(args.where);
    });

    it.each(["sku", "name", "createdAt", "updatedAt", "qty"])(
      "sorts by %s in both directions, with the id as tiebreaker",
      async (field) => {
        list();
        await http().get("/api/products").query({ sort: field, dir: "desc" }).expect(200);
        expect(fake.product.findMany.mock.calls[0][0].orderBy).toEqual([
          { [field]: "desc" },
          { id: "asc" },
        ]);
        fake.product.findMany.mockClear();
        await http().get("/api/products").query({ sort: field }).expect(200);
        expect(fake.product.findMany.mock.calls[0][0].orderBy).toEqual([
          { [field]: "asc" },
          { id: "asc" },
        ]);
      },
    );

    it.each([
      ["an unknown sort field", { sort: "id" }],
      ["a raw column", { sort: "sku; drop table products" }],
      ["an unknown direction", { dir: "up" }],
    ])("rejects %s with 400", async (_label, query) => {
      await http().get("/api/products").query(query).expect(400);
      expect(fake.product.findMany).not.toHaveBeenCalled();
    });

    it("treats a blank search as no filter and keeps the total past the last page", async () => {
      list([], 5);
      const res = await http().get("/api/products").query({ search: "  ", page: 9 }).expect(200);
      expect(res.body).toEqual({ items: [], total: 5 });
      expect(fake.product.findMany.mock.calls[0][0]).toMatchObject({ where: {}, skip: 160 });
    });

    it.each([
      ["pageSize over 100", { pageSize: 101 }],
      ["pageSize 0", { pageSize: 0 }],
      ["page 0", { page: 0 }],
      ["fractional page", { page: 1.5 }],
      ["non-numeric page", { page: "abc" }],
      ["huge page", { page: "99999999999999999999" }],
      ["too long search", { search: "x".repeat(101) }],
    ])("rejects %s with 400", async (_label, params) => {
      await http().get("/api/products").query(params).expect(400);
      expect(fake.product.findMany).not.toHaveBeenCalled();
    });
  });

  describe("receive and ship", () => {
    it.each(["receive", "ship"])("%s rejects a bad qty or reason with 400", async (action) => {
      const bad = [
        { qty: 0 },
        { qty: -1 },
        { qty: 2.5 },
        { qty: "5" },
        {},
        { qty: 1, reason: "x".repeat(256) },
        { qty: 1, reason: 5 },
        { qty: 1, extra: true },
        { qty: 2 ** 31 },
      ];
      for (const body of bad) {
        await http().post(`/api/products/A-100/${action}`).send(body).expect(400);
      }
      expect(fake.$transaction).not.toHaveBeenCalled();
    });

    it("receive increments in the database and records the movement", async () => {
      fake.product.findFirst.mockResolvedValue({ id: 7 });
      fake.product.update.mockResolvedValue({ id: 7, sku: "A-100", name: "Mug", qty: 9, ...AT });
      const res = await http()
        .post("/api/products/a-100/receive")
        .send({ qty: 4, reason: "delivery" })
        .expect(200);
      expect(res.body).toEqual({ sku: "A-100", name: "Mug", qty: 9, ...AT_JSON });
      expect(fake.product.findFirst.mock.calls[0][0].where).toEqual({
        sku: { equals: "a-100", mode: "insensitive" },
      });
      expect(fake.product.update.mock.calls[0][0]).toMatchObject({
        where: { id: 7 },
        data: { qty: { increment: 4 } },
      });
      expect(fake.stockMovement.create.mock.calls[0][0].data).toEqual({
        productId: 7,
        type: "RECEIVE",
        qty: 4,
        balanceAfter: 9,
        reason: "delivery",
      });
    });

    it("accepts a reason of exactly 255 characters", async () => {
      fake.product.findFirst.mockResolvedValue({ id: 7 });
      fake.product.update.mockResolvedValue({ id: 7, sku: "A-100", name: "Mug", qty: 1, ...AT });
      await http()
        .post("/api/products/A-100/receive")
        .send({ qty: 1, reason: "x".repeat(255) })
        .expect(200);
    });

    it("receive returns 404 for an unknown SKU and records nothing", async () => {
      fake.product.findFirst.mockResolvedValue(null);
      await http().post("/api/products/Z-999/receive").send({ qty: 1 }).expect(404);
      expect(fake.stockMovement.create).not.toHaveBeenCalled();
    });

    it("receive maps a value out of range to 409", async () => {
      fake.product.findFirst.mockResolvedValue({ id: 7 });
      fake.product.update.mockRejectedValue(prismaError("P2020"));
      const res = await http().post("/api/products/A-100/receive").send({ qty: 1 }).expect(409);
      expect(res.body.message).toBe("The balance would be too large");
    });

    it("ship is one conditional update, then records the movement", async () => {
      fake.product.updateMany.mockResolvedValue({ count: 1 });
      fake.product.findFirst.mockResolvedValue({ id: 7, sku: "A-100", name: "Mug", qty: 3, ...AT });
      const res = await http().post("/api/products/A-100/ship").send({ qty: 2 }).expect(200);
      expect(res.body).toEqual({ sku: "A-100", name: "Mug", qty: 3, ...AT_JSON });
      expect(fake.product.updateMany.mock.calls[0][0]).toEqual({
        where: { sku: { equals: "A-100", mode: "insensitive" }, qty: { gte: 2 } },
        data: { qty: { decrement: 2 } },
      });
      expect(fake.stockMovement.create.mock.calls[0][0].data).toMatchObject({
        type: "SHIP",
        qty: 2,
        balanceAfter: 3,
        reason: null,
      });
    });

    it("ship returns 409 with the available quantity when stock is too low", async () => {
      fake.product.updateMany.mockResolvedValue({ count: 0 });
      fake.product.findFirst.mockResolvedValue({ id: 7, sku: "A-100", name: "Mug", qty: 2, ...AT });
      const res = await http().post("/api/products/A-100/ship").send({ qty: 5 }).expect(409);
      expect(res.body.message).toBe("Not enough stock: 2 available, 5 requested");
      expect(fake.stockMovement.create).not.toHaveBeenCalled();
    });

    it("ship returns 404 for an unknown SKU", async () => {
      fake.product.updateMany.mockResolvedValue({ count: 0 });
      fake.product.findFirst.mockResolvedValue(null);
      const res = await http().post("/api/products/Z-999/ship").send({ qty: 1 }).expect(404);
      expect(res.body.message).toBe("Product Z-999 not found");
    });

    it("escapes wildcards in the SKU path", async () => {
      fake.product.findFirst.mockResolvedValue(null);
      await http().post("/api/products/A-10_/receive").send({ qty: 1 }).expect(404);
      expect(fake.product.findFirst.mock.calls[0][0].where.sku.equals).toBe("A-10\\_");
    });
  });

  describe("GET /api/products/:sku/history", () => {
    it("returns 404 for an unknown SKU", async () => {
      fake.product.findFirst.mockResolvedValue(null);
      const res = await http().get("/api/products/Z-999/history").expect(404);
      expect(res.body.message).toBe("Product Z-999 not found");
    });

    it("maps movement rows to the API shape", async () => {
      fake.product.findFirst.mockResolvedValue({ id: 7 });
      fake.stockMovement.findMany.mockResolvedValue([
        {
          id: 9,
          productId: 7,
          type: "SHIP",
          qty: 2,
          balanceAfter: 3,
          reason: null,
          createdAt: new Date("2026-12-05T10:00:00Z"),
        },
      ]);
      fake.stockMovement.count.mockResolvedValue(1);
      const res = await http().get("/api/products/A-100/history").expect(200);
      expect(res.body).toEqual({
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
        total: 1,
      });
      expect(fake.stockMovement.findMany.mock.calls[0][0]).toMatchObject({
        where: { productId: 7 },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: 0,
        take: 20,
      });
    });
  });

  describe("OpenAPI", () => {
    it("serves the document with every route", async () => {
      const res = await http().get("/api/docs-json").expect(200);
      expect(Object.keys(res.body.paths).sort()).toEqual(
        [
          "/api/healthz",
          "/api/readyz",
          "/api/products",
          "/api/products/{sku}/history",
          "/api/products/{sku}/receive",
          "/api/products/{sku}/ship",
        ].sort(),
      );
    });
  });
});

describe("isUnavailable", () => {
  it.each(["P1001", "P1002", "P1008", "P1017", "P2024"])(
    "treats Prisma %s as an outage",
    (code) => {
      expect(isUnavailable(prismaError(code))).toBe(true);
    },
  );

  it.each(["ECONNREFUSED", "ETIMEDOUT", "ECONNRESET"])(
    "treats the socket code %s (dual-stack localhost) as an outage",
    (code) => {
      expect(isUnavailable(prismaError(code))).toBe(true);
    },
  );

  it("does not treat constraint errors or the app's own errors as an outage", () => {
    expect(isUnavailable(prismaError("P2002"))).toBe(false);
    expect(isUnavailable(prismaError("P2010", { kind: "DatabaseNotReachable" }))).toBe(true);
    expect(isUnavailable(prismaError("P2010", { originalCode: "08006" }))).toBe(true);
    expect(isUnavailable(prismaError("P2010", { originalCode: "23505" }))).toBe(false);
    expect(isUnavailable(prismaError("P2020"))).toBe(false);
    // A product whose SKU looks like a connection error must not become a 503.
    expect(isUnavailable(new NotFoundException("Product CONNECT-1 not found"))).toBe(false);
    expect(isUnavailable(new ConflictException("Connection terminated"))).toBe(false);
  });
});

describe("escapeLike", () => {
  it("escapes %, _ and backslash", () => {
    expect(escapeLike("a%b_c\\d")).toBe("a\\%b\\_c\\\\d");
  });
});

describe("data routes (database unreachable)", () => {
  let app: INestApplication;

  beforeAll(async () => {
    // Nothing listens on port 1, so every connection attempt fails.
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();
  });
  afterAll(() => app.close());

  it.each([
    ["get", "/api/products"],
    ["get", "/api/products/A-100/history"],
    ["post", "/api/products/A-100/receive"],
    ["post", "/api/products/A-100/ship"],
    ["post", "/api/products"],
  ] as const)("%s %s returns 503 without leaking the connection string", async (method, path) => {
    const body = path === "/api/products" ? { sku: "A-100", name: "Mug" } : { qty: 1 };
    const res = await request(app.getHttpServer())[method](path).send(body).expect(503);
    expect(res.body.message).toBe("database unavailable");
    expect(JSON.stringify(res.body)).not.toContain("s3cret");
  });
});
