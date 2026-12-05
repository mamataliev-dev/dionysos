"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { DialogActions, ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { QuantityInput } from "@/components/ui/quantity-input";
import { TextInput } from "@/components/ui/text-input";
import { useToast } from "@/components/ui/toast";
import { ApiError, errorMessage, isServerDown, SERVER_DOWN_MESSAGE } from "@/lib/api/errors";
import { useCreateProduct } from "@/lib/api/use-create-product";
import {
  addProductFormSchema,
  type AddProductFormOutput,
  type AddProductFormValues,
} from "./add-product-schema";

const FORM_ID = "add-product-form";

/**
 * The Add product sheet (phone) or dialog (desktop). The SKU gets focus on open. Empty, format
 * and length errors are shown on the fields. A duplicate SKU (409) is shown on the SKU field with
 * the API's message. Any other failure shows a banner in the dialog.
 */
export function AddProductDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const toast = useToast();
  const mutation = useCreateProduct();
  const [formError, setFormError] = useState<{ message: string; canRetry: boolean } | null>(null);
  const skuRef = useRef<HTMLInputElement | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors },
  } = useForm<AddProductFormValues, unknown, AddProductFormOutput>({
    resolver: zodResolver(addProductFormSchema),
    defaultValues: { sku: "", name: "", qty: "" },
  });

  const { ref: registerSkuRef, onChange: onSkuChange, ...skuField } = register("sku");
  const { onChange: onNameChange, ...nameField } = register("name");
  const { onChange: onQtyChange, ...qtyField } = register("qty");
  const pending = mutation.isPending;

  function clearStaleError() {
    if (!pending) setFormError(null);
  }

  function close() {
    onOpenChange(false);
    reset();
    mutation.reset();
    setFormError(null);
  }

  const submit = handleSubmit(async (values) => {
    try {
      const product = await mutation.mutateAsync(values);
      toast.success(`Added · ${product.sku}`);
      close();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setFormError(null);
        setError("sku", { type: "server", message: error.message }, { shouldFocus: true });
      } else {
        const down = isServerDown(error);
        setFormError({ message: down ? SERVER_DOWN_MESSAGE : errorMessage(error), canRetry: down });
      }
    }
  });

  return (
    <ResponsiveDialog
      open={open}
      onOpenChange={(next) => {
        if (next) onOpenChange(true);
        else if (!pending) close();
      }}
      title="Add product"
      description="Set the opening quantity, or leave it empty or 0 for no stock"
      initialFocusRef={skuRef}
      actions={
        <DialogActions>
          <Button variant="secondary" disabled={pending} onClick={close}>
            Cancel
          </Button>
          <Button type="submit" form={FORM_ID} loading={pending}>
            Add product
          </Button>
        </DialogActions>
      }
    >
      <form id={FORM_ID} noValidate onSubmit={submit} className="flex flex-col gap-4">
        {formError && (
          <Banner
            message={formError.message}
            onRetry={formError.canRetry ? () => void submit() : undefined}
            retrying={pending}
          />
        )}
        <TextInput
          {...skuField}
          onChange={(event) => {
            clearStaleError();
            return onSkuChange(event);
          }}
          ref={(element) => {
            registerSkuRef(element);
            skuRef.current = element;
          }}
          label="SKU"
          placeholder="A-100"
          hint="Letters, a dash, then digits, e.g. A-100"
          hintWithError
          error={errors.sku?.message}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
        />
        <TextInput
          {...nameField}
          onChange={(event) => {
            clearStaleError();
            return onNameChange(event);
          }}
          label="Name"
          placeholder="e.g. Кружка белая"
          error={errors.name?.message}
          autoComplete="off"
        />
        <QuantityInput
          {...qtyField}
          onChange={(event) => {
            clearStaleError();
            return onQtyChange(event);
          }}
          // register() types `max` as string | number, which QuantityInput does not accept.
          max={undefined}
          label="Quantity (optional)"
          error={errors.qty?.message}
        />
      </form>
    </ResponsiveDialog>
  );
}
