import { REASON_MAX_LENGTH, stockOperationSchema, type StockOperation } from "@dionysos/shared";
import { z } from "zod";

export type StockKind = "receive" | "ship";

/** Not shown: the submit button is disabled while the field is empty, as in the design. */
export const QTY_EMPTY_MESSAGE = "Enter a quantity";
export const QTY_POSITIVE_MESSAGE = "Quantity must be greater than 0";
export const QTY_TOO_LARGE_MESSAGE = "Quantity is too large";
export const QTY_WHOLE_MESSAGE = "Quantity must be a whole number";
export const REASON_LENGTH_MESSAGE = `Reason can be up to ${REASON_MAX_LENGTH} characters`;

/** The API stores the balance as a 32-bit integer. */
const QTY_MAX = 2_147_483_647;

export const overStockMessage = (stock: number) =>
  `Only ${stock} in stock. You can't write off more`;

export interface StockFormValues {
  qty: string;
  reason: string;
}

/**
 * The rules of the Receive and Write off form. The fields are text, so the form can say why a
 * value is wrong instead of the browser dropping characters. An empty quantity has no message: the
 * submit button stays disabled, as in the design. A write-off cannot be more than `stock`. The
 * result is the body that is sent, and goes through `stockOperationSchema` from `@dionysos/shared`
 * so the API's rules stay the same.
 */
export function stockFormSchema(kind: StockKind, stock: number) {
  return z
    .object({ qty: z.string(), reason: z.string() })
    .transform((values, ctx): StockOperation => {
      const fail = (path: "qty" | "reason", message: string) => {
        ctx.issues.push({ code: "custom", message, input: values[path], path: [path] });
      };

      const text = values.qty.trim();
      let qty = Number.NaN;
      if (text === "") {
        fail("qty", QTY_EMPTY_MESSAGE);
      } else if (/^-?\d+$/.test(text)) {
        qty = Number(text);
        if (qty < 1) fail("qty", QTY_POSITIVE_MESSAGE);
        else if (qty > QTY_MAX) fail("qty", QTY_TOO_LARGE_MESSAGE);
        else if (kind === "ship" && qty > stock) fail("qty", overStockMessage(stock));
      } else if (/^-?\d*[.,]\d+$/.test(text) && Number(text.replace(",", ".")) <= 0) {
        fail("qty", QTY_POSITIVE_MESSAGE);
      } else {
        fail("qty", QTY_WHOLE_MESSAGE);
      }

      const reason = values.reason.trim();
      if (reason.length > REASON_MAX_LENGTH) fail("reason", REASON_LENGTH_MESSAGE);

      if (ctx.issues.length > 0) return z.NEVER;
      const result = stockOperationSchema.safeParse(reason === "" ? { qty } : { qty, reason });
      if (!result.success) {
        // The shared rules moved ahead of the form's own checks: show them instead of throwing.
        for (const issue of result.error.issues) {
          ctx.issues.push({
            code: "custom",
            message: issue.message,
            input: values.qty,
            path: issue.path,
          });
        }
        return z.NEVER;
      }
      return result.data;
    });
}

export type StockFormOutput = z.output<ReturnType<typeof stockFormSchema>>;
