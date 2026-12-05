import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Providers } from "@/app/providers";
import { findLiveMessage, jsonResponse, mockViewport } from "@/test-utils";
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

/** A small API: lists the catalog and creates products, with a 409 for a duplicate SKU. */
function stubApi(catalog: Catalog, createResponse?: () => Response | Promise<Response>) {
  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      if (createResponse) return createResponse();
      const body = JSON.parse(String(init.body)) as { sku: string; name: string; qty?: number };
      if (catalog.some((p) => p.sku.toLowerCase() === body.sku.toLowerCase())) {
        return jsonResponse(
          { statusCode: 409, message: `A product with SKU ${body.sku} already exists` },
          409,
        );
      }
      const product = {
        ...body,
        qty: body.qty ?? 0,
        createdAt: "2026-12-05T10:00:00.000Z",
        updatedAt: "2026-12-06T09:30:00.000Z",
      };
      catalog.push(product);
      return jsonResponse(product, 201);
    }
    return jsonResponse({ items: catalog, total: catalog.length });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const posts = (mock: ReturnType<typeof stubApi>) =>
  mock.mock.calls.filter(([, init]) => init?.method === "POST");

async function openDialog(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: "Add product" }));
  return screen.findByRole("dialog", { name: "Add product" });
}

function renderPage() {
  return render(
    <Providers>
      <ProductsPage />
    </Providers>,
  );
}

beforeEach(() => vi.unstubAllGlobals());
afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

