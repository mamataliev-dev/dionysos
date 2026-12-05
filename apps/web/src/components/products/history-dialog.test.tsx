import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Providers } from "@/app/providers";
import { jsonResponse, mockViewport, pickRowAction, rowActionOpener } from "@/test-utils";
import { formatDateTime } from "@/lib/format-date";
import { ProductsPage } from "./products-page";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

type Row = {
  id: number;
  type: "RECEIVE" | "SHIP";
  qty: number;
  balanceAfter: number;
  reason: string | null;
  createdAt: string;
};

const MUG = {
  sku: "A-100",
  name: "Кружка белая",
  qty: 12,
  createdAt: "2026-12-05T10:00:00.000Z",
  updatedAt: "2026-12-06T09:30:00.000Z",
};

const move = (id: number, over: Partial<Row> = {}): Row => ({
  id,
  type: "RECEIVE",
  qty: 5,
  balanceAfter: 15,
  reason: null,
  createdAt: "2026-12-03T10:15:00.000Z",
  ...over,
});

/** Serves the list and the history. `movements` is read on every request, so a test can change it. */
function stubApi(movements: () => Row[] | Response) {
  const fetchMock = vi.fn(async (url: string) => {
    if (url.includes("/history")) {
      const rows = movements();
      if (rows instanceof Response) return rows;
      const params = new URL(url, "http://x").searchParams;
      const page = Number(params.get("page"));
      const size = Number(params.get("pageSize"));
      return jsonResponse({
        items: rows.slice((page - 1) * size, page * size),
        total: rows.length,
      });
    }
    return jsonResponse({ items: [MUG], total: 1 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const historyUrls = (mock: ReturnType<typeof stubApi>) =>
  mock.mock.calls.map(([url]) => String(url)).filter((url) => url.includes("/history"));

async function openHistory() {
  const user = userEvent.setup();
  render(
    <Providers>
      <ProductsPage />
    </Providers>,
  );
  await pickRowAction(user, "History", "Кружка белая");
  return { user, dialog: await screen.findByRole("dialog", { name: "History" }) };
}

beforeEach(() => mockViewport(true));
afterEach(() => vi.unstubAllGlobals());

describe("HistoryDialog", () => {
  it("asks for page 1 of the product's history and names the product", async () => {
    const mock = stubApi(() => [move(1)]);
    const { dialog } = await openHistory();

    await within(dialog).findByText("Received");
    expect(historyUrls(mock)).toEqual(["/api/products/A-100/history?page=1&pageSize=10"]);
    expect(within(dialog).getByText("Кружка белая")).toBeInTheDocument();
    expect(within(dialog).getByText("A-100")).toBeInTheDocument();
    expect(within(dialog).getByText("In stock: 12")).toBeInTheDocument();
  });

  it("shows a skeleton while the first page loads", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.includes("/history")
          ? new Promise<Response>(() => {})
          : jsonResponse({ items: [MUG], total: 1 }),
      ),
    );
    const { dialog } = await openHistory();

    expect(within(dialog).getByLabelText("Loading history")).toBeInTheDocument();
  });

  it("lists type, signed qty, balance after and reason in the order the API gives", async () => {
    stubApi(() => [
      move(3, { type: "SHIP", qty: 3, balanceAfter: 12, reason: "Брак при приёмке" }),
      move(2, { qty: 5, balanceAfter: 15 }),
    ]);
    const { dialog } = await openHistory();

    const rows = await within(dialog).findAllByRole("row");
    const [, first, second] = rows.map((row) => row.textContent ?? "");
    expect(first).toContain("Written off");
    expect(first).toContain("−3");
    expect(first).toContain("12");
    expect(first).toContain("Брак при приёмке");
    expect(second).toContain("Received");
    expect(second).toContain("+5");
    expect(second).toContain("—");
    expect(within(dialog).getByText("1–2 of 2")).toBeInTheDocument();
  });

  it("keeps a long reason inside the dialog", async () => {
    const reason = "Ж".repeat(255);
    stubApi(() => [move(1, { reason })]);
    const { dialog } = await openHistory();

    expect(await within(dialog).findByText(reason)).toBeInTheDocument();
  });

  it("lists the movements as cards on a phone", async () => {
    mockViewport(false);
    stubApi(() => [move(2, { type: "SHIP", qty: 3, balanceAfter: 12, reason: "Брак" }), move(1)]);
    const { dialog } = await openHistory();

    expect(await within(dialog).findByText("Written off")).toBeInTheDocument();
    expect(within(dialog).queryByRole("table")).not.toBeInTheDocument();
    expect(within(dialog).getByText("\u22123")).toBeInTheDocument();
    expect(within(dialog).getByText("Balance after: 12")).toBeInTheDocument();
    expect(within(dialog).getByText("Брак")).toBeInTheDocument();
    expect(within(dialog).getAllByRole("listitem")).toHaveLength(2);
  });

  it("shows 'No movements yet' for a product without history", async () => {
    stubApi(() => []);
    const { dialog } = await openHistory();

    expect(await within(dialog).findByText("No movements yet")).toBeInTheDocument();
  });

  it("shows 'Can't reach the server', and Retry loads the history", async () => {
    let down = true;
    stubApi(() => (down ? new Response("", { status: 503 }) : [move(1)]));
    const { user, dialog } = await openHistory();

    expect(await within(dialog).findByText("Can't reach the server")).toBeInTheDocument();
    down = false;
    await user.click(within(dialog).getByRole("button", { name: "Retry" }));

    expect(await within(dialog).findByText("Received")).toBeInTheDocument();
    expect(within(dialog).queryByText("Can't reach the server")).not.toBeInTheDocument();
  });

  it("pages with Next and Previous", async () => {
    const rows = Array.from({ length: 12 }, (_, i) => move(12 - i, { balanceAfter: 100 + i }));
    const mock = stubApi(() => rows);
    const { user, dialog } = await openHistory();

    expect(await within(dialog).findByText("1–10 of 12")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Previous" })).toBeDisabled();

    await user.click(within(dialog).getByRole("button", { name: "Next" }));
    expect(await within(dialog).findByText("11–12 of 12")).toBeInTheDocument();
    expect(historyUrls(mock)).toContain("/api/products/A-100/history?page=2&pageSize=10");
    expect(within(dialog).getByRole("button", { name: "Next" })).toBeDisabled();

    await user.click(within(dialog).getByRole("button", { name: "Previous" }));
    expect(await within(dialog).findByText("1–10 of 12")).toBeInTheDocument();
  });

  it("closes with Escape and returns focus to the History button", async () => {
    stubApi(() => [move(1)]);
    const { user, dialog } = await openHistory();
    await within(dialog).findByText("Received");

    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(rowActionOpener("Кружка белая")).toHaveFocus();
  });
});

describe("formatDateTime", () => {
  it("writes day.month.year, hours:minutes", () => {
    const date = new Date(2026, 11, 4, 14, 32).toISOString();
    expect(formatDateTime(date)).toBe("04.12.2026, 14:32");
  });
});
