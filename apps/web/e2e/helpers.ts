import { expect, type Page } from "@playwright/test";

export const WEB_PORT = 3001;
/** The API the app under test really talks to: through the web origin's `/api` rewrite. */
export const webOrigin = `http://localhost:${WEB_PORT}`;
/** Where the web server's `/api` rewrite points when this run starts it. */
export const apiUrl = process.env.API_URL ?? "http://localhost:3000";

/** A SKU no earlier run used, in the `LETTERS-DIGITS` format. Tests never empty the tables. */
export function uniqueSku(prefix = "EEE"): string {
  const random = String(Math.floor(Math.random() * 1000)).padStart(3, "0");
  // 9 + 3 digits after "PPP-" keeps the SKU at a fixed 16 characters, so no SKU is a prefix of another.
  return `${prefix.slice(0, 3)}-${String(Date.now() % 1_000_000_000).padStart(9, "0")}${random}`;
}

/** Creates a product, then moves its stock, through the same `/api` the browser uses. */
export async function seedProduct(
  sku: string,
  name: string,
  movements: { action: "receive" | "ship"; qty: number; reason?: string }[] = [],
): Promise<void> {
  const post = async (path: string, body: unknown) => {
    const response = await fetch(`${webOrigin}/api${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`POST ${path} answered ${response.status}`);
  };
  await post("/products", { sku, name });
  for (const { action, qty, reason } of movements) {
    await post(`/products/${sku}/${action}`, { qty, ...(reason ? { reason } : {}) });
  }
}

/** The stock cell of the card for one SKU: the number itself, without the SKU or the name. */
export function balance(page: Page, sku: string) {
  return card(page, sku).getByTestId("balance");
}

/** The card whose SKU is exactly `sku`. */
export function card(page: Page, sku: string) {
  return page
    .getByRole("list", { name: "Products" })
    .getByRole("listitem")
    .filter({ has: page.getByText(sku, { exact: true }) });
}

/** Opens the list narrowed to one SKU, so the row to work on is the only one. */
export async function openFiltered(page: Page, sku: string): Promise<void> {
  await page.goto(`/?q=${encodeURIComponent(sku)}`);
  await expect(page.getByRole("list", { name: "Products" })).toContainText(sku);
}

/** A phone page must never scroll sideways. */
export async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}
