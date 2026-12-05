import { expect, test } from "@playwright/test";
import { expectNoHorizontalScroll, openFiltered, seedProduct, uniqueSku } from "./helpers";

test("the history opens and lists the movements with their reasons, newest first", async ({
  page,
}) => {
  const sku = uniqueSku("HIS");
  const name = `History item ${sku}`;
  await seedProduct(sku, name, [
    { action: "receive", qty: 10, reason: "Opening delivery" },
    { action: "ship", qty: 4, reason: "Damaged in transit" },
    { action: "receive", qty: 1 },
  ]);

  await openFiltered(page, sku);
  await page
    .getByRole("list", { name: "Products" })
    .getByRole("button", { name: `Actions for ${name}` })
    .click();
  await page.getByRole("menuitem", { name: "History" }).click();

  const dialog = page.getByRole("dialog", { name: "History" });
  const rows = dialog.getByRole("listitem");
  await expect(rows).toHaveCount(3);

  // Newest first: the last movement is on top and the first one at the bottom.
  await expect(rows.nth(0)).toContainText("Balance after: 7");
  await expect(rows.nth(1)).toContainText("Balance after: 6");
  await expect(rows.nth(1)).toContainText("Damaged in transit");
  await expect(rows.nth(2)).toContainText("Balance after: 10");
  await expect(rows.nth(2)).toContainText("Opening delivery");
  await expectNoHorizontalScroll(page);
});
