"use client";

import { REASON_MAX_LENGTH } from "@dionysos/shared";
import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { QuantityInput } from "@/components/ui/quantity-input";
import { DialogActions, ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { TextInput } from "@/components/ui/text-input";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/cn";
import { errorMessage, isServerDown, SERVER_DOWN_MESSAGE } from "@/lib/api/errors";
import { useStockMutation } from "@/lib/api/use-stock-mutation";
import {
  QTY_EMPTY_MESSAGE,
  stockFormSchema,
  type StockFormOutput,
  type StockFormValues,
  type StockKind,
} from "./stock-form-schema";

const FORM_ID = "stock-form";

const COPY: Record<StockKind, { title: string; done: string }> = {
  receive: { title: "Receive", done: "Received" },
  ship: { title: "Write off", done: "Written off" },
};

export interface StockTarget {
  sku: string;
  name: string;
  kind: StockKind;
}

/**
 * The Receive and Write off sheet (phone) or dialog (desktop).
 *
 * `stock` is the balance the list shows now. It sets the "Max N" limit of a write-off. While a
 * request is on its way the list already shows the new balance, so the limit is kept as it was
 * when the request was sent. Mount it when an action is picked and unmount it on `onClose`.
 *
 * The quantity gets focus on open. Errors show as you type and the submit button stays off until
 * the form is valid. A request the server refuses closes the sheet, puts the old balance back
 * (see `useStockMutation`) and shows the server's message in a toast.
 */
export function StockDialog({
  target,
  stock,
  onClose,
  fallbackFocusRef,
}: {
  target: StockTarget;
  stock: number;
  onClose: () => void;
  /** Where focus goes if the button that opened the dialog is gone or disabled. */
  fallbackFocusRef?: RefObject<HTMLElement | null>;
}) {
  const { sku, name, kind } = target;
  const copy = COPY[kind];
  const toast = useToast();
  const mutation = useStockMutation();
  const pending = mutation.isPending;
  const qtyRef = useRef<HTMLInputElement | null>(null);

  const [limit, setLimit] = useState(stock);
  if (!pending && limit !== stock) setLimit(stock);

  const schema = useMemo(() => stockFormSchema(kind, limit), [kind, limit]);
  const {
    register,
    handleSubmit,
    trigger,
    control,
    formState: { errors, isValid },
  } = useForm<StockFormValues, unknown, StockFormOutput>({
    resolver: zodResolver(schema),
    mode: "onChange",
    defaultValues: { qty: "", reason: "" },
  });

  const { ref: registerQtyRef, ...qtyField } = register("qty");
  const reasonField = register("reason");
  const qtyText = useWatch({ control, name: "qty" });
  const reasonLength = useWatch({ control, name: "reason" }).trim().length;

  // Stock that changed while the sheet is open (a refetch) can make the typed number too big.
  useEffect(() => {
    if (qtyText.trim() !== "" && !pending) void trigger("qty");
    // Only the limit matters here. Typing already validates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [limit]);

  const qtyError = errors.qty?.message === QTY_EMPTY_MESSAGE ? undefined : errors.qty?.message;
  const reasonError = errors.reason?.message;
  const shownQty = isValid ? Number(qtyText.trim()) : null;
  const submitLabel = shownQty === null ? copy.title : `${copy.title} ${shownQty}`;

  const submit = handleSubmit(async (body) => {
    try {
      await mutation.mutateAsync({ sku, action: kind, body });
      toast.success(`${copy.done} ${body.qty} · ${sku}`);
    } catch (error) {
      toast.error(isServerDown(error) ? SERVER_DOWN_MESSAGE : errorMessage(error));
    }
    onClose();
  });

  return (
    <ResponsiveDialog
      open
      onOpenChange={(next) => {
        if (!next && !pending) onClose();
      }}
      title={copy.title}
      fallbackFocusRef={fallbackFocusRef}
      initialFocusRef={qtyRef}
      actions={
        <DialogActions>
          <Button variant="secondary" disabled={pending} onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={FORM_ID} loading={pending} disabled={!isValid && !pending}>
            {submitLabel}
          </Button>
        </DialogActions>
      }
    >
      <div className="flex flex-col gap-1">
        <p className="text-body font-semibold break-words text-text">{name}</p>
        <p className="text-small text-text-muted">
          <span className="font-mono text-sku">{sku}</span>
          <span className="ml-2">In stock: {limit}</span>
        </p>
      </div>
      <form id={FORM_ID} noValidate onSubmit={submit} className="flex flex-col gap-4">
        <QuantityInput
          {...qtyField}
          ref={(element) => {
            registerQtyRef(element);
            qtyRef.current = element;
          }}
          max={kind === "ship" ? limit : undefined}
          error={qtyError}
          disabled={pending}
        />
        <div className="flex flex-col gap-2">
          <TextInput
            {...reasonField}
            label="Reason (optional)"
            placeholder="e.g. damaged in transit"
            error={reasonError}
            disabled={pending}
            autoComplete="off"
          />
          <p
            aria-hidden="true"
            className={cn("text-right text-small", reasonError ? "text-danger" : "text-text-muted")}
          >
            {reasonLength}/{REASON_MAX_LENGTH}
          </p>
        </div>
      </form>
    </ResponsiveDialog>
  );
}
