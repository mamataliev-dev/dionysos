import { describeDb, useRealDatabase } from "./db-helpers";

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

// Runs the real SQL for receive, write-off and history. Needs a migrated PostgreSQL and is
// skipped when TEST_DATABASE_URL is not set. It EMPTIES products and stock_movements.
describeDb("stock (real database)", () => {
  const { http, db, create, receive, ship, qtyOf, count } = useRealDatabase();

  it("receives stock, finds the product in any letter case, and records the movement", async () => {
    await create("A-100").expect(201);
    const res = await receive("a-100", { qty: 5, reason: "delivery" }).expect(200);
    expect(res.body).toEqual({
      sku: "A-100",
      name: "Widget",
      qty: 5,
      createdAt: expect.stringMatching(ISO),
      updatedAt: expect.stringMatching(ISO),
    });
    const { rows } = await db().query(
      "SELECT type, qty, balance_after, reason FROM stock_movements",
    );
    expect(rows).toEqual([{ type: "RECEIVE", qty: 5, balance_after: 5, reason: "delivery" }]);
  });

  it("writes off stock and records the movement", async () => {
    await create("A-100").expect(201);
    await receive("A-100", { qty: 5 }).expect(200);
    const res = await ship("A-100", { qty: 2, reason: "damaged" }).expect(200);
    expect(res.body.qty).toBe(3);
    const { rows } = await db().query(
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
    expect((await db().query("SELECT count(*) FROM stock_movements")).rows[0].count).toBe("1");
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
    const { rows } = await db().query("SELECT count(*) FROM stock_movements WHERE type = 'SHIP'");
    expect(rows[0].count).toBe("5");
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

  describe("rejected requests change nothing", () => {
    const bad: [string, object][] = [
      ["a qty of 0", { qty: 0 }],
      ["a negative qty", { qty: -1 }],
      ["a fractional qty", { qty: 1.5 }],
      ["a qty sent as a string", { qty: "2" }],
      ["a qty above the 32-bit limit", { qty: 2 ** 31 }],
      ["a missing qty", {}],
      ["a reason of 256 characters", { qty: 1, reason: "x".repeat(256) }],
      ["a reason that is not text", { qty: 1, reason: 5 }],
    ];

    it.each(bad)("receive rejects %s with 400", async (_label, body) => {
      await create("A-100").expect(201);
      await receive("A-100", { qty: 4 }).expect(200);
      await receive("A-100", body).expect(400);
      expect(await qtyOf("A-100")).toBe(4);
      expect(await count("stock_movements")).toBe(1);
    });

    it.each(bad)("ship rejects %s with 400", async (_label, body) => {
      await create("A-100").expect(201);
      await receive("A-100", { qty: 4 }).expect(200);
      await ship("A-100", body).expect(400);
      expect(await qtyOf("A-100")).toBe(4);
      expect(await count("stock_movements")).toBe(1);
    });

    it("validates the body before looking up the SKU, so a bad qty on an unknown SKU is 400", async () => {
      await receive("Z-999", { qty: 0 }).expect(400);
      await ship("Z-999", { qty: 0 }).expect(400);
    });

    it("accepts a reason of exactly 255 characters and stores it whole", async () => {
      await create("A-100").expect(201);
      await receive("A-100", { qty: 1, reason: "x".repeat(255) }).expect(200);
      const { rows } = await db().query("SELECT reason FROM stock_movements");
      expect(rows[0].reason).toHaveLength(255);
    });
  });

  describe("concurrency", () => {
    it("never oversells when write-offs of several sizes race for the same stock", async () => {
      await create("A-100").expect(201);
      await receive("A-100", { qty: 10 }).expect(200);
      const sizes = [3, 3, 3, 3, 2, 2, 2, 1, 1, 1];
      const results = await Promise.all(sizes.map((qty) => ship("A-100", { qty })));
      const shipped = results.reduce(
        (sum, r, i) => (r.status === 200 ? sum + (sizes[i] ?? 0) : sum),
        0,
      );
      expect(results.every((r) => r.status === 200 || r.status === 409)).toBe(true);
      expect(shipped).toBeLessThanOrEqual(10);
      expect(await qtyOf("A-100")).toBe(10 - shipped);
      const { rows } = await db().query(
        "SELECT count(*) AS n, coalesce(sum(qty), 0) AS total FROM stock_movements WHERE type = 'SHIP'",
      );
      expect(Number(rows[0].n)).toBe(results.filter((r) => r.status === 200).length);
      expect(Number(rows[0].total)).toBe(shipped);
    });

    it("keeps the balance equal to the sum of the successful operations when receives and write-offs race", async () => {
      await create("A-100").expect(201);
      await receive("A-100", { qty: 5 }).expect(200);
      const ops = [
        ...Array.from({ length: 8 }, () => ({ kind: "receive", qty: 2 })),
        ...Array.from({ length: 12 }, () => ({ kind: "ship", qty: 3 })),
      ];
      const results = await Promise.all(
        ops.map((op) =>
          op.kind === "receive"
            ? receive("A-100", { qty: op.qty })
            : ship("A-100", { qty: op.qty }),
        ),
      );
      expect(results.every((r) => r.status === 200 || r.status === 409)).toBe(true);
      const net = ops.reduce((sum, op, i) => {
        if (results[i]?.status !== 200) return sum;
        return op.kind === "receive" ? sum + op.qty : sum - op.qty;
      }, 5);
      expect(net).toBeGreaterThanOrEqual(0);
      expect(await qtyOf("A-100")).toBe(net);
      // Every receive succeeds, so only write-offs can be rejected.
      expect(results.slice(0, 8).every((r) => r.status === 200)).toBe(true);
      // The recorded balances replay to the same final balance, one step at a time.
      const { rows } = await db().query(
        "SELECT type, qty, balance_after FROM stock_movements ORDER BY id",
      );
      expect(rows).toHaveLength(1 + results.filter((r) => r.status === 200).length);
      expect(rows.at(-1)?.balance_after).toBe(net);
      expect(rows.every((r) => r.balance_after >= 0)).toBe(true);
    });
  });

  it("orders movements with the same timestamp by id, newest first", async () => {
    await create("A-100").expect(201);
    const { rows } = await db().query("SELECT id FROM products");
    await db().query(
      `INSERT INTO stock_movements (product_id, type, qty, balance_after, created_at)
       VALUES ($1, 'RECEIVE', 1, 1, '2026-01-01T00:00:00Z'),
              ($1, 'RECEIVE', 1, 2, '2026-01-01T00:00:00Z'),
              ($1, 'RECEIVE', 1, 3, '2026-01-01T00:00:00Z')`,
      [rows[0].id],
    );
    const res = await http().get("/api/products/A-100/history").expect(200);
    expect(res.body.items.map((m: { balanceAfter: number }) => m.balanceAfter)).toEqual([3, 2, 1]);
  });

  it("returns an empty history with total 0 for a product without movements", async () => {
    await create("A-100").expect(201);
    const res = await http().get("/api/products/A-100/history").expect(200);
    expect(res.body).toEqual({ items: [], total: 0 });
  });
});
