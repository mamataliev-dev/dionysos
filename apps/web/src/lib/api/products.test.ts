import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test-utils";
import { ApiError } from "./errors";
import { listProducts } from "./products";

afterEach(() => vi.unstubAllGlobals());

describe("listProducts", () => {
  it("asks for the page and size and returns the parsed page", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        jsonResponse({ items: [{ sku: "A-100", name: "Кружка белая", qty: 24 }], total: 31 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const page = await listProducts({ page: 2, pageSize: 10 });

    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/products?page=2&pageSize=10");
    expect(page).toEqual({ items: [{ sku: "A-100", name: "Кружка белая", qty: 24 }], total: 31 });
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
