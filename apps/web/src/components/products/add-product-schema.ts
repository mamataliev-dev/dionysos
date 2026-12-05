import { QTY_MAX, createProductSchema } from "@dionysos/shared";
import { z } from "zod";
import { QTY_TOO_LARGE_MESSAGE, QTY_WHOLE_MESSAGE } from "./stock-form-schema";

export const ENTER_SKU_MESSAGE = "Enter a SKU";
export const ENTER_NAME_MESSAGE = "Enter a name";
export const QTY_NEGATIVE_MESSAGE = "Quantity can't be negative";

/**
 * The opening quantity is text, so the form can say why a value is wrong. Empty and 0 both mean
 * no stock: the result is then `undefined` and the field is not sent.
 */
const openingQtySchema = z
  .string()
  .optional()
  .transform((value, ctx): number | undefined => {
    const text = (value ?? "").trim();
    if (text === "") return undefined;
    const fail = (message: string) => {
      ctx.issues.push({ code: "custom", message, input: value });
      return z.NEVER;
    };
    if (/^\d+$/.test(text)) {
      const qty = Number(text);
      if (qty > QTY_MAX) return fail(QTY_TOO_LARGE_MESSAGE);
      return qty === 0 ? undefined : qty;
    }
    if (/^-\d+$/.test(text) || (/^-\d*[.,]\d+$/.test(text) && Number(text.replace(",", ".")) < 0)) {
      return fail(QTY_NEGATIVE_MESSAGE);
    }
    return fail(QTY_WHOLE_MESSAGE);
  });

/**
 * The rules of the Add product form. Only the messages for an empty field are local, because the
 * design words them differently from the API. Everything else comes from `createProductSchema`
 * in `@dionysos/shared`, so the rules stay the same as the API's. Values are trimmed, and the result is what is sent.
 */
export const addProductFormSchema = z
  .object({
    sku: z.string().trim().min(1, ENTER_SKU_MESSAGE),
    name: z.string().trim().min(1, ENTER_NAME_MESSAGE),
    qty: openingQtySchema,
  })
  // No `qty` key at all when there is no opening stock, so the body stays { sku, name }.
  .transform(({ qty, ...rest }) => (qty === undefined ? rest : { ...rest, qty }))
  .pipe(createProductSchema);

export type AddProductFormValues = z.input<typeof addProductFormSchema>;
export type AddProductFormOutput = z.output<typeof addProductFormSchema>;
