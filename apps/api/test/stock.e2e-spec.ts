import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { Client } from "pg";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/setup";

// Runs the real SQL. It needs a PostgreSQL database that already has the
// migrations applied, and is skipped when TEST_DATABASE_URL is not set. It
// EMPTIES the products and stock_movements tables, so use a throwaway database.
const url = process.env.TEST_DATABASE_URL;
const describeDb = url ? describe : describe.skip;

describeDb("products and stock (real database)", () => {
  let app: INestApplication;
  let admin: Client;
  const http = () => request(app.getHttpServer());
  const create = (sku: string, name = "Widget") => http().post("/api/products").send({ sku, name });
  const receive = (sku: string, body: object) =>
    http().post(`/api/products/${sku}/receive`).send(body);
  const ship = (sku: string, body: object) => http().post(`/api/products/${sku}/ship`).send(body);
  const qtyOf = async (sku: string) =>
    (
      await admin.query<{ qty: number }>("SELECT qty FROM products WHERE lower(sku) = lower($1)", [
        sku,
      ])
    ).rows[0]?.qty;

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    app = (
      await Test.createTestingModule({ imports: [AppModule] }).compile()
    ).createNestApplication({
      logger: false,
    });
    configureApp(app);
    await app.init();
    admin = new Client({ connectionString: url });
    await admin.connect();
  });
  afterAll(async () => {
    await admin.end();
    await app.close();
  });
  beforeEach(() => admin.query("TRUNCATE products, stock_movements RESTART IDENTITY"));

  it("creates a product with balance 0", async () => {
    const res = await create("A-100", "White mug").expect(201);
    expect(res.body).toEqual({ sku: "A-100", name: "White mug", qty: 0 });
  });

  it("rejects a duplicate SKU in any letter case with 409", async () => {
    await create("A-100").expect(201);
    const res = await create("a-100").expect(409);
    expect(res.body.statusCode).toBe(409);
    expect((await admin.query("SELECT count(*) FROM products")).rows[0].count).toBe("1");
  });

  it("receives stock, finds the product in any letter case, and records the movement", async () => {
    await create("A-100").expect(201);
    const res = await receive("a-100", { qty: 5, reason: "delivery" }).expect(200);
    expect(res.body).toEqual({ sku: "A-100", name: "Widget", qty: 5 });
    const { rows } = await admin.query(
      "SELECT type, qty, balance_after, reason FROM stock_movements",
    );
    expect(rows).toEqual([{ type: "RECEIVE", qty: 5, balance_after: 5, reason: "delivery" }]);
  });

  it("writes off stock and records the movement", async () => {
    await create("A-100").expect(201);
    await receive("A-100", { qty: 5 }).expect(200);
    const res = await ship("A-100", { qty: 2, reason: "damaged" }).expect(200);
    expect(res.body.qty).toBe(3);
    const { rows } = await admin.query(
      "SELECT type, balance_after, reason FROM stock_movements ORDER BY id",
    );
    expect(rows).toEqual([
      { type: "RECEIVE", balance_after: 5, reason: null },
      { type: "SHIP", balance_after: 3, reason: "damaged" },
    ]);
  });

  it("rejects a write-off below zero with 409 and changes nothing", async () => {
    await create("A-100").expect(201);
    await receive("A-100", { qty: 2 }).expect(200);
    const res = await ship("A-100", { qty: 3 }).expect(409);
    expect(res.body.message).toBe("Not enough stock: 2 available, 3 requested");
    expect(await qtyOf("A-100")).toBe(2);
    expect((await admin.query("SELECT count(*) FROM stock_movements")).rows[0].count).toBe("1");
  });

  it("allows writing off exactly the whole balance", async () => {
    await create("A-100").expect(201);
    await receive("A-100", { qty: 2 }).expect(200);
    await ship("A-100", { qty: 2 }).expect(200);
    expect(await qtyOf("A-100")).toBe(0);
  });

  it("returns 404 for an unknown SKU on receive, ship and history", async () => {
    await receive("Z-999", { qty: 1 }).expect(404);
    await ship("Z-999", { qty: 1 }).expect(404);
    await http().get("/api/products/Z-999/history").expect(404);
  });

  it("treats % and _ in a SKU path literally, so it never touches another product", async () => {
    await create("A-100").expect(201);
    await create("A-101").expect(201);
    await receive("A-100", { qty: 3 }).expect(200);
    for (const sku of ["A-10_", "A-1%", "%"]) {
      const path = `/api/products/${encodeURIComponent(sku)}`;
      await http().post(`${path}/receive`).send({ qty: 1 }).expect(404);
      await http().post(`${path}/ship`).send({ qty: 1 }).expect(404);
      await http().get(`${path}/history`).expect(404);
    }
    expect(await qtyOf("A-100")).toBe(3);
    expect(await qtyOf("A-101")).toBe(0);
  });

  it("refuses a receive that would overflow the balance with 409", async () => {
    await create("A-100").expect(201);
    await receive("A-100", { qty: 2147483647 }).expect(200);
    await receive("A-100", { qty: 1 }).expect(409);
    expect(await qtyOf("A-100")).toBe(2147483647);
  });

  it("never lets concurrent write-offs push the balance below zero", async () => {
    await create("A-100").expect(201);
    await receive("A-100", { qty: 5 }).expect(200);
    const results = await Promise.all(Array.from({ length: 12 }, () => ship("A-100", { qty: 1 })));
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(5);
    expect(statuses.filter((s) => s === 409)).toHaveLength(7);
    expect(await qtyOf("A-100")).toBe(0);
    const { rows } = await admin.query("SELECT count(*) FROM stock_movements WHERE type = 'SHIP'");
    expect(rows[0].count).toBe("5");
  });

  it("lists products with a total, paginated, sorted by SKU", async () => {
    for (const sku of ["B-200", "A-100", "c-300"]) await create(sku).expect(201);
    const first = await http().get("/api/products").query({ pageSize: 2 }).expect(200);
    expect(first.body.items.map((p: { sku: string }) => p.sku)).toEqual(["A-100", "B-200"]);
    expect(first.body.total).toBe(3);
    const second = await http().get("/api/products").query({ pageSize: 2, page: 2 }).expect(200);
    expect(second.body.items.map((p: { sku: string }) => p.sku)).toEqual(["c-300"]);
    await http().get("/api/products").query({ pageSize: 101 }).expect(400);
  });

  it("searches SKU or name ignoring case, and treats % and _ literally", async () => {
    await create("A-100", "White Mug").expect(201);
    await create("B-200", "Shirt 50% off").expect(201);
    await create("C-300", "Shirt 50x off").expect(201);
    const names = async (search: string) =>
      (await http().get("/api/products").query({ search }).expect(200)).body;
    expect((await names("mug")).items.map((p: { sku: string }) => p.sku)).toEqual(["A-100"]);
    expect((await names("b-2")).items.map((p: { sku: string }) => p.sku)).toEqual(["B-200"]);
    expect((await names("50%")).items.map((p: { sku: string }) => p.sku)).toEqual(["B-200"]);
    expect((await names("_")).total).toBe(0);
    expect((await names("shirt")).total).toBe(2);
  });

  it("returns history newest first, paginated, with reasons", async () => {
    await create("A-100").expect(201);
    await receive("A-100", { qty: 10, reason: "first" }).expect(200);
    await ship("A-100", { qty: 3 }).expect(200);
    await receive("A-100", { qty: 1, reason: "third" }).expect(200);
    const res = await http().get("/api/products/a-100/history").query({ pageSize: 2 }).expect(200);
    expect(res.body.total).toBe(3);
    expect(res.body.items).toMatchObject([
      { type: "RECEIVE", qty: 1, balanceAfter: 8, reason: "third" },
      { type: "SHIP", qty: 3, balanceAfter: 7, reason: null },
    ]);
    expect(typeof res.body.items[0].createdAt).toBe("string");
    const page2 = await http()
      .get("/api/products/A-100/history")
      .query({ pageSize: 2, page: 2 })
      .expect(200);
    expect(page2.body.items).toMatchObject([
      { type: "RECEIVE", qty: 10, balanceAfter: 10, reason: "first" },
    ]);
  });
});
