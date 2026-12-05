import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Providers } from "@/app/providers";
import {
  findLiveMessage,
  jsonResponse,
  mockViewport,
  pickRowAction,
  rowActionOpener,
} from "@/test-utils";
import { ProductsPage } from "./products-page";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

type Catalog = Array<{
  sku: string;
  name: string;
  qty: number;
  createdAt: string;
  updatedAt: string;
}>;
type StockHandler = (
  sku: string,
  action: string,
  body: { qty: number },
) => Response | Promise<Response>;

/** A small API that lists the catalog. Stock changes go to `stock`, or apply to the catalog. */
function stubApi(catalog: Catalog, stock?: StockHandler) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const match = /\/products\/([^/]+)\/(receive|ship)$/.exec(url);
    if (init?.method === "POST" && match) {
      const [sku = "", action = ""] = match.slice(1);
      const body = JSON.parse(String(init.body)) as { qty: number };
      if (stock) return stock(sku, action, body);
      const product = catalog.find((item) => item.sku === sku)!;
      product.qty += action === "receive" ? body.qty : -body.qty;
      return jsonResponse(product);
    }
    return jsonResponse({ items: catalog.map((item) => ({ ...item })), total: catalog.length });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const posts = (mock: ReturnType<typeof stubApi>) =>
  mock.mock.calls.filter(([, init]) => init?.method === "POST") as unknown as Array<
    [string, RequestInit]
  >;
const firstPost = (mock: ReturnType<typeof stubApi>) => {
  const [call] = posts(mock);
  if (!call) throw new Error("No stock request was sent");
  return call;
};
const lists = (mock: ReturnType<typeof stubApi>) =>
  mock.mock.calls.filter(([, init]) => init?.method !== "POST");

const MUG = {
  sku: "A-100",
  name: "Кружка белая",
  qty: 12,
  createdAt: "2026-12-05T10:00:00.000Z",
  updatedAt: "2026-12-06T09:30:00.000Z",
};
const PEN = {
  sku: "A-102",
  name: "Ручка гелевая синяя",
  qty: 0,
  createdAt: "2026-12-05T10:00:00.000Z",
  updatedAt: "2026-12-06T09:30:00.000Z",
};

function renderPage() {
  return render(
    <Providers>
      <ProductsPage />
    </Providers>,
  );
}

type User = ReturnType<typeof userEvent.setup>;

async function openAction(user: User, action: "Receive" | "Write off", name = MUG.name) {
  await pickRowAction(user, action, name);
  return screen.findByRole("dialog", { name: action });
}

/** The list row of a product. An open dialog repeats the name, so only matches in a row count. */
const row = (name = MUG.name) =>
  screen
    .getAllByText(name)
    .map((element) => element.closest("tr, li"))
    .find((element): element is HTMLElement => element !== null)!;
