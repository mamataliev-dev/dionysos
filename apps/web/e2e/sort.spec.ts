import { expect, test, type Page } from "@playwright/test";
import { openFiltered, seedProduct, uniqueSku } from "./helpers";

async function namesInOrder(page: Page): Promise<string[]> {
  const cards = page.getByRole("list", { name: "Products" }).getByRole("listitem");
  const texts = await cards.allInnerTexts();
  return texts.map((text) => text.split("\n")[0] ?? "");
}

test("the list sorts by name and by stock, in both directions", async ({ page }) => {
  // Three products that share one SKU prefix, so a search for it finds just these.
  const base = uniqueSku("SRT").slice(0, -3);
  await seedProduct(`${base}001`, "Bravo mug", [{ action: "receive", qty: 5 }]);
  await seedProduct(`${base}002`, "Alpha pen", [{ action: "receive", qty: 1 }]);
  await seedProduct(`${base}003`, "Charlie cup", [{ action: "receive", qty: 3 }]);
  await openFiltered(page, base);

  // The default is SKU, ascending.
  expect(await namesInOrder(page)).toEqual(["Bravo mug", "Alpha pen", "Charlie cup"]);

  await page.getByLabel("Sort by").selectOption("name");
  await expect.poll(() => namesInOrder(page)).toEqual(["Alpha pen", "Bravo mug", "Charlie cup"]);

  await page.getByRole("button", { name: "Ascending, switch to descending" }).click();
  await expect.poll(() => namesInOrder(page)).toEqual(["Charlie cup", "Bravo mug", "Alpha pen"]);

  await page.getByLabel("Sort by").selectOption("qty");
  await expect.poll(() => namesInOrder(page)).toEqual(["Bravo mug", "Charlie cup", "Alpha pen"]);
});
