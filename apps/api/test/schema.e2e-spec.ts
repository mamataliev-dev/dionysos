import { Client } from "pg";

// Checks the constraints in the real migration SQL. It needs a PostgreSQL
// database that already has the migrations applied (`pnpm --filter
// @dionysos/api db:migrate`) and is skipped when TEST_DATABASE_URL is not set,
// so `pnpm test` still works without a database. CI sets it in Phase 9.
const url = process.env.TEST_DATABASE_URL;
const describeDb = url ? describe : describe.skip;

describeDb("database schema", () => {
  let client: Client;

  beforeAll(async () => {
    client = new Client({ connectionString: url });
    await client.connect();
  });

  afterAll(async () => {
    await client.end();
  });

  // Every test runs in a transaction that is rolled back, so nothing is left behind.
  // The tables are emptied inside it first, so rows already in the database cannot
  // cause false failures (the TRUNCATE is rolled back too).
  beforeEach(async () => {
    await client.query("BEGIN");
    await client.query("TRUNCATE products, stock_movements RESTART IDENTITY");
  });
  afterEach(() => client.query("ROLLBACK"));

  // Resolves to the new product's id.
  const insertProduct = async (sku: string, name = "Widget", qty = 0): Promise<number> => {
    const { rows } = await client.query<{ id: number }>(
      "INSERT INTO products (sku, name, qty) VALUES ($1, $2, $3) RETURNING id",
      [sku, name, qty],
    );
    if (!rows[0]) throw new Error("insert returned no row");
    return rows[0].id;
  };

  // A failed statement aborts the transaction, so each rejection uses a savepoint.
  const rejects = async (
    run: () => Promise<unknown>,
    expected: { constraint?: string; code?: string },
  ) => {
    await client.query("SAVEPOINT attempt");
    await expect(run()).rejects.toMatchObject(expected);
    await client.query("ROLLBACK TO SAVEPOINT attempt");
  };

  it("creates a product with balance 0 by default", async () => {
    const { rows } = await client.query<{ qty: number }>(
      "INSERT INTO products (sku, name) VALUES ('A-100', 'Widget') RETURNING qty",
    );
    expect(rows[0]?.qty).toBe(0);
  });

  it("keeps the SKU as entered but treats SKUs case-insensitively", async () => {
    const { rows } = await client.query<{ sku: string }>(
      "INSERT INTO products (sku, name) VALUES ('Ab-100', 'Widget') RETURNING sku",
    );
    expect(rows[0]?.sku).toBe("Ab-100");
    await rejects(() => insertProduct("aB-100"), { constraint: "products_sku_lower_key" });
  });

  it("rejects a negative balance", async () => {
    await rejects(() => insertProduct("A-100", "Widget", -1), {
      constraint: "products_qty_non_negative",
    });
    await insertProduct("B-200", "Gadget", 1);
    await rejects(
      () => client.query("UPDATE products SET qty = qty - 2 WHERE lower(sku) = 'b-200'"),
      {
        constraint: "products_qty_non_negative",
      },
    );
  });

  it("rejects a SKU in the wrong format and a blank name", async () => {
    for (const sku of ["A100", "100-A", "A-", "-100", "A-1 0", "A--1"]) {
      await rejects(() => insertProduct(sku), { constraint: "products_sku_format" });
    }
    for (const name of ["   ", "\t", "\n", " \t\r\n "]) {
      await rejects(() => insertProduct("A-100", name), { constraint: "products_name_not_blank" });
    }
  });

  it("rejects a SKU longer than 20 characters", async () => {
    // 22001 = string_data_right_truncation, from VARCHAR(20).
    await rejects(() => insertProduct(`A-${"1".repeat(19)}`), { code: "22001" });
  });

  it("records movements and rejects invalid ones", async () => {
    const productId = await insertProduct("A-100", "Widget", 5);
    const insertMovement = (
      type: string,
      qty: number,
      balanceAfter: number,
      reason: string | null,
    ) =>
      client.query(
        `INSERT INTO stock_movements (product_id, type, qty, balance_after, reason)
         VALUES ($1, $2, $3, $4, $5)`,
        [productId, type, qty, balanceAfter, reason],
      );

    await insertMovement("RECEIVE", 5, 5, null);
    await insertMovement("SHIP", 2, 3, "damaged in transit");

    await rejects(() => insertMovement("RECEIVE", 0, 5, null), {
      constraint: "stock_movements_qty_positive",
    });
    await rejects(() => insertMovement("SHIP", 1, -1, null), {
      constraint: "stock_movements_balance_after_non_negative",
    });
    // 22P02 = invalid_text_representation, for a value outside the enum.
    await rejects(() => insertMovement("MOVE", 1, 1, null), { code: "22P02" });
    await rejects(() => insertMovement("RECEIVE", 1, 1, "x".repeat(256)), { code: "22001" });
  });

  it("does not allow deleting a product that has movements", async () => {
    const productId = await insertProduct("A-100", "Widget", 1);
    await client.query(
      "INSERT INTO stock_movements (product_id, type, qty, balance_after) VALUES ($1, 'RECEIVE', 1, 1)",
      [productId],
    );
    await rejects(() => client.query("DELETE FROM products WHERE id = $1", [productId]), {
      constraint: "stock_movements_product_id_fkey",
    });
  });
});