const submit = (dialog: HTMLElement) => dialog.querySelector<HTMLButtonElement>("[type=submit]")!;

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe.each([
  ["phone", false],
  ["desktop", true],
])("Receive and Write off on %s", (_name, desktop) => {
  beforeEach(() => {
    mockViewport(desktop);
  });

  it("opens with the quantity focused, the product shown and no error", async () => {
    stubApi([{ ...MUG }]);
    renderPage();
    const dialog = await openAction(userEvent.setup(), "Receive");

    expect(within(dialog).getByLabelText("Quantity")).toHaveFocus();
    expect(within(dialog).getByText("Кружка белая")).toBeInTheDocument();
    expect(within(dialog).getByText("In stock: 12")).toBeInTheDocument();
    expect(within(dialog).queryByText(/^Max/)).not.toBeInTheDocument();
    expect(within(dialog).getByText("0/255")).toBeInTheDocument();
    expect(within(dialog).queryByRole("alert")).not.toBeInTheDocument();
    expect(submit(dialog)).toBeDisabled();
    expect(submit(dialog)).toHaveTextContent("Receive");
  });

  it("names the quantity on the button once it is valid", async () => {
    stubApi([{ ...MUG }]);
    renderPage();
    const user = userEvent.setup();
    const dialog = await openAction(user, "Receive");

    await user.type(within(dialog).getByLabelText("Quantity"), "5");

    await waitFor(() => expect(submit(dialog)).toBeEnabled());
    expect(submit(dialog)).toHaveTextContent(/^Receive$/);
  });

  it.each([
    ["0", "Quantity must be greater than 0"],
    ["-3", "Quantity must be greater than 0"],
    ["2.5", "Quantity must be a whole number"],
  ])("shows %s as an error and keeps the button off", async (typed, message) => {
    stubApi([{ ...MUG }]);
    renderPage();
    const user = userEvent.setup();
    const dialog = await openAction(user, "Receive");

    await user.type(within(dialog).getByLabelText("Quantity"), typed);

    expect(await within(dialog).findByText(message)).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Quantity")).toBeInvalid();
    expect(submit(dialog)).toBeDisabled();
  });

  it("shows Max N for a write-off and rejects more than the stock", async () => {
    const api = stubApi([{ ...MUG }]);
    renderPage();
    const user = userEvent.setup();
    const dialog = await openAction(user, "Write off");
    expect(within(dialog).getByText("Max 12")).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText("Quantity"), "15");

    expect(
      await within(dialog).findByText("Only 12 in stock. You can't write off more"),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("Max 12")).toBeInTheDocument();
    expect(submit(dialog)).toBeDisabled();
    expect(posts(api)).toHaveLength(0);
  });

  it("counts the reason and rejects one over 255 characters", async () => {
    stubApi([{ ...MUG }]);
    renderPage();
    const user = userEvent.setup();
    const dialog = await openAction(user, "Write off");
    await user.type(within(dialog).getByLabelText("Quantity"), "3");
    const reason = within(dialog).getByLabelText("Reason (optional)");

    await user.click(reason);
    await user.paste("я".repeat(255));
    expect(within(dialog).getByText("255/255")).toBeInTheDocument();
    await waitFor(() => expect(submit(dialog)).toBeEnabled());

    await user.type(reason, "я");

    expect(
      await within(dialog).findByText("Reason can be up to 255 characters"),
    ).toBeInTheDocument();
    expect(within(dialog).getByText("256/255")).toBeInTheDocument();
    expect(submit(dialog)).toBeDisabled();
  });

  it("sends a receive with its reason, shows a toast and refetches", async () => {
    const api = stubApi([{ ...MUG }]);
    renderPage();
    const user = userEvent.setup();
    const dialog = await openAction(user, "Receive");
    await user.type(within(dialog).getByLabelText("Quantity"), "5");
    await user.type(within(dialog).getByLabelText("Reason (optional)"), "Поставка");
    const listCalls = lists(api).length;

    await user.click(submit(dialog));

    expect(await screen.findByText("Received 5 · A-100")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(posts(api)).toHaveLength(1);
    expect(firstPost(api)[0]).toBe("/api/products/A-100/receive");
    expect(JSON.parse(String(firstPost(api)[1].body))).toEqual({ qty: 5, reason: "Поставка" });
    expect(within(row()).getByText("17")).toBeInTheDocument();
    await waitFor(() => expect(lists(api).length).toBeGreaterThan(listCalls));
  });

  it("omits an empty reason", async () => {
    const api = stubApi([{ ...MUG }]);
    renderPage();
    const user = userEvent.setup();
    const dialog = await openAction(user, "Write off");
    await user.type(within(dialog).getByLabelText("Quantity"), "3");
    await waitFor(() => expect(submit(dialog)).toBeEnabled());

    await user.click(submit(dialog));

    await screen.findByText("Written off 3 · A-100");
    expect(JSON.parse(String(firstPost(api)[1].body))).toEqual({ qty: 3 });
  });

  it("changes the balance at once, while the request is still going", async () => {
    let answer: (response: Response) => void = () => {};
    stubApi([{ ...MUG }], () => new Promise<Response>((resolve) => (answer = resolve)));
    renderPage();
    const user = userEvent.setup();
    const dialog = await openAction(user, "Write off");
    await user.type(within(dialog).getByLabelText("Quantity"), "3");
    await waitFor(() => expect(submit(dialog)).toBeEnabled());

    await user.click(submit(dialog));

    await waitFor(() => expect(within(row()).getByText("9")).toBeInTheDocument());
    // The sheet shows the submitting state and keeps the limit it had when the request was sent.
    expect(submit(dialog)).toHaveAttribute("aria-busy", "true");
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(within(dialog).getByLabelText("Quantity")).toBeDisabled();
    expect(within(dialog).getByText("Max 12")).toBeInTheDocument();

    answer(jsonResponse({ ...MUG, qty: 9 }));
    expect(await screen.findByText("Written off 3 · A-100")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("restores the balance and shows the server's message when the stock ran out", async () => {
    const message = "Only 2 in stock. You can't write off 3";
    const api = stubApi([{ ...MUG }], () => jsonResponse({ statusCode: 409, message }, 409));
    renderPage();
    const user = userEvent.setup();
    const dialog = await openAction(user, "Write off");
    await user.type(within(dialog).getByLabelText("Quantity"), "3");
    await waitFor(() => expect(submit(dialog)).toBeEnabled());
    const listCalls = lists(api).length;

    await user.click(submit(dialog));

    expect(await findLiveMessage("alert")).toHaveTextContent(message);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(within(row()).getByText("12")).toBeInTheDocument();
    await waitFor(() => expect(lists(api).length).toBeGreaterThan(listCalls));
  });

  it("restores the balance when the product no longer exists", async () => {
    stubApi([{ ...MUG }], () =>
      jsonResponse({ statusCode: 404, message: "Product A-100 not found" }, 404),
    );
    renderPage();
    const user = userEvent.setup();
    const dialog = await openAction(user, "Receive");
    await user.type(within(dialog).getByLabelText("Quantity"), "5");
    await waitFor(() => expect(submit(dialog)).toBeEnabled());

    await user.click(submit(dialog));

    expect(await findLiveMessage("alert")).toHaveTextContent("Product A-100 not found");
    expect(within(row()).getByText("12")).toBeInTheDocument();
  });

  it("says the server can't be reached when it is down, and restores the balance", async () => {
    stubApi([{ ...MUG }], () =>
      jsonResponse({ statusCode: 503, message: "database unavailable" }, 503),
    );
    renderPage();
    const user = userEvent.setup();
    const dialog = await openAction(user, "Receive");
    await user.type(within(dialog).getByLabelText("Quantity"), "5");
    await waitFor(() => expect(submit(dialog)).toBeEnabled());

    await user.click(submit(dialog));

    expect(await findLiveMessage("alert")).toHaveTextContent("Can't reach the server");
    expect(within(row()).getByText("12")).toBeInTheDocument();
  });

  it("returns focus to the button that opened it", async () => {
    stubApi([{ ...MUG }]);
    renderPage();
    const user = userEvent.setup();
    const dialog = await openAction(user, "Receive");

    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(rowActionOpener(MUG.name)).toHaveFocus();
  });

  it("closes on Escape without sending anything", async () => {
    const api = stubApi([{ ...MUG }]);
    renderPage();
    const user = userEvent.setup();
    await openAction(user, "Write off");

    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(posts(api)).toHaveLength(0);
  });

  it("turns Write off off when there is nothing in stock, but not Receive", async () => {
    stubApi([{ ...MUG }, { ...PEN }]);
    renderPage();
    await screen.findByText(PEN.name);

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: `Actions for ${PEN.name}` }));
    expect(await screen.findByRole("menuitem", { name: "Write off" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    expect(screen.getByRole("menuitem", { name: "Receive" })).not.toHaveAttribute("aria-disabled");
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: `Actions for ${MUG.name}` }));
    expect(await screen.findByRole("menuitem", { name: "Write off" })).not.toHaveAttribute(
      "aria-disabled",
    );
  });
});
