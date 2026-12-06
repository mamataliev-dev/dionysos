import { describe, expect, it } from "vitest";
import {
  createProductSchema,
  normalizeSku,
  pageQuerySchema,
  qtySchema,
  skuSchema,
  stockOperationSchema,
} from "./index";

describe("skuSchema", () => {
  it.each(["A-100", "a-100", "ABC-1", "Ab-12345678901234"])("accepts %s", (sku) => {
    expect(skuSchema.safeParse(sku).success).toBe(true);
  });

  it.each([
    ["no dash", "A100"],
    ["no digits", "A-"],
    ["no letters", "-100"],
    ["too short", "A-"],
    ["21 characters", "ABCDEFGHIJ-1234567890"],
    ["letters after digits", "A-1B"],
    ["space", "A -100"],
  ])("rejects %s", (_label, sku) => {
    expect(skuSchema.safeParse(sku).success).toBe(false);
  });

  it("accepts exactly 20 characters", () => {
    expect(skuSchema.safeParse("ABCDEFGHIJ-123456789").success).toBe(true);
  });

  it("keeps the case as entered", () => {
    expect(skuSchema.parse("a-100")).toBe("a-100");
  });

  it("normalizes to lower case for comparison", () => {
    expect(normalizeSku("A-100")).toBe(normalizeSku("a-100"));
  });
});

describe("qtySchema", () => {
  it.each([1, 5, 1000])("accepts %s", (qty) => {
    expect(qtySchema.safeParse(qty).success).toBe(true);
  });

  it.each([0, -1, 1.5, "3", null, Number.NaN])("rejects %s", (qty) => {
    expect(qtySchema.safeParse(qty).success).toBe(false);
  });
});

describe("stockOperationSchema", () => {
  it("accepts a qty without a reason", () => {
    expect(stockOperationSchema.safeParse({ qty: 2 }).success).toBe(true);
  });

  it("accepts a reason of 255 characters and rejects 256", () => {
    expect(stockOperationSchema.safeParse({ qty: 1, reason: "x".repeat(255) }).success).toBe(true);
    expect(stockOperationSchema.safeParse({ qty: 1, reason: "x".repeat(256) }).success).toBe(false);
  });
});

describe("createProductSchema", () => {
  it("accepts a valid product", () => {
    expect(createProductSchema.safeParse({ sku: "A-100", name: "Widget" }).success).toBe(true);
  });

  it("accepts an opening quantity of 0 or more, or none", () => {
    for (const qty of [undefined, 0, 1, 2147483647]) {
      expect(createProductSchema.safeParse({ sku: "A-100", name: "W", qty }).success).toBe(true);
    }
  });

  it("rejects an opening quantity above the 32-bit limit", () => {
    expect(
      createProductSchema.safeParse({ sku: "A-100", name: "W", qty: 2147483648 }).success,
    ).toBe(false);
  });

  it("rejects a negative or fractional opening quantity", () => {
    for (const qty of [-1, 2.5, "5"]) {
      expect(createProductSchema.safeParse({ sku: "A-100", name: "W", qty }).success).toBe(false);
    }
  });

  it("rejects an empty name and a missing sku", () => {
    expect(createProductSchema.safeParse({ sku: "A-100", name: "" }).success).toBe(false);
    expect(createProductSchema.safeParse({ name: "Widget" }).success).toBe(false);
  });

  it("accepts a name of 200 characters and rejects 201", () => {
    const parse = (name: string) => createProductSchema.safeParse({ sku: "A-100", name }).success;
    expect(parse("x".repeat(200))).toBe(true);
    expect(parse("x".repeat(201))).toBe(false);
  });

  it("rejects a NUL character in the name", () => {
    expect(createProductSchema.safeParse({ sku: "A-100", name: "a\0b" }).success).toBe(false);
  });
});

describe("stockOperationSchema reason", () => {
  it("rejects a NUL character", () => {
    expect(stockOperationSchema.safeParse({ qty: 1, reason: "a\0b" }).success).toBe(false);
  });
});

describe("pageQuerySchema", () => {
  it("applies defaults", () => {
    expect(pageQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
  });

  it("coerces query strings", () => {
    expect(pageQuerySchema.parse({ page: "2", pageSize: "50" })).toEqual({ page: 2, pageSize: 50 });
  });

  it("allows 100 and rejects 101", () => {
    expect(pageQuerySchema.safeParse({ pageSize: 100 }).success).toBe(true);
    expect(pageQuerySchema.safeParse({ pageSize: 101 }).success).toBe(false);
  });
});