describe.each([
  ["phone", false],
  ["desktop", true],
])("Add product on %s", (_name, desktop) => {
  beforeEach(() => {
    mockViewport(desktop);
  });

  it("opens with the SKU focused and the hint visible", async () => {
    stubApi([
      {
        sku: "A-100",
        name: "Кружка белая",
        qty: 24,
        createdAt: "2026-12-05T10:00:00.000Z",
        updatedAt: "2026-12-06T09:30:00.000Z",
      },
    ]);
    renderPage();
    const dialog = await openDialog(userEvent.setup());

    expect(within(dialog).getByLabelText("SKU")).toHaveFocus();
    expect(
      within(dialog).getByText("Set the opening quantity, or leave it empty or 0 for no stock"),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText("Letters, a dash, then digits, e.g. A-100"),
    ).toBeInTheDocument();
  });

  it("sends the opening quantity with the product", async () => {
    const fetchMock = stubApi([]);
    renderPage();
    const user = userEvent.setup();
    const dialog = await openDialog(user);
    await user.type(within(dialog).getByLabelText("SKU"), "A-100");
    await user.type(within(dialog).getByLabelText("Name"), "Кружка");
    await user.type(within(dialog).getByLabelText("Quantity (optional)"), "5");
    await user.click(within(dialog).getByRole("button", { name: "Add product" }));

    await waitFor(() => expect(posts(fetchMock)).toHaveLength(1));
    expect(JSON.parse(String(posts(fetchMock)[0]?.[1]?.body))).toEqual({
      sku: "A-100",
      name: "Кружка",
      qty: 5,
    });
  });

  it("sends no quantity when it is left empty or 0", async () => {
    const fetchMock = stubApi([]);
    renderPage();
    const user = userEvent.setup();
    const dialog = await openDialog(user);
    await user.type(within(dialog).getByLabelText("SKU"), "A-100");
    await user.type(within(dialog).getByLabelText("Name"), "Кружка");
    await user.type(within(dialog).getByLabelText("Quantity (optional)"), "0");
    await user.click(within(dialog).getByRole("button", { name: "Add product" }));

    await waitFor(() => expect(posts(fetchMock)).toHaveLength(1));
    expect(JSON.parse(String(posts(fetchMock)[0]?.[1]?.body))).toEqual({
      sku: "A-100",
      name: "Кружка",
    });
  });

  it("rejects a negative quantity and sends nothing", async () => {
    const fetchMock = stubApi([]);
    renderPage();
    const user = userEvent.setup();
    const dialog = await openDialog(user);
    await user.type(within(dialog).getByLabelText("SKU"), "A-100");
    await user.type(within(dialog).getByLabelText("Name"), "Кружка");
    await user.type(within(dialog).getByLabelText("Quantity (optional)"), "-1");
    await user.click(within(dialog).getByRole("button", { name: "Add product" }));

    expect(await within(dialog).findByText("Quantity can't be negative")).toBeInTheDocument();
    expect(posts(fetchMock)).toHaveLength(0);
  });

  it("shows both empty-field messages and sends nothing", async () => {
    const fetchMock = stubApi([]);
    renderPage();
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await user.click(within(dialog).getByRole("button", { name: "Add product" }));

    expect(await within(dialog).findByText("Enter a SKU")).toBeInTheDocument();
    expect(within(dialog).getByText("Enter a name")).toBeInTheDocument();
    // The hint stays under the SKU error, as in the design.
    expect(
      within(dialog).getByText("Letters, a dash, then digits, e.g. A-100"),
    ).toBeInTheDocument();
    expect(posts(fetchMock)).toHaveLength(0);
  });

  it("shows the format and the length messages", async () => {
    stubApi([]);
    renderPage();
    const user = userEvent.setup();
    const dialog = await openDialog(user);
    const sku = within(dialog).getByLabelText("SKU");
    await user.type(within(dialog).getByLabelText("Name"), "Кружка");

    await user.type(sku, "A100");
    await user.click(within(dialog).getByRole("button", { name: "Add product" }));
    expect(
      await within(dialog).findByText(/SKU must look like A-100: letters, a dash, then digits/),
    ).toBeInTheDocument();

    await user.clear(sku);
    await user.type(sku, "A-");
    await user.click(within(dialog).getByRole("button", { name: "Add product" }));
    expect(
      await within(dialog).findByText("SKU must be at least 3 characters"),
    ).toBeInTheDocument();

    await user.clear(sku);
    await user.type(sku, "ABCDEFGHIJ-1234567890");
    await user.click(within(dialog).getByRole("button", { name: "Add product" }));
    expect(
      await within(dialog).findByText("SKU must be at most 20 characters"),
    ).toBeInTheDocument();
  });

  it("puts the API's message for a duplicate SKU on the SKU field, and lets the user fix it", async () => {
    const fetchMock = stubApi([
      {
        sku: "A-100",
        name: "Кружка белая",
        qty: 24,
        createdAt: "2026-12-05T10:00:00.000Z",
        updatedAt: "2026-12-06T09:30:00.000Z",
      },
    ]);
    renderPage();
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await user.type(within(dialog).getByLabelText("SKU"), "a-100");
    await user.type(within(dialog).getByLabelText("Name"), "Кружка белая");
    await user.click(within(dialog).getByRole("button", { name: "Add product" }));

    expect(
      await within(dialog).findByText("A product with SKU a-100 already exists"),
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText("SKU")).toHaveAttribute("aria-invalid", "true");
    expect(within(dialog).getByLabelText("SKU")).toHaveFocus();
    expect(within(dialog).getByLabelText("Name")).toHaveValue("Кружка белая");

    await user.clear(within(dialog).getByLabelText("SKU"));
    await user.type(within(dialog).getByLabelText("SKU"), "B-200");
    await user.click(within(dialog).getByRole("button", { name: "Add product" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(posts(fetchMock)).toHaveLength(2);
  });

  it("trims what it sends, then closes, shows the toast and refetches the list", async () => {
    const fetchMock = stubApi([
      {
        sku: "A-100",
        name: "Кружка белая",
        qty: 24,
        createdAt: "2026-12-05T10:00:00.000Z",
        updatedAt: "2026-12-06T09:30:00.000Z",
      },
    ]);
    renderPage();
    const user = userEvent.setup();
    const trigger = await screen.findByRole("button", { name: "Add product" });
    const dialog = await openDialog(user);

    await user.type(within(dialog).getByLabelText("SKU"), "  B-200 ");
    await user.type(within(dialog).getByLabelText("Name"), "  Чайник электрический  ");
    await user.click(within(dialog).getByRole("button", { name: "Add product" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(JSON.parse(String(posts(fetchMock)[0]?.[1]?.body))).toEqual({
      sku: "B-200",
      name: "Чайник электрический",
    });
    expect(await findLiveMessage("status")).toHaveTextContent("Added · B-200");
    expect(await screen.findByText("Чайник электрический")).toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("starts empty the next time it opens", async () => {
    stubApi([]);
    renderPage();
    const user = userEvent.setup();
    let dialog = await openDialog(user);

    await user.type(within(dialog).getByLabelText("Name"), "draft");
    await user.click(within(dialog).getByRole("button", { name: "Add product" }));
    await within(dialog).findByText("Enter a SKU");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    dialog = await openDialog(user);
    expect(within(dialog).getByLabelText("Name")).toHaveValue("");
    expect(within(dialog).queryByText("Enter a SKU")).not.toBeInTheDocument();
  });

  it("keeps the dialog open and does not send twice while saving", async () => {
    let finish: (response: Response) => void = () => {};
    const fetchMock = stubApi([], () => new Promise<Response>((resolve) => (finish = resolve)));
    renderPage();
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await user.type(within(dialog).getByLabelText("SKU"), "B-200");
    await user.type(within(dialog).getByLabelText("Name"), "Чайник");
    const submit = within(dialog).getByRole("button", { name: "Add product" });
    await user.click(submit);
    await user.click(submit);
    await user.keyboard("{Escape}");

    expect(posts(fetchMock)).toHaveLength(1);
    expect(submit).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    finish(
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
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("shows 'Can't reach the server' with Retry when the API is down, and keeps the input", async () => {
    let down = true;
    stubApi([], () =>
      down
        ? jsonResponse({ statusCode: 503, message: "database unavailable" }, 503)
        : jsonResponse(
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
    renderPage();
    const user = userEvent.setup();
    const dialog = await openDialog(user);

    await user.type(within(dialog).getByLabelText("SKU"), "B-200");
    await user.type(within(dialog).getByLabelText("Name"), "Чайник");
    await user.click(within(dialog).getByRole("button", { name: "Add product" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Can't reach the server");
    expect(within(dialog).getByLabelText("SKU")).toHaveValue("B-200");

    down = false;
    await user.click(within(dialog).getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
