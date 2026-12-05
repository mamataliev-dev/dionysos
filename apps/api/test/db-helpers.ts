import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { Client } from "pg";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/setup";

/** Set when the specs may run against a real, migrated PostgreSQL. They EMPTY the tables. */
export const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
export const describeDb = TEST_DATABASE_URL ? describe : describe.skip;

/**
 * Boots the real app against TEST_DATABASE_URL and empties the tables before each test.
 * Call inside a `describeDb` block. The spec files share the tables, so Jest runs with
 * maxWorkers: 1 (see package.json).
 */
export const useRealDatabase = () => {
  let app: INestApplication;
  let admin: Client;

  beforeAll(async () => {
    process.env.DATABASE_URL = TEST_DATABASE_URL;
    app = (
      await Test.createTestingModule({ imports: [AppModule] }).compile()
    ).createNestApplication({ logger: false });
    configureApp(app);
    await app.init();
    admin = new Client({ connectionString: TEST_DATABASE_URL });
    await admin.connect();
  });
  afterAll(async () => {
    await admin.end();
    await app.close();
  });
  beforeEach(() => admin.query("TRUNCATE products, stock_movements RESTART IDENTITY"));

  const http = () => request(app.getHttpServer());
  return {
    http,
    /** Direct database access for assertions and for setting up states the API cannot. */
    db: () => admin,
    create: (sku: string, name = "Widget", qty?: number) =>
      http().post("/api/products").send({ sku, name, qty }),
    receive: (sku: string, body: object) => http().post(`/api/products/${sku}/receive`).send(body),
    ship: (sku: string, body: object) => http().post(`/api/products/${sku}/ship`).send(body),
    qtyOf: async (sku: string) =>
      (
        await admin.query<{ qty: number }>(
          "SELECT qty FROM products WHERE lower(sku) = lower($1)",
          [sku],
        )
      ).rows[0]?.qty,
    count: async (table: "products" | "stock_movements") =>
      Number((await admin.query(`SELECT count(*) FROM ${table}`)).rows[0].count),
  };
};
