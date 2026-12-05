import type { Page, Product } from "@dionysos/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test-utils";
import { ApiError } from "./errors";
import { productKeys } from "./products";
import { useStockMutation } from "./use-stock-mutation";

const LIST_KEY = productKeys.list(1, 20);
const SEARCH_KEY = productKeys.list(1, 20, "кружка");

function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 60_000 } },
  });
  const dates = { createdAt: "2026-12-05T10:00:00.000Z", updatedAt: "2026-12-06T09:30:00.000Z" };
  const mug = { sku: "A-100", name: "Кружка белая", qty: 12, ...dates };
  client.setQueryData<Page<Product>>(LIST_KEY, {
    items: [mug, { sku: "A-101", name: "Футболка М", qty: 7, ...dates }],
    total: 2,
  });
  client.setQueryData<Page<Product>>(SEARCH_KEY, { items: [mug], total: 1 });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useStockMutation(), { wrapper });
  const qty = (key: readonly unknown[], sku = "A-100") =>
    client.getQueryData<Page<Product>>(key)?.items.find((item) => item.sku === sku)?.qty;
  return { client, result, qty };
}

afterEach(() => vi.unstubAllGlobals());

describe("useStockMutation", () => {
  it("posts to the receive or ship path of the encoded SKU", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({
        sku: "A-100",
        name: "x",
        qty: 9,
        createdAt: "2026-12-05T10:00:00.000Z",
        updatedAt: "2026-12-06T09:30:00.000Z",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { result } = setup();

    await act(() =>
      result.current.mutateAsync({
        sku: "A-100",
        action: "ship",
        body: { qty: 3, reason: "Разбита" },
      }),
    );

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/products/A-100/ship");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ qty: 3, reason: "Разбита" });
  });

  it("changes the balance in every cached list before the server answers", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => {})),
    );
    const { result, qty } = setup();

    act(() => result.current.mutate({ sku: "A-100", action: "ship", body: { qty: 3 } }));

    await waitFor(() => expect(qty(LIST_KEY)).toBe(9));
    expect(qty(SEARCH_KEY)).toBe(9);
    expect(qty(LIST_KEY, "A-101")).toBe(7);
  });

  it("adds to the balance on a receive", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>(() => {})),
    );
    const { result, qty } = setup();

    act(() => result.current.mutate({ sku: "A-100", action: "receive", body: { qty: 5 } }));

    await waitFor(() => expect(qty(LIST_KEY)).toBe(17));
  });

  it("does not show a negative balance when a stale list holds less than the write-off", async () => {
    let answer: (response: Response) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>((resolve) => (answer = resolve))),
    );
    const { result, qty } = setup();

    act(() => result.current.mutate({ sku: "A-101", action: "ship", body: { qty: 9 } }));
    await waitFor(() => expect(result.current.isPending).toBe(true));
    expect(qty(LIST_KEY, "A-101")).toBe(7);

    await act(async () => answer(jsonResponse({ statusCode: 409, message: "no" }, 409)));
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(qty(LIST_KEY, "A-101")).toBe(7);
  });

  it("takes the change back and refetches when the server refuses", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === "POST"
        ? jsonResponse({ statusCode: 409, message: "Only 2 in stock. You can't write off 3" }, 409)
        : jsonResponse({ items: [], total: 0 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { client, result, qty } = setup();
    const invalidate = vi.spyOn(client, "invalidateQueries");

    let error: unknown;
    await act(async () => {
      error = await result.current
        .mutateAsync({ sku: "A-100", action: "ship", body: { qty: 3 } })
        .catch((caught: unknown) => caught);
    });

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toBe("Only 2 in stock. You can't write off 3");
    expect(qty(LIST_KEY)).toBe(12);
    expect(qty(SEARCH_KEY)).toBe(12);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: productKeys.all });
  });

  it("restores the balance when the network fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))),
    );
    const { result, qty } = setup();

    await act(async () => {
      await result.current
        .mutateAsync({ sku: "A-100", action: "receive", body: { qty: 5 } })
        .catch(() => undefined);
    });

    expect(qty(LIST_KEY)).toBe(12);
  });

  it("keeps another change made meanwhile when it takes its own back", async () => {
    let answer: (response: Response) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>((resolve) => (answer = resolve))),
    );
    const { client, result, qty } = setup();

    act(() => result.current.mutate({ sku: "A-100", action: "ship", body: { qty: 3 } }));
    await waitFor(() => expect(qty(LIST_KEY)).toBe(9));
    // Something else adds 10 to the balance while the write-off is on its way.
    client.setQueryData<Page<Product>>(
      LIST_KEY,
      (page) =>
        page && {
          ...page,
          items: page.items.map((item) => (item.sku === "A-100" ? { ...item, qty: 19 } : item)),
        },
    );

    await act(async () => answer(jsonResponse({ statusCode: 409, message: "no" }, 409)));

    await waitFor(() => expect(qty(LIST_KEY)).toBe(22));
  });

  it("uses the server's balance on success", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) =>
        init?.method === "POST"
          ? jsonResponse({
              sku: "A-100",
              name: "Кружка белая",
              qty: 40,
              createdAt: "2026-12-05T10:00:00.000Z",
              updatedAt: "2026-12-06T09:30:00.000Z",
            })
          : jsonResponse({ items: [], total: 0 }),
      ),
    );
    const { result, qty } = setup();

    await act(() => result.current.mutateAsync({ sku: "A-100", action: "ship", body: { qty: 3 } }));

    expect(qty(LIST_KEY)).toBe(40);
  });
});
