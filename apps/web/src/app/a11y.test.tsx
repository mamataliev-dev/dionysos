import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "vitest-axe";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ProductsPage } from "@/components/products/products-page";
import { jsonResponse, mockViewport, pickRowAction } from "@/test-utils";
import { Providers } from "./providers";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const movements = [
  {
    id: 2,
    type: "SHIP",
    qty: 3,
    balanceAfter: 9,
    reason: "Damaged",
    createdAt: "2026-05-01T10:00:00.000Z",
  },
  {
    id: 1,
    type: "RECEIVE",
    qty: 12,
    balanceAfter: 12,
    reason: null,
    createdAt: "2026-04-30T09:00:00.000Z",
  },
];

// axe probes canvas support, which jsdom does not have, and logs a warning each time.
beforeAll(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      url.includes("/history")
        ? jsonResponse({ items: movements, total: 2 })
        : jsonResponse({
            items: [
              {
                sku: "A-100",
                name: "Кружка белая",
                qty: 12,
                createdAt: "2026-12-05T10:00:00.000Z",
                updatedAt: "2026-12-06T09:30:00.000Z",
              },
              {
                sku: "A-101",
                name: "Ручка гелевая синяя",
                qty: 0,
                createdAt: "2026-12-05T10:00:00.000Z",
                updatedAt: "2026-12-06T09:30:00.000Z",
              },
            ],
            total: 2,
          }),
    ),
  );
});

afterEach(() => vi.unstubAllGlobals());

// Colour contrast needs real layout and styles, which jsdom does not have. It is checked
// against the Contrast board in contrast.test.ts, and in the browser.
const run = (container: Element) =>
  axe(container, { rules: { "color-contrast": { enabled: false } } });

describe.each([
  ["phone", false],
  ["desktop", true],
])("Accessibility on %s", (_name, desktop) => {
  const renderPage = () =>
    render(
      <Providers>
        <ProductsPage />
      </Providers>,
    );

  it("has no violations in the product list", async () => {
    mockViewport(desktop);
    const { container } = renderPage();
    await screen.findByText("Кружка белая");

    expect((await run(container)).violations).toEqual([]);
  });

  it("has no violations with the add, receive and history dialogs open", async () => {
    mockViewport(desktop);
    renderPage();
    await screen.findByText("Кружка белая");

    await userEvent.click(screen.getByRole("button", { name: "Add product" }));
    expect((await run(await screen.findByRole("dialog"))).violations).toEqual([]);
    await userEvent.keyboard("{Escape}");

    await pickRowAction(userEvent.setup(), "Receive", "Кружка белая");
    expect((await run(await screen.findByRole("dialog"))).violations).toEqual([]);
    await userEvent.keyboard("{Escape}");

    await pickRowAction(userEvent.setup(), "History", "Кружка белая");
    await screen.findByText("Damaged");
    expect((await run(screen.getByRole("dialog"))).violations).toEqual([]);
  });
});
