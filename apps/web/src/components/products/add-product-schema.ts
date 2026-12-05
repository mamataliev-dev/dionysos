import { createProductSchema } from "@dionysos/shared";
import { z } from "zod";

export const ENTER_SKU_MESSAGE = "Enter a SKU";
export const ENTER_NAME_MESSAGE = "Enter a name";

/**
 * The rules of the Add product form. Only the messages for an empty field are local, because the
 * design words them differently from the API. Everything else comes from `createProductSchema`
 * in `@dionysos/shared`, so the rules stay the same as the API's. Values are trimmed, and the result is what is sent.
 */
export const addProductFormSchema = z
  .object({
    sku: z.string().trim().min(1, ENTER_SKU_MESSAGE),
    name: z.string().trim().min(1, ENTER_NAME_MESSAGE),
  })
  .pipe(createProductSchema);

export type AddProductFormValues = z.input<typeof addProductFormSchema>;
export type AddProductFormOutput = z.output<typeof addProductFormSchema>;
