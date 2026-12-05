"use client";

import { useRef, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { Button, type ButtonVariant } from "@/components/ui/button";
import {
  AlertIcon,
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  HistoryIcon,
  LoaderIcon,
  MinusIcon,
  PlusIcon,
  SearchIcon,
} from "@/components/ui/icons";
import { QuantityInput } from "@/components/ui/quantity-input";
import { DialogActions, ResponsiveDialog } from "@/components/ui/responsive-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { TextInput } from "@/components/ui/text-input";
import { ToastView, useToast } from "@/components/ui/toast";

const colors = [
  ["bg", "bg-bg"],
  ["surface", "bg-surface"],
  ["border", "bg-border"],
  ["border-strong", "bg-border-strong"],
  ["text", "bg-text"],
  ["text-muted", "bg-text-muted"],
  ["accent", "bg-accent"],
  ["accent-hover", "bg-accent-hover"],
  ["accent-pressed", "bg-accent-pressed"],
  ["accent-tint", "bg-accent-tint"],
  ["on-accent", "bg-on-accent"],
  ["danger", "bg-danger"],
  ["danger-tint", "bg-danger-tint"],
  ["success", "bg-success"],
  ["success-tint", "bg-success-tint"],
] as const;

const textStyles = [
  ["text/title", "text-title", "Остатки на складе · Stock"],
  ["text/body", "text-body", "Кружка белая керамическая, 350 мл"],
  ["text/small", "text-small", "Letters, a dash, then digits, e.g. A-100"],
  ["text/caption", "text-caption", "05 Dec 2026, 14:32 · 200/255"],
  ["text/button", "text-button", "Receive 5   Write off 3"],
  ["text/qty", "text-qty tabular-nums", "1 208   0   12"],
  ["text/sku", "font-mono text-sku", "A-100   B-200   KRZ-0042"],
] as const;

const icons = [
  ["search", SearchIcon],
  ["plus", PlusIcon],
  ["minus", MinusIcon],
  ["x", CloseIcon],
  ["history", HistoryIcon],
  ["chevron-left", ChevronLeftIcon],
  ["chevron-right", ChevronRightIcon],
  ["circle-alert", AlertIcon],
  ["circle-check", CheckIcon],
  ["loader-circle", LoaderIcon],
] as const;

const buttonVariants: Array<[ButtonVariant, string]> = [
  ["primary", "Add product"],
  ["secondary", "Cancel"],
  ["receive", "Receive"],
  ["writeOff", "Write off"],
  ["link", "History"],
];

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4 border-b border-border py-8">
      <div>
        <h2 className="text-title">{title}</h2>
        {note && <p className="text-small text-text-muted">{note}</p>}
      </div>
      {children}
    </section>
  );
}

