import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test-utils";
import { ApiError } from "./errors";
import { createProduct, listMovements, listProducts } from "./products";

afterEach(() => vi.unstubAllGlobals());

describe("createProduct", () => {
  it("posts the product as JSON and returns the created one", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(
        {
          sku: "B-200",
          name: "Чайник",
          qty: 0,
          createdAt: "2026-12-05T10:00:00.000Z",
          updatedAt: "2026-12-06T09:30:00.000Z",
        },
        201,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const product = await createProduct({ sku: "B-200", name: "Чайник" });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/products");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ sku: "B-200", name: "Чайник" });
    expect(product).toEqual({
      sku: "B-200",
      name: "Чайник",
      qty: 0,
      createdAt: "2026-12-05T10:00:00.000Z",
      updatedAt: "2026-12-06T09:30:00.000Z",
    });
  });

  it("keeps the status and message of a duplicate SKU", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse(
            { statusCode: 409, message: "A product with SKU a-100 already exists" },
            409,
          ),
        ),
    );
    await expect(createProduct({ sku: "a-100", name: "x" })).rejects.toMatchObject({
      kind: "rejected",
      status: 409,
      message: "A product with SKU a-100 already exists",
    });
  });
});

describe("listProducts", () => {
  it("asks for the page and size and returns the parsed page", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        items: [
          {
            sku: "A-100",
            name: "Кружка белая",
            qty: 24,
            createdAt: "2026-12-05T10:00:00.000Z",
            updatedAt: "2026-12-06T09:30:00.000Z",
          },
        ],
        total: 31,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const page = await listProducts({ page: 2, pageSize: 10 });

    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/products?page=2&pageSize=10");
    expect(page).toEqual({
      items: [
        {
          sku: "A-100",
          name: "Кружка белая",
          qty: 24,
          createdAt: "2026-12-05T10:00:00.000Z",
          updatedAt: "2026-12-06T09:30:00.000Z",
        },
      ],
      total: 31,
    });
  });

  it("sends the search term, encoded, and leaves it out when empty", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({ items: [], total: 0 }));
    vi.stubGlobal("fetch", fetchMock);

    await listProducts({ page: 1, pageSize: 10, search: "кружка" });
    await listProducts({ page: 1, pageSize: 10, search: "" });

    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "/api/products?page=1&pageSize=10&search=%D0%BA%D1%80%D1%83%D0%B6%D0%BA%D0%B0",
    );
    expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/products?page=1&pageSize=10");
  });

  it("sends the sort, and leaves it out for the default order", async () => {
    const fetchMock = vi.fn().mockImplementation(async () => jsonResponse({ items: [], total: 0 }));
    vi.stubGlobal("fetch", fetchMock);

    await listProducts({ page: 1, pageSize: 7, sort: "name", dir: "asc" });
    await listProducts({ page: 1, pageSize: 7, sort: "sku", dir: "desc" });
    await listProducts({ page: 1, pageSize: 7, sort: "sku", dir: "asc" });

    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/products?page=1&pageSize=7&sort=name&dir=asc");
    expect(fetchMock.mock.calls[1]?.[0]).toBe("/api/products?page=1&pageSize=7&sort=sku&dir=desc");
    expect(fetchMock.mock.calls[2]?.[0]).toBe("/api/products?page=1&pageSize=7");
  });

  it("maps a 503 to the server-down error", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(jsonResponse({ statusCode: 503, message: "database unavailable" }, 503)),
    );
    await expect(listProducts({ page: 1, pageSize: 10 })).rejects.toMatchObject({
      constructor: ApiError,
      kind: "unavailable",
    });
  });

  it("rejects a body that is not a page", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ items: "nope" })));
    await expect(listProducts({ page: 1, pageSize: 10 })).rejects.toMatchObject({
      kind: "unexpected",
    });
  });
});

describe("listMovements", () => {
  it("asks for a page of the encoded SKU's history and parses the movements", async () => {
    const movement = {
      id: 7,
      type: "SHIP",
      qty: 3,
      balanceAfter: 12,
      reason: null,
      createdAt: "2026-12-04T14:32:00.000Z",
    };
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ items: [movement], total: 1 }));
    vi.stubGlobal("fetch", fetchMock);

    const page = await listMovements("A 100", { page: 2, pageSize: 10 });

    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/products/A%20100/history?page=2&pageSize=10");
    expect(page).toEqual({ items: [movement], total: 1 });
  });

  it("rejects a movement of an unknown type", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          items: [{ id: 1, type: "MOVE", qty: 1, balanceAfter: 1, reason: null, createdAt: "x" }],
          total: 1,
        }),
      ),
    );
    await expect(listMovements("A-100", { page: 1, pageSize: 10 })).rejects.toBeInstanceOf(
      ApiError,
    );
  });
});
