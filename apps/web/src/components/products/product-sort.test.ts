import { describe, expect, it } from "vitest";
import { nextSort } from "./product-sort";

describe("nextSort", () => {
  it("flips the direction of the active column", () => {
    expect(nextSort({ sort: "sku", dir: "asc" }, "sku")).toEqual({ sort: "sku", dir: "desc" });
    expect(nextSort({ sort: "sku", dir: "desc" }, "sku")).toEqual({ sort: "sku", dir: "asc" });
  });

  it("starts another column ascending", () => {
    expect(nextSort({ sort: "sku", dir: "desc" }, "qty")).toEqual({ sort: "qty", dir: "asc" });
  });
});