export default function PreviewPage() {
  const toast = useToast();
  const [retrying, setRetrying] = useState(false);
  const [dialog, setDialog] = useState<"write-off" | "receive" | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const quantityRef = useRef<HTMLInputElement>(null);

  function retry() {
    setRetrying(true);
    setTimeout(() => setRetrying(false), 1500);
  }

  function confirm() {
    setSubmitting(true);
    setTimeout(() => {
      setSubmitting(false);
      setDialog(null);
      toast.success(dialog === "receive" ? "Received 3 · A-100" : "Written off 3 · A-100");
    }, 1000);
  }

  return (
    <main className="mx-auto flex max-w-4xl flex-col px-4 pb-24 md:px-8">
      <header className="py-8">
        <h1 className="text-title">Base components</h1>
        <p className="text-small text-text-muted">
          A temporary page to compare each component with the Figma Components board. Resize across
          768 px to see the sheet become a dialog. Press and hold a button to see its pressed state.
        </p>
      </header>

      <Section
        title="Color"
        note="15 tokens. One accent, two semantic colors, everything else neutral."
      >
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-5">
          {colors.map(([name, className]) => (
            <li key={name} className="flex flex-col gap-2">
              <div className={`h-[72px] rounded-control border border-border ${className}`} />
              <span className="text-small">color/{name}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Typography" note="Inter (Latin and Cyrillic). JetBrains Mono for SKUs.">
        <ul className="flex flex-col">
          {textStyles.map(([name, className, sample]) => (
            <li
              key={name}
              className="flex flex-col gap-1 border-b border-border py-3 md:flex-row md:items-center md:gap-6"
            >
              <span className="w-40 shrink-0 font-mono text-sku text-accent">{name}</span>
              <span className={className}>{sample}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Icons" note="Lucide, 24 px, 2 px stroke. Color inherits text.">
        <ul className="flex flex-wrap gap-4">
          {icons.map(([name, Icon]) => (
            <li
              key={name}
              className="flex w-28 flex-col items-center gap-2 rounded-control border border-border pt-4 pb-3"
            >
              <Icon />
              <span className="text-caption text-text-muted">{name}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section
        title="Button"
        note="Rows: Primary, Secondary, Receive (+), Write off (−), Link. Columns: Default, Disabled, Loading."
      >
        <div className="flex flex-col gap-4">
          {buttonVariants.map(([variant, label]) => (
            <div key={variant} className="flex flex-wrap items-center gap-4">
              <Button variant={variant}>{label}</Button>
              <Button variant={variant} disabled>
                {label}
              </Button>
              <Button variant={variant} loading>
                {label}
              </Button>
            </div>
          ))}
        </div>
        <div className="flex gap-4">
          <Button variant="secondary" leadingIcon={<ChevronLeftIcon />}>
            Prev
          </Button>
          <Button variant="secondary" trailingIcon={<ChevronRightIcon />}>
            Next
          </Button>
        </div>
      </Section>

      <Section title="Badge" note="The words carry the meaning, the tint only supports them.">
        <div>
          <Badge />
        </div>
      </Section>

      <Section title="Skeleton" note="Sized to real content. Never a spinner on a blank page.">
        <div className="flex flex-wrap items-start gap-4">
          <Skeleton type="title" />
          <Skeleton type="body" />
          <Skeleton type="short" />
          <Skeleton type="qty" />
          <Skeleton type="button" />
        </div>
        <div className="flex max-w-[358px] items-start justify-between gap-4 rounded-container border border-border p-4">
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton type="title" stretch />
            <Skeleton type="short" />
          </div>
          <Skeleton type="qty" />
        </div>
      </Section>

      <Section title="Text input" note="Default, Focus (click it), Filled, Error, Disabled.">
        <div className="grid gap-6 md:grid-cols-2">
          <TextInput
            label="Name"
            placeholder="e.g. Кружка белая"
            hint="Shown in the product list"
          />
          <TextInput label="Name" defaultValue="Кружка белая" hint="Shown in the product list" />
          <TextInput label="Name" error="Enter a name" placeholder="e.g. Кружка белая" />
          <TextInput
            label="Name"
            disabled
            placeholder="e.g. Кружка белая"
            hint="Shown in the product list"
          />
        </div>
      </Section>

      <Section
        title="Quantity input"
        note='Large numeric field. "Max 12" is for Write off. Try 1.5 or 0: it is a text field, so they are kept.'
      >
        <div className="grid gap-6 md:grid-cols-2">
          <QuantityInput />
          <QuantityInput defaultValue="3" max={12} />
          <QuantityInput
            defaultValue="15"
            max={12}
            error="Only 12 in stock. You can't write off more"
          />
        </div>
      </Section>

      <Section title="Toast" note="Bottom-center, hides after about 4 seconds.">
        <div className="flex flex-col items-start gap-2">
          <ToastView kind="success" message="Written off 3 · A-100" />
          <ToastView kind="error" message="Only 10 in stock. You can't write off 12" />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => toast.success("Received 5 · A-100")}>
            Show success toast
          </Button>
          <Button
            variant="secondary"
            onClick={() => toast.error("Only 10 in stock. You can't write off 12")}
          >
            Show error toast
          </Button>
        </div>
      </Section>

      <Section
        title="Banner"
        note="Shown above the list when the API is down. Retry becomes Loading."
      >
        <Banner onRetry={retry} retrying={retrying} className="max-w-[358px]" />
      </Section>

      <Section
        title="Sheet and dialog"
        note="A bottom sheet below 768 px, a centered dialog from 768 px. Focus moves to the quantity, Escape closes."
      >
        <div className="flex flex-wrap gap-2">
          <Button variant="writeOff" onClick={() => setDialog("write-off")}>
            Write off
          </Button>
          <Button variant="receive" onClick={() => setDialog("receive")}>
            Receive
          </Button>
        </div>
      </Section>

      <ResponsiveDialog
        open={dialog !== null}
        onOpenChange={(open) => !open && !submitting && setDialog(null)}
        title={dialog === "receive" ? "Receive" : "Write off"}
        initialFocusRef={quantityRef}
        actions={
          <DialogActions>
            <Button variant="secondary" onClick={() => setDialog(null)} disabled={submitting}>
              Cancel
            </Button>
            <Button loading={submitting} onClick={confirm}>
              {dialog === "receive" ? "Receive 3" : "Write off 3"}
            </Button>
          </DialogActions>
        }
      >
        <div className="flex flex-col gap-1">
          <p className="text-button">Кружка белая</p>
          <p className="flex gap-3 text-small text-text-muted">
            <span className="font-mono text-sku">A-100</span>
            <span>In stock: 12</span>
          </p>
        </div>
        <QuantityInput
          ref={quantityRef}
          defaultValue="3"
          max={dialog === "write-off" ? 12 : undefined}
        />
        <TextInput label="Reason (optional)" placeholder="e.g. damaged in transit" />
      </ResponsiveDialog>
    </main>
  );
}
