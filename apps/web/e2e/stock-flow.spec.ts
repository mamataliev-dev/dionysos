import { expect, test } from "@playwright/test";
import {
  balance,
  card,
  expectNoHorizontalScroll,
  openFiltered,
  seedProduct,
  uniqueSku,
} from "./helpers";

test("add a product, then receive and write off", async ({ page }) => {
  const sku = uniqueSku();
  const name = `E2E item ${sku}`;

  // The SKU is new, so a search for it finds nothing yet.
  await page.goto(`/?q=${encodeURIComponent(sku)}`);
  await expect(page.getByRole("heading", { name: /No products match/ })).toBeVisible();

  await page.getByRole("button", { name: "Add product" }).first().click();
  const addDialog = page.getByRole("dialog", { name: "Add product" });
  await addDialog.getByLabel("SKU").fill(sku);
  await addDialog.getByLabel("Name").fill(name);
  await addDialog.getByRole("button", { name: "Add product" }).click();
  await expect(page.getByRole("status").filter({ hasText: `Added · ${sku}` })).toBeVisible();
  await expect(addDialog).toBeHidden();

  // The new product is listed with 0 in stock.
  await expect(card(page, sku)).toContainText(name);
  await expect(card(page, sku)).toContainText("Out of stock");
  await expect(balance(page, sku)).toHaveText("0");
  await expectNoHorizontalScroll(page);

  // Receive 5.
  await card(page, sku)
    .getByRole("button", { name: `Actions for ${name}` })
    .click();
  await page.getByRole("menuitem", { name: "Receive" }).click();
  const receive = page.getByRole("dialog", { name: "Receive" });
  await receive.getByLabel("Quantity").fill("5");
  await receive.getByLabel("Reason (optional)").fill("First delivery");
  await receive.getByRole("button", { name: "Receive", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: `Received 5 · ${sku}` })).toBeVisible();
  await expect(receive).toBeHidden();
  await expect(card(page, sku)).not.toContainText("Out of stock");
  await expect(balance(page, sku)).toHaveText("5");

  // Write off 2.
  await card(page, sku)
    .getByRole("button", { name: `Actions for ${name}` })
    .click();
  await page.getByRole("menuitem", { name: "Write off" }).click();
  const writeOff = page.getByRole("dialog", { name: "Write off" });
  await writeOff.getByLabel("Quantity").fill("2");
  await writeOff.getByRole("button", { name: "Write off", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: `Written off 2 · ${sku}` }),
  ).toBeVisible();
  await expect(writeOff).toBeHidden();
  await expect(balance(page, sku)).toHaveText("3");
});

test("writing off more than the stock shows the server's message and restores the balance", async ({
  page,
  request,
}) => {
  const sku = uniqueSku();
  const name = `E2E item ${sku}`;
  await seedProduct(sku, name, [{ action: "receive", qty: 3 }]);

  await openFiltered(page, sku);
  await expect(balance(page, sku)).toHaveText("3");

  // The form allows 3. A second "tab" then takes 2, so the page's balance is stale.
  await card(page, sku)
    .getByRole("button", { name: `Actions for ${name}` })
    .click();
  await page.getByRole("menuitem", { name: "Write off" }).click();
  const writeOff = page.getByRole("dialog", { name: "Write off" });
  await writeOff.getByLabel("Quantity").fill("3");
  expect((await request.post(`/api/products/${sku}/ship`, { data: { qty: 2 } })).ok()).toBe(true);
  await writeOff.getByRole("button", { name: "Write off", exact: true }).click();

  // The API refuses with 409. Its message is shown and the balance is the real one again.
  await expect(
    page.getByRole("alert").filter({ hasText: "Not enough stock: 1 available, 3 requested" }),
  ).toBeVisible();
  await expect(balance(page, sku)).toHaveText("1");
});
