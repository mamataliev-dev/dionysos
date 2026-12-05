import { SKU_MAX_LENGTH, SKU_MIN_LENGTH } from "@dionysos/shared";
import { describe, expect, it } from "vitest";
import { addProductFormSchema, ENTER_NAME_MESSAGE, ENTER_SKU_MESSAGE } from "./add-product-schema";

function messages(sku: string, name: string) {
  const result = addProductFormSchema.safeParse({ sku, name });
  if (result.success) return null;
  return Object.fromEntries(result.error.issues.map((i) => [String(i.path[0]), i.message]));
}

describe("addProductFormSchema", () => {
  it("trims both fields, and the result is what is sent", () => {
    expect(addProductFormSchema.parse({ sku: " A-100 ", name: "  Mug " })).toEqual({
      sku: "A-100",
      name: "Mug",
    });
  });

  it("asks for a SKU and a name when they are empty or blank", () => {
    expect(messages("", "  ")).toEqual({ sku: ENTER_SKU_MESSAGE, name: ENTER_NAME_MESSAGE });
  });

  it("rejects a SKU that is not LETTERS-DIGITS", () => {
    expect(messages("A100", "Mug")).toHaveProperty("sku");
    expect(messages("A-", "Mug")).toHaveProperty("sku");
  });

  it("limits the SKU to the shared minimum and maximum length", () => {
    const sku = (length: number) => `A-${"1".repeat(length - 2)}`;
    expect(messages(sku(SKU_MIN_LENGTH - 1), "Mug")).toHaveProperty("sku");
    expect(messages(sku(SKU_MIN_LENGTH), "Mug")).toBeNull();
    expect(messages(sku(SKU_MAX_LENGTH), "Mug")).toBeNull();
    expect(messages(sku(SKU_MAX_LENGTH + 1), "Mug")).toHaveProperty("sku");
  });
});
