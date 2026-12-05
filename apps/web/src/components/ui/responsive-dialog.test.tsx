import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useRef, useState } from "react";
import { describe, expect, it } from "vitest";
import { Button } from "./button";
import { QuantityInput } from "./quantity-input";
import { DialogActions, ResponsiveDialog } from "./responsive-dialog";

function Harness({
  withFocusRef = true,
  description,
}: {
  withFocusRef?: boolean;
  description?: string;
}) {
  const [open, setOpen] = useState(false);
  const quantity = useRef<HTMLInputElement>(null);

  return (
    <>
      <button onClick={() => setOpen(true)}>Open</button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title="Write off"
        description={description}
        initialFocusRef={withFocusRef ? quantity : undefined}
        actions={
          <DialogActions>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button>Write off 3</Button>
          </DialogActions>
        }
      >
        <QuantityInput ref={quantity} max={12} />
      </ResponsiveDialog>
    </>
  );
}

async function openDialog() {
  await userEvent.click(screen.getByRole("button", { name: "Open" }));
  return screen.findByRole("dialog", { name: "Write off" });
}

describe("ResponsiveDialog", () => {
  it("is closed until it is opened", () => {
    render(<Harness />);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens a dialog named by its title, with its content and actions", async () => {
    render(<Harness />);

    const dialog = await openDialog();

    expect(within(dialog).getByLabelText("Quantity")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Write off 3" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Close" })).toBeInTheDocument();
  });

  it("moves focus to the field it was told to, not to the close button", async () => {
    render(<Harness />);

    const dialog = await openDialog();

    await waitFor(() => expect(within(dialog).getByLabelText("Quantity")).toHaveFocus());
  });

  it("closes on Escape and returns focus to the button that opened it", async () => {
    render(<Harness />);
    await openDialog();

    await userEvent.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Open" })).toHaveFocus();
  });

  it("closes without an error when the opener was removed while it was open", async () => {
    function RemovableOpener() {
      const [open, setOpen] = useState(false);
      const [showOpener, setShowOpener] = useState(true);
      return (
        <>
          {showOpener && <button onClick={() => setOpen(true)}>Open</button>}
          <ResponsiveDialog open={open} onOpenChange={setOpen} title="Write off">
            <Button onClick={() => setShowOpener(false)}>Remove opener</Button>
          </ResponsiveDialog>
        </>
      );
    }
    render(<RemovableOpener />);
    const dialog = await openDialog();
    await userEvent.click(within(dialog).getByRole("button", { name: "Remove opener" }));

    await userEvent.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("puts focus on <main> when the opener turned disabled while the dialog was open", async () => {
    // Write off is disabled once the stock is 0, and a disabled button cannot take focus.
    function DisabledOpener() {
      const [open, setOpen] = useState(false);
      const [disabled, setDisabled] = useState(false);
      const mainRef = useRef<HTMLElement>(null);
      return (
        <main ref={mainRef} tabIndex={-1}>
          <button aria-disabled={disabled} onClick={() => setOpen(true)}>
            Open
          </button>
          <ResponsiveDialog
            open={open}
            onOpenChange={setOpen}
            title="Write off"
            fallbackFocusRef={mainRef}
          >
            <Button onClick={() => setDisabled(true)}>Use it all</Button>
          </ResponsiveDialog>
        </main>
      );
    }
    render(<DisabledOpener />);
    const dialog = await openDialog();
    await userEvent.click(within(dialog).getByRole("button", { name: "Use it all" }));

    await userEvent.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("main")).toHaveFocus();
  });

  it("closes from the × button", async () => {
    render(<Harness />);
    const dialog = await openDialog();

    await userEvent.click(within(dialog).getByRole("button", { name: "Close" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Open" })).toHaveFocus();
  });

  it("closes from Cancel", async () => {
    render(<Harness />);
    const dialog = await openDialog();

    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("keeps Tab and Shift+Tab inside the dialog", async () => {
    render(<Harness />);
    const dialog = await openDialog();

    for (let i = 0; i < 8; i++) {
      await userEvent.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
    for (let i = 0; i < 8; i++) {
      await userEvent.tab({ shift: true });
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
  });

  it("keeps the keyboard order the same as the desktop layout: Cancel, then the confirm button", async () => {
    render(<Harness />);
    const dialog = await openDialog();
    const buttons = within(dialog).getAllByRole("button");

    expect(
      buttons.map((button) => button.textContent || button.getAttribute("aria-label")),
    ).toEqual(["Close", "Cancel", "Write off 3"]);
  });

  it("focuses the first control when no field is given", async () => {
    render(<Harness withFocusRef={false} />);

    const dialog = await openDialog();

    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
    expect(document.activeElement).not.toBe(document.body);
  });

  it("announces its description when it has one", async () => {
    render(<Harness description="Remove stock from A-100" />);

    const dialog = await openDialog();

    expect(dialog).toHaveAccessibleDescription("Remove stock from A-100");
  });

  it("has no description to announce otherwise", async () => {
    render(<Harness />);

    const dialog = await openDialog();

    expect(dialog).not.toHaveAttribute("aria-describedby");
  });
});
