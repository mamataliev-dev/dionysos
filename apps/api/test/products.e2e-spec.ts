import {
  ConflictException,
  INestApplication,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { DatabaseService } from "../src/database/database.service";
import { configureApp } from "../src/setup";
import { escapeLike } from "../src/products/products.service";

// Database faked: these tests check routes, validation and error bodies only.
// SQL is checked in stock.e2e-spec.ts against a real database.
process.env.DATABASE_URL = "postgresql://user:s3cret@127.0.0.1:1/db";

describe("products and stock routes (database faked)", () => {
  let app: INestApplication;
  const query = jest.fn();
  const transaction = jest.fn();
  const http = () => request(app.getHttpServer());

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(DatabaseService)
      .useValue({ query, transaction, onModuleDestroy: async () => undefined })
      .compile();
    app = moduleRef.createNestApplication({ logger: false });
    configureApp(app);
    await app.init();
  });
  afterAll(() => app.close());
  beforeEach(() => {
    query.mockReset();
    transaction.mockReset();
  });

  describe("POST /api/products", () => {
    it("creates a product and returns 201", async () => {
      query.mockResolvedValue({ rows: [{ sku: "A-100", name: "Mug", qty: 0 }] });
      const res = await http()
        .post("/api/products")
        .send({ sku: "A-100", name: "  Mug " })
        .expect(201);
      expect(res.body).toEqual({ sku: "A-100", name: "Mug", qty: 0 });
      expect(query.mock.calls[0][1]).toEqual(["A-100", "Mug"]);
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
      expect(query).not.toHaveBeenCalled();
    });

    it("returns 409 when the unique index rejects the SKU", async () => {
      query.mockRejectedValue(
        Object.assign(new Error("duplicate"), {
          code: "23505",
          constraint: "products_sku_lower_key",
        }),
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
      query.mockRejectedValue(new ServiceUnavailableException("database unavailable"));
      const res = await http()
        .post("/api/products")
        .send({ sku: "A-100", name: "Mug" })
        .expect(503);
      expect(res.body.message).toBe("database unavailable");
    });
  });

  describe("GET /api/products", () => {
    it("returns a page with defaults and the total", async () => {
      query.mockResolvedValueOnce({
        rows: [{ total: "41", id: 1, sku: "A-100", name: "Mug", qty: 3 }],
      });
      const res = await http().get("/api/products").expect(200);
      expect(res.body).toEqual({ items: [{ sku: "A-100", name: "Mug", qty: 3 }], total: 41 });
      expect(query.mock.calls[0][1]).toEqual([null, 20, 0]);
    });

    it("passes search, page and pageSize on, escaping LIKE wildcards", async () => {
      query.mockResolvedValueOnce({ rows: [{ total: "0", id: null, sku: null }] });
      await http()
        .get("/api/products")
        .query({ search: "50%_x", page: 3, pageSize: 10 })
        .expect(200);
      expect(query.mock.calls[0][1]).toEqual(["%50\\%\\_x%", 10, 20]);
    });

    it("treats a blank search as no filter and keeps the total past the last page", async () => {
      query.mockResolvedValueOnce({ rows: [{ total: "5", id: null, sku: null }] });
      const res = await http().get("/api/products").query({ search: "  ", page: 9 }).expect(200);
      expect(res.body).toEqual({ items: [], total: 5 });
      expect(query.mock.calls[0][1]).toEqual([null, 20, 160]);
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
      expect(query).not.toHaveBeenCalled();
    });
  });

  describe("receive and ship validation", () => {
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
      expect(transaction).not.toHaveBeenCalled();
    });

    it("accepts a reason of exactly 255 characters", async () => {
      transaction.mockResolvedValue({ sku: "A-100", name: "Mug", qty: 1 });
      await http()
        .post("/api/products/A-100/receive")
        .send({ qty: 1, reason: "x".repeat(255) })
        .expect(200);
    });

    it("maps a 409 from the service to the common error body", async () => {
      transaction.mockRejectedValue(
        new ConflictException("Not enough stock: 2 available, 5 requested"),
      );
      const res = await http().post("/api/products/A-100/ship").send({ qty: 5 }).expect(409);
      expect(res.body.message).toBe("Not enough stock: 2 available, 5 requested");
    });
  });

  describe("GET /api/products/:sku/history", () => {
    it("returns 404 for an unknown SKU", async () => {
      query.mockResolvedValue({ rows: [] });
      const res = await http().get("/api/products/Z-999/history").expect(404);
      expect(res.body.message).toBe("Product Z-999 not found");
    });

    it("maps movement rows to the API shape", async () => {
      query.mockResolvedValueOnce({ rows: [{ id: 7 }] }).mockResolvedValueOnce({
        rows: [
          {
            total: "1",
            id: 9,
            type: "SHIP",
            qty: 2,
            balance_after: 3,
            reason: null,
            created_at: new Date("2026-12-05T10:00:00Z"),
          },
        ],
      });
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

describe("DatabaseService.transaction", () => {
  it("rethrows the app's own errors even when the message looks like an outage", async () => {
    const service = new DatabaseService({
      databaseUrl: "postgresql://u:p@127.0.0.1:1/db",
      port: 0,
      nodeEnv: "test",
      docsEnabled: false,
    });
    const client = { query: jest.fn().mockResolvedValue({}), release: jest.fn() };
    (service as unknown as { pool: unknown }).pool = {
      connect: async () => client,
      end: async () => undefined,
    };
    await expect(
      service.transaction(async () => {
        throw new NotFoundException("Product CONNECT-1 not found");
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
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
