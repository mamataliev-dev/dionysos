import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@/test-utils";
import { productKeys } from "./products";
import { useMovements } from "./use-movements";
import { useStockMutation } from "./use-stock-mutation";

afterEach(() => vi.unstubAllGlobals());

const row = (id: number, reason: string | null) => ({
  id,
  type: "RECEIVE",
  qty: 1,
  balanceAfter: id,
  reason,
  createdAt: "2026-12-03T10:15:00.000Z",
});

describe("useMovements", () => {
  it("is left alone by a receive or write-off", async () => {
    const rows = [row(1, "Первая поставка")];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) =>
        init?.method === "POST"
          ? jsonResponse({
              sku: "A-100",
              name: "x",
              qty: 2,
              createdAt: "2026-12-05T10:00:00.000Z",
              updatedAt: "2026-12-06T09:30:00.000Z",
            })
          : url.includes("/history")
            ? jsonResponse({ items: rows, total: rows.length })
            : jsonResponse({ items: [], total: 0 }),
      ),
    );
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 60_000 } },
    });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const history = renderHook(() => useMovements("A-100", 1), { wrapper });
    const stock = renderHook(() => useStockMutation(), { wrapper });
    await waitFor(() => expect(history.result.current.data?.total).toBe(1));

    await act(() =>
      stock.result.current.mutateAsync({ sku: "A-100", action: "receive", body: { qty: 1 } }),
    );

    expect(client.getQueryState(productKeys.history("A-100", 1, 10))?.isInvalidated).toBe(false);
    expect(history.result.current.data?.items).toEqual(rows);
  });

  it("asks for the history of the SKU it is given", async () => {
    const fetchMock = vi.fn<(url: string) => Promise<Response>>(async () =>
      jsonResponse({ items: [row(1, null)], total: 1 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result, rerender } = renderHook(({ sku }) => useMovements(sku, 1), {
      wrapper,
      initialProps: { sku: "A-100" },
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    rerender({ sku: "B-200" });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain("/products/B-200/history");
  });
});
