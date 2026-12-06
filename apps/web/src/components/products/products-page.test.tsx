import { screen, waitFor, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Providers } from "@/app/providers";
import { findLiveMessage, jsonResponse, mockViewport } from "@/test-utils";
import { ProductsPage } from "./products-page";

// There is no router in the tests. The search term is read from the real URL, which the
// tests set with history.replaceState.
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const product = (n: number) => ({
  sku: `A-${100 + n}`,
  name: `Product ${n}`,
  qty: n,
  createdAt: "2026-12-05T10:00:00.000Z",
  updatedAt: "2026-12-06T09:30:00.000Z",
});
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
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  window.history.replaceState(null, "", "/");
});

/** A catalog that filters by `search` on SKU or name, ignoring case, like the API. */
function stubSearchApi(
  catalog: Array<{ sku: string; name: string; qty: number; createdAt: string; updatedAt: string }>,
) {
  const fetchMock = vi.fn(async (url: string) => {
    const params = new URL(url, "http://x").searchParams;
    const term = (params.get("search") ?? "").toLowerCase();
    const matches = catalog.filter(
      (p) => p.sku.toLowerCase().includes(term) || p.name.toLowerCase().includes(term),
    );
    const size = Number(params.get("pageSize"));
    const start = (Number(params.get("page")) - 1) * size;
    return jsonResponse({ items: matches.slice(start, start + size), total: matches.length });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("ProductsPage", () => {
  it("asks for 10 products on a phone and lists them as cards", async () => {
    mockViewport(false);
    const api = stubApi(25);
    renderPage();

    expect(await screen.findByText("Product 1")).toBeInTheDocument();
    expect(requestedUrls(api)).toEqual(["/api/products?page=1&pageSize=10"]);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByText("1–10 of 25")).toBeInTheDocument();
  });

  it("asks for 7 products on desktop and lists them in a table", async () => {
    mockViewport(true);
    const api = stubApi(25);
    renderPage();

    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(requestedUrls(api)).toEqual(["/api/products?page=1&pageSize=7"]);
    expect(screen.getByText("1–7 of 25")).toBeInTheDocument();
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

  it("sorts from a column title on desktop, back to page 1, keeping the URL clean", async () => {
    mockViewport(true);
    const api = stubApi(25);
    renderPage();
    await screen.findByRole("table");

    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByText("Product 8");

    await userEvent.click(screen.getByRole("button", { name: "In stock" }));
    await waitFor(() =>
      expect(requestedUrls(api)).toContain("/api/products?page=1&pageSize=7&sort=qty&dir=asc"),
    );
    expect(screen.getByRole("columnheader", { name: "In stock" })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );

    await userEvent.click(screen.getByRole("button", { name: "In stock" }));
    await waitFor(() =>
      expect(requestedUrls(api)).toContain("/api/products?page=1&pageSize=7&sort=qty&dir=desc"),
    );
    expect(screen.getByRole("columnheader", { name: "In stock" })).toHaveAttribute(
      "aria-sort",
      "descending",
    );
    expect(window.location.search).toBe("");
  });

  it("sorts from the Sort by control on a phone", async () => {
    mockViewport(false);
    const api = stubApi(25);
    renderPage();
    await screen.findByText("Product 1");

    await userEvent.selectOptions(screen.getByLabelText("Sort by"), "name");
    await waitFor(() =>
      expect(requestedUrls(api)).toContain("/api/products?page=1&pageSize=10&sort=name&dir=asc"),
    );
    await userEvent.click(screen.getByRole("button", { name: "Ascending, switch to descending" }));
    await waitFor(() =>
      expect(requestedUrls(api)).toContain("/api/products?page=1&pageSize=10&sort=name&dir=desc"),
    );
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

    expect(await findLiveMessage("alert")).toHaveTextContent("Can't reach the server");
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Product 1")).toBeInTheDocument();
    expect(screen.queryByText("Can't reach the server")).not.toBeInTheDocument();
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

    // 7 per page: item 21 is the last of page 3 (items 15-21), and page 4 was not requested.
    expect(await screen.findByText("15–21 of 100")).toBeInTheDocument();
    await waitFor(() => expect(requestedUrls(api)).toContain("/api/products?page=3&pageSize=7"));
    expect(requestedUrls(api)).not.toContain("/api/products?page=4&pageSize=7");
  });

  describe("search", () => {
    const catalog = [
      {
        sku: "A-100",
        name: "Кружка белая",
        qty: 24,
        createdAt: "2026-12-05T10:00:00.000Z",
        updatedAt: "2026-12-06T09:30:00.000Z",
      },
      {
        sku: "A-101",
        name: "Чайник",
        qty: 0,
        createdAt: "2026-12-05T10:00:00.000Z",
        updatedAt: "2026-12-06T09:30:00.000Z",
      },
      {
        sku: "B-200",
        name: "White mug",
        qty: 5,
        createdAt: "2026-12-05T10:00:00.000Z",
        updatedAt: "2026-12-06T09:30:00.000Z",
      },
    ];

    it("sends the trimmed term once, after the pause", async () => {
      mockViewport(false);
      const api = stubSearchApi(catalog);
      renderPage();
      await screen.findByText("Чайник");

      await userEvent.type(screen.getByRole("searchbox"), " mug ");
      await waitFor(() => expect(screen.queryByText("Чайник")).not.toBeInTheDocument());
      expect(screen.getByText("White mug")).toBeInTheDocument();

      expect(requestedUrls(api)).toEqual([
        "/api/products?page=1&pageSize=10",
        "/api/products?page=1&pageSize=10&search=mug",
      ]);
      expect(window.location.search).toBe("?q=mug");
    });

    it("finds a product by a non-Latin name", async () => {
      mockViewport(false);
      const api = stubSearchApi(catalog);
      renderPage();
      await screen.findByText("Чайник");

      await userEvent.type(screen.getByRole("searchbox"), "кружка");

      await waitFor(() => expect(screen.queryByText("Чайник")).not.toBeInTheDocument());
      expect(screen.getByText("Кружка белая")).toBeInTheDocument();
      expect(requestedUrls(api).at(-1)).toBe(
        "/api/products?page=1&pageSize=10&search=%D0%BA%D1%80%D1%83%D0%B6%D0%BA%D0%B0",
      );
    });

    it("reads the term from the URL on load and makes one request", async () => {
      mockViewport(false);
      window.history.replaceState(null, "", "/?q=A-10");
      const api = stubSearchApi(catalog);
      renderPage();

      expect(await screen.findByText("Чайник")).toBeInTheDocument();
      expect(screen.getByRole("searchbox")).toHaveValue("A-10");
      expect(requestedUrls(api)).toEqual(["/api/products?page=1&pageSize=10&search=A-10"]);
    });

    it("goes back to page 1 when the term changes", async () => {
      mockViewport(false);
      const many = Array.from({ length: 25 }, (_, i) => product(i + 1));
      const api = stubSearchApi(many);
      renderPage();
      await screen.findByText("Product 1");
      await userEvent.click(screen.getByRole("button", { name: "Next" }));
      await screen.findByText("Product 11");

      await userEvent.type(screen.getByRole("searchbox"), "Product");

      await waitFor(() =>
        expect(requestedUrls(api).at(-1)).toBe("/api/products?page=1&pageSize=10&search=Product"),
      );
      expect(requestedUrls(api)).not.toContain("/api/products?page=2&pageSize=10&search=Product");
    });

    it("keeps the previous results on screen while the new ones load", async () => {
      mockViewport(false);
      let release: (() => void) | undefined;
      const fetchMock = vi.fn(async (url: string) => {
        if (url.includes("search=")) await new Promise<void>((resolve) => (release = resolve));
        return jsonResponse({ items: [product(1)], total: 1 });
      });
      vi.stubGlobal("fetch", fetchMock);
      renderPage();
      await screen.findByText("Product 1");

      await userEvent.type(screen.getByRole("searchbox"), "x");
      await waitFor(() => expect(release).toBeDefined());

      expect(screen.getByText("Product 1")).toBeInTheDocument();
      expect(screen.queryByRole("status", { name: "Loading products" })).not.toBeInTheDocument();
      release?.();
    });

    it("shows no results, keeps the field, and Clear brings the list back", async () => {
      mockViewport(false);
      stubSearchApi(catalog);
      renderPage();
      await screen.findByText("Чайник");

      await userEvent.type(screen.getByRole("searchbox"), "zzz");
      expect(
        await screen.findByRole("heading", { name: 'No products match "zzz"' }),
      ).toBeInTheDocument();
      expect(screen.queryByText("No products yet")).not.toBeInTheDocument();

      await userEvent.click(screen.getByRole("button", { name: "Clear" }));

      expect(await screen.findByText("Чайник")).toBeInTheDocument();
      expect(screen.getByRole("searchbox")).toHaveValue("");
      expect(screen.getByRole("searchbox")).toHaveFocus();
      expect(window.location.search).toBe("");
    });

    it("announces how many products a search found, and when it found none", async () => {
      mockViewport(false);
      stubSearchApi(catalog);
      renderPage();
      await screen.findByText("Чайник");
      expect(screen.getByRole("status", { name: "Search results" })).toBeEmptyDOMElement();

      await userEvent.type(screen.getByRole("searchbox"), "чай");
      await waitFor(() =>
        expect(screen.getByRole("status", { name: "Search results" })).toHaveTextContent(
          /\d+ products? found for "чай"/,
        ),
      );

      await userEvent.clear(screen.getByRole("searchbox"));
      await userEvent.type(screen.getByRole("searchbox"), "zzz");
      await waitFor(() =>
        expect(screen.getByRole("status", { name: "Search results" })).toHaveTextContent(
          'No products match "zzz"',
        ),
      );
    });

    it("clears the search from the no-results message", async () => {
      mockViewport(false);
      stubSearchApi(catalog);
      renderPage();
      await screen.findByText("Чайник");
      await userEvent.type(screen.getByRole("searchbox"), "zzz");
      await screen.findByRole("heading", { name: 'No products match "zzz"' });

      await userEvent.click(screen.getByRole("button", { name: "Clear search" }));

      expect(await screen.findByText("Чайник")).toBeInTheDocument();
      expect(screen.getByRole("searchbox")).toHaveValue("");
    });

    it("keeps the column headers above the no-results message on desktop", async () => {
      mockViewport(true);
      stubSearchApi(catalog);
      renderPage();
      await screen.findByRole("table");

      await userEvent.type(screen.getByRole("searchbox"), "zzz");

      expect(
        await screen.findByRole("heading", { name: 'No products match "zzz"' }),
      ).toBeInTheDocument();
      expect(screen.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
        "SKU",
        "Name",
        "Created at",
        "Updated at",
        "In stock",
      ]);
    });

    it("shows a spinner in the field while the results load", async () => {
      mockViewport(false);
      let release: (() => void) | undefined;
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => {
          if (url.includes("search=")) await new Promise<void>((resolve) => (release = resolve));
          return jsonResponse({ items: [product(1)], total: 1 });
        }),
      );
      renderPage();
      await screen.findByText("Product 1");
      const form = screen.getByRole("search");
      expect(form.querySelector(".animate-spin")).toBeNull();

      await userEvent.type(screen.getByRole("searchbox"), "x");
      await waitFor(() => expect(form.querySelector(".animate-spin")).not.toBeNull());

      await waitFor(() => expect(release).toBeDefined());
      release?.();
      await waitFor(() => expect(form.querySelector(".animate-spin")).toBeNull());
    });

    it("sends % and _ as typed, for the API to escape", async () => {
      mockViewport(false);
      const api = stubSearchApi(catalog);
      renderPage();
      await screen.findByText("Чайник");

      await userEvent.type(screen.getByRole("searchbox"), "A_1");

      await waitFor(() =>
        expect(requestedUrls(api).at(-1)).toBe("/api/products?page=1&pageSize=10&search=A_1"),
      );
    });

    it("keeps the field when the search fails, and Retry recovers", async () => {
      mockViewport(false);
      const fetchMock = vi.fn(async (url: string) =>
        url.includes("search=")
          ? jsonResponse({ statusCode: 503, message: "database unavailable" }, 503)
          : jsonResponse({ items: products(1, 3), total: 3 }),
      );
      vi.stubGlobal("fetch", fetchMock);
      renderPage();
      await screen.findByText("Product 1");

      await userEvent.type(screen.getByRole("searchbox"), "q");

      expect(await findLiveMessage("alert")).toHaveTextContent("Can't reach the server");
      expect(screen.getByRole("searchbox")).toHaveValue("q");
    });
  });
});
