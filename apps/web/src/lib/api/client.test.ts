import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, SERVER_DOWN_MESSAGE, UNEXPECTED_MESSAGE } from "./errors";
import { buildUrl, request, type Parser } from "./client";

// A tiny parser, so the tests do not depend on the built @dionysos/shared package.
const okParser: Parser<{ ok: boolean }> = {
  parse(data) {
    if (typeof data === "object" && data !== null && "ok" in data && typeof data.ok === "boolean") {
      return { ok: data.ok };
    }
    throw new Error("unexpected shape");
  },
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe("buildUrl", () => {
  it("puts the path under /api", () => {
    expect(buildUrl("/products")).toBe("/api/products");
  });

  it("adds the query string and leaves out undefined values", () => {
    expect(buildUrl("/products", { page: 2, search: "круж", pageSize: undefined })).toBe(
      "/api/products?page=2&search=%D0%BA%D1%80%D1%83%D0%B6",
    );
  });
});

describe("request", () => {
  it("returns the validated body", async () => {
    fetchMock.mockResolvedValue(json({ ok: true }));

    await expect(request("/products", { schema: okParser })).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/products",
      expect.objectContaining({ method: "GET", body: undefined }),
    );
  });

  it("sends a JSON body with its content type", async () => {
    fetchMock.mockResolvedValue(json({ ok: true }, 201));

    await request("/products", { method: "POST", body: { sku: "A-100" }, schema: okParser });

    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect(init).toMatchObject({ method: "POST", body: '{"sku":"A-100"}' });
    expect(init?.headers).toMatchObject({ "Content-Type": "application/json" });
  });

  it("does not set a content type when there is no body", async () => {
    fetchMock.mockResolvedValue(json({ ok: true }));

    await request("/products", { schema: okParser });

    const [, init] = fetchMock.mock.calls[0] ?? [];
    expect(init?.headers).not.toHaveProperty("Content-Type");
  });

  it("turns a network failure into 'Can't reach the server'", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(request("/products", { schema: okParser })).rejects.toMatchObject({
      name: "ApiError",
      kind: "network",
      message: SERVER_DOWN_MESSAGE,
    });
  });

  it("turns a connection that drops while reading the body into a network error", async () => {
    const broken = new Response("{}", { status: 200 });
    vi.spyOn(broken, "text").mockRejectedValue(new TypeError("terminated"));
    fetchMock.mockResolvedValue(broken);

    await expect(request("/products", { schema: okParser })).rejects.toMatchObject({
      kind: "network",
    });
  });

  it("shows the server's message for a 409", async () => {
    fetchMock.mockResolvedValue(
      json({ statusCode: 409, error: "Conflict", message: "SKU A-100 already exists" }, 409),
    );

    const error = await request("/products", { method: "POST", schema: okParser }).catch(
      (e: unknown) => e,
    );

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      kind: "rejected",
      status: 409,
      message: "SKU A-100 already exists",
    });
  });

  it("treats a 503 as the server being down", async () => {
    fetchMock.mockResolvedValue(
      json({ statusCode: 503, error: "Service Unavailable", message: "database unavailable" }, 503),
    );

    await expect(request("/products", { schema: okParser })).rejects.toMatchObject({
      kind: "unavailable",
      status: 503,
      message: SERVER_DOWN_MESSAGE,
    });
  });

  it("treats an HTML error page from the proxy as the server being down", async () => {
    fetchMock.mockResolvedValue(new Response("<html>Bad Gateway</html>", { status: 502 }));

    await expect(request("/products", { schema: okParser })).rejects.toMatchObject({
      kind: "unavailable",
    });
  });

  it("does not show internal details of a 500 with a non-JSON body", async () => {
    fetchMock.mockResolvedValue(new Response("stack trace here", { status: 500 }));

    await expect(request("/products", { schema: okParser })).rejects.toMatchObject({
      kind: "unexpected",
      message: UNEXPECTED_MESSAGE,
    });
  });

  it("rejects a successful response that does not match the schema", async () => {
    fetchMock.mockResolvedValue(json({ unexpected: true }));

    await expect(request("/products", { schema: okParser })).rejects.toMatchObject({
      kind: "unexpected",
      status: 200,
      message: UNEXPECTED_MESSAGE,
    });
  });

  it("rejects an empty successful body", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 200 }));

    await expect(request("/products", { schema: okParser })).rejects.toMatchObject({
      kind: "unexpected",
    });
  });

  it("passes a cancelled request through, so the caller can ignore it", async () => {
    const abort = new DOMException("The operation was aborted.", "AbortError");
    fetchMock.mockRejectedValue(abort);

    await expect(request("/products", { schema: okParser })).rejects.toBe(abort);
  });
});
