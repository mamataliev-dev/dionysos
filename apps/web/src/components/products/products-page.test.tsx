import { screen, waitFor, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Providers } from "@/app/providers";
import { jsonResponse, mockViewport } from "@/test-utils";
import { ProductsPage } from "./products-page";

const product = (n: number) => ({ sku: `A-${100 + n}`, name: `Product ${n}`, qty: n });
const products = (from: number, count: number) =>
  Array.from({ length: count }, (_, i) => product(from + i));

function renderPage() {
  return render(
    <Providers>
      <ProductsPage />
    </Providers>,
  );
}

function stubApi(total: number) {
  const fetchMock = vi.fn(async (url: string) => {
    const params = new URL(url, "http://x").searchParams;
    const page = Number(params.get("page"));
    const size = Number(params.get("pageSize"));
    const start = (page - 1) * size;
    return jsonResponse({
      items: products(start + 1, Math.max(0, Math.min(size, total - start))),
      total,
    });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const requestedUrls = (mock: ReturnType<typeof stubApi>) => mock.mock.calls.map(([url]) => url);

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => vi.unstubAllGlobals());

describe("ProductsPage", () => {
  it("asks for 10 products on a phone and lists them as cards", async () => {
    mockViewport(false);
    const api = stubApi(25);
    renderPage();

    expect(await screen.findByText("Product 1")).toBeInTheDocument();
    expect(requestedUrls(api)).toEqual(["/api/products?page=1&pageSize=10"]);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByText("Page 1 of 3")).toBeInTheDocument();
  });

  it("asks for 20 products on desktop and lists them in a table", async () => {
    mockViewport(true);
    const api = stubApi(25);
    renderPage();

    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(requestedUrls(api)).toEqual(["/api/products?page=1&pageSize=20"]);
    expect(screen.getByText("Page 1 of 2")).toBeInTheDocument();
  });

  it("shows a skeleton first, then pages with Next and Previous", async () => {
    mockViewport(false);
    const api = stubApi(25);
    renderPage();

    expect(screen.getByRole("status", { name: "Loading products" })).toBeInTheDocument();
    await screen.findByText("Product 1");

    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Product 11")).toBeInTheDocument();
    expect(requestedUrls(api)).toContain("/api/products?page=2&pageSize=10");

    await userEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(await screen.findByText("Product 1")).toBeInTheDocument();
  });

  it("shows the empty catalog", async () => {
    mockViewport(false);
    stubApi(0);
    renderPage();
    expect(await screen.findByText("No products yet")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Pagination" })).not.toBeInTheDocument();
  });

  it("shows the server-down banner, and Retry loads the list", async () => {
    mockViewport(false);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ statusCode: 503, message: "database unavailable" }, 503),
      )
      .mockResolvedValue(jsonResponse({ items: products(1, 3), total: 3 }));
    vi.stubGlobal("fetch", fetchMock);
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent("Can't reach the server");
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Product 1")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps the first item on screen when the viewport crosses the breakpoint", async () => {
    const viewport = mockViewport(false);
    const api = stubApi(100);
    renderPage();
    await screen.findByText("Product 1");
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByText("Product 21"); // phone page 3 starts at item 21

    act(() => viewport.set(true));

    // 20 per page: item 21 is the first of page 2, and nothing was requested with page 3.
    expect(await screen.findByText("Page 2 of 5")).toBeInTheDocument();
    await waitFor(() => expect(requestedUrls(api)).toContain("/api/products?page=2&pageSize=20"));
    expect(requestedUrls(api)).not.toContain("/api/products?page=3&pageSize=20");
  });
});
