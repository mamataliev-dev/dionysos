import { describeDb, useRealDatabase } from "./db-helpers";

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

// Runs the real SQL for the products routes. Needs a migrated PostgreSQL and is skipped
// when TEST_DATABASE_URL is not set. It EMPTIES products and stock_movements.
describeDb("products (real database)", () => {
  const { http, create, receive, ship, count } = useRealDatabase();
  const skus = (body: { items: { sku: string }[] }) => body.items.map((p) => p.sku);

  it("creates a product with balance 0", async () => {
    const res = await create("A-100", "White mug").expect(201);
    expect(res.body).toEqual({
      sku: "A-100",
      name: "White mug",
      qty: 0,
      createdAt: expect.stringMatching(ISO),
      updatedAt: expect.stringMatching(ISO),
    });
  });

  it("creates a product with opening stock and one RECEIVE movement", async () => {
    const res = await create("A-100", "White mug", 7).expect(201);
    expect(res.body.qty).toBe(7);
    const history = await http().get("/api/products/A-100/history").expect(200);
    expect(history.body.items).toEqual([
      expect.objectContaining({
        type: "RECEIVE",
        qty: 7,
        balanceAfter: 7,
        reason: "Initial stock",
      }),
    ]);
  });

  it("writes no movement for an opening quantity of 0", async () => {
    await create("A-100", "White mug", 0).expect(201);
    expect(await count("stock_movements")).toBe(0);
  });

  it.each([-1, 2.5, 2147483648])("rejects an opening quantity of %s with 400", async (qty) => {
    await create("A-100", "x", qty).expect(400);
    expect(await count("products")).toBe(0);
  });

  it("rejects a duplicate SKU in any letter case with 409", async () => {
    await create("A-100").expect(201);
    const res = await create("a-100").expect(409);
    expect(res.body.statusCode).toBe(409);
    expect(await count("products")).toBe(1);
  });

  it("creates only one product when the same SKU is posted at once in different letter case", async () => {
    const results = await Promise.all(
      ["A-100", "a-100", "A-100", "a-100", "A-100", "a-100"].map((sku) => create(sku)),
    );
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(5);
    expect(await count("products")).toBe(1);
  });

  it.each([
    ["no dash", { sku: "A100", name: "x" }],
    ["no digits", { sku: "A-", name: "x" }],
    ["no letters", { sku: "-100", name: "x" }],
    ["a digit in the letters", { sku: "A1-100", name: "x" }],
    ["a space", { sku: "A -100", name: "x" }],
    ["longer than 20 characters", { sku: `A-${"1".repeat(19)}`, name: "x" }],
    ["a missing name", { sku: "A-100" }],
    ["a blank name", { sku: "A-100", name: "   " }],
    ["a missing sku", { name: "x" }],
  ])("rejects %s with 400 and creates nothing", async (_label, body) => {
    await http().post("/api/products").send(body).expect(400);
    expect(await count("products")).toBe(0);
  });

  it("accepts a SKU of exactly 20 characters", async () => {
    await create(`A-${"1".repeat(18)}`).expect(201);
  });

  it("lists products with a total, paginated, sorted by SKU", async () => {
    for (const sku of ["B-200", "A-100", "c-300"]) await create(sku).expect(201);
    const first = await http().get("/api/products").query({ pageSize: 2 }).expect(200);
    expect(skus(first.body)).toEqual(["A-100", "B-200"]);
    expect(first.body.total).toBe(3);
    const second = await http().get("/api/products").query({ pageSize: 2, page: 2 }).expect(200);
    expect(skus(second.body)).toEqual(["c-300"]);
    const beyond = await http().get("/api/products").query({ pageSize: 2, page: 9 }).expect(200);
    expect(beyond.body).toEqual({ items: [], total: 3 });
  });

  it("sorts by name, stock and dates in both directions, across pages", async () => {
    await create("A-1", "Cup").expect(201);
    await create("A-2", "Apple").expect(201);
    await create("A-3", "Bowl").expect(201);
    await receive("A-3", { qty: 5 }).expect(200);
    await receive("A-1", { qty: 2 }).expect(200);
    const sorted = async (query: object) =>
      skus((await http().get("/api/products").query(query).expect(200)).body);
    expect(await sorted({ sort: "name" })).toEqual(["A-2", "A-3", "A-1"]);
    expect(await sorted({ sort: "name", dir: "desc" })).toEqual(["A-1", "A-3", "A-2"]);
    expect(await sorted({ sort: "qty", dir: "desc" })).toEqual(["A-3", "A-1", "A-2"]);
    expect(await sorted({ sort: "qty" })).toEqual(["A-2", "A-1", "A-3"]);
    expect(await sorted({ sort: "createdAt", dir: "desc" })).toEqual(["A-3", "A-2", "A-1"]);
    expect(await sorted({ sort: "updatedAt", dir: "desc" })).toEqual(["A-1", "A-3", "A-2"]);
    expect(await sorted({ sort: "name", dir: "desc", pageSize: 2, page: 2 })).toEqual(["A-2"]);
  });

  it("rejects a page size over 100 and a bad page", async () => {
    await http().get("/api/products").query({ pageSize: 101 }).expect(400);
    await http().get("/api/products").query({ pageSize: 0 }).expect(400);
    await http().get("/api/products").query({ page: 0 }).expect(400);
  });

  it("returns balances in the list", async () => {
    await create("A-100").expect(201);
    await create("B-200").expect(201);
    await receive("A-100", { qty: 5 }).expect(200);
    await ship("A-100", { qty: 2 }).expect(200);
    const res = await http().get("/api/products").expect(200);
    expect(res.body.items).toEqual([
      {
        sku: "A-100",
        name: "Widget",
        qty: 3,
        createdAt: expect.stringMatching(ISO),
        updatedAt: expect.stringMatching(ISO),
      },
      {
        sku: "B-200",
        name: "Widget",
        qty: 0,
        createdAt: expect.stringMatching(ISO),
        updatedAt: expect.stringMatching(ISO),
      },
    ]);
  });

  it("searches SKU or name ignoring case, and treats % and _ literally", async () => {
    await create("A-100", "White Mug").expect(201);
    await create("B-200", "Shirt 50% off").expect(201);
    await create("C-300", "Shirt 50x off").expect(201);
    const search = async (term: string) =>
      (await http().get("/api/products").query({ search: term }).expect(200)).body;
    expect(skus(await search("mug"))).toEqual(["A-100"]);
    expect(skus(await search("b-2"))).toEqual(["B-200"]);
    expect(skus(await search("50%"))).toEqual(["B-200"]);
    expect((await search("_")).total).toBe(0);
    expect((await search("shirt")).total).toBe(2);
  });

  it("searches Cyrillic names ignoring case, so a partial or capitalised term still matches", async () => {
    await create("A-100", "Кружка белая").expect(201);
    await create("A-101", "Чайник").expect(201);
    const search = async (term: string) =>
      (await http().get("/api/products").query({ search: term }).expect(200)).body;
    expect(skus(await search("круж"))).toEqual(["A-100"]);
    expect(skus(await search("КРУЖ"))).toEqual(["A-100"]);
    expect(skus(await search("чайн"))).toEqual(["A-101"]);
    expect((await search("xyz")).total).toBe(0);
  });

  it("paginates search results and counts only the matches", async () => {
    for (const sku of ["A-1", "A-2", "A-3", "B-1"]) await create(sku, "Bolt").expect(201);
    const res = await http()
      .get("/api/products")
      .query({ search: "a-", pageSize: 2, page: 2 })
      .expect(200);
    expect(skus(res.body)).toEqual(["A-3"]);
    expect(res.body.total).toBe(3);
  });
});
