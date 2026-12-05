import { describe, expect, it } from "vitest";
import {
  overStockMessage,
  QTY_EMPTY_MESSAGE,
  QTY_POSITIVE_MESSAGE,
  QTY_TOO_LARGE_MESSAGE,
  QTY_WHOLE_MESSAGE,
  REASON_LENGTH_MESSAGE,
  stockFormSchema,
} from "./stock-form-schema";

function messages(kind: "receive" | "ship", stock: number, qty: string, reason = "") {
  const result = stockFormSchema(kind, stock).safeParse({ qty, reason });
  if (result.success) return null;
  return Object.fromEntries(
    result.error.issues.map((issue) => [String(issue.path[0]), issue.message]),
  );
}

describe("stockFormSchema", () => {
  it("turns valid text into the body that is sent", () => {
    expect(stockFormSchema("receive", 0).parse({ qty: " 5 ", reason: "" })).toEqual({ qty: 5 });
    expect(stockFormSchema("receive", 0).parse({ qty: "5", reason: "  Поставка  " })).toEqual({
      qty: 5,
      reason: "Поставка",
    });
  });

  it("has no message for an empty quantity, but is not valid", () => {
    expect(messages("receive", 12, "")).toEqual({ qty: QTY_EMPTY_MESSAGE });
    expect(messages("receive", 12, "   ")).toEqual({ qty: QTY_EMPTY_MESSAGE });
  });

  it.each(["0", "-1", "-0", "0.0", "-2.5"])("rejects %s as not greater than 0", (qty) => {
    expect(messages("receive", 12, qty)).toEqual({ qty: QTY_POSITIVE_MESSAGE });
  });

  it.each(["2.5", "2,5", "abc", "1e3", "3 4", "+3"])("rejects %s as not a whole number", (qty) => {
    expect(messages("receive", 12, qty)).toEqual({ qty: QTY_WHOLE_MESSAGE });
  });

  it("rejects a quantity beyond the API's 32-bit limit", () => {
    expect(messages("receive", 12, "99999999999999999999")).toEqual({ qty: QTY_TOO_LARGE_MESSAGE });
    expect(messages("receive", 12, "3000000000")).toEqual({ qty: QTY_TOO_LARGE_MESSAGE });
    expect(messages("receive", 12, "2147483647")).toBeNull();
  });

  it("measures the reason after trimming, as it is sent", () => {
    const reason = `${"a".repeat(255)} `;
    expect(messages("receive", 12, "1", reason)).toBeNull();
  });

  it("limits a write-off to the stock, but not a receive", () => {
    expect(messages("ship", 12, "12")).toBeNull();
    expect(messages("ship", 12, "15")).toEqual({ qty: overStockMessage(12) });
    expect(messages("receive", 12, "15")).toBeNull();
  });

  it("lets nothing be written off from an empty shelf", () => {
    expect(messages("ship", 0, "1")).toEqual({ qty: overStockMessage(0) });
  });

  it("allows a reason of 255 characters and rejects 256", () => {
    expect(messages("receive", 0, "1", "я".repeat(255))).toBeNull();
    expect(messages("receive", 0, "1", "я".repeat(256))).toEqual({ reason: REASON_LENGTH_MESSAGE });
  });

  it("reports the quantity and the reason together", () => {
    expect(messages("ship", 2, "5", "x".repeat(256))).toEqual({
      qty: overStockMessage(2),
      reason: REASON_LENGTH_MESSAGE,
    });
  });
});
