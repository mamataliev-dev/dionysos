import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProductList } from "./product-list";

const mug = { sku: "A-100", name: "Кружка белая", qty: 24 };
const pen = { sku: "A-102", name: "Ручка гелевая синяя", qty: 0 };
const items = [mug, pen];

describe.each(["table", "cards"] as const)("ProductList as %s", (layout) => {
  it("shows the SKU, name and balance of each product", () => {
    render(<ProductList items={items} layout={layout} />);
    expect(screen.getByText("A-100")).toBeInTheDocument();
    expect(screen.getByText("Кружка белая")).toBeInTheDocument();
    expect(screen.getByText("24")).toBeInTheDocument();
  });

  it("marks only zero stock with the words Out of stock", () => {
    render(<ProductList items={items} layout={layout} />);
    expect(screen.getAllByText("Out of stock")).toHaveLength(1);
    const row = screen.getByText("Ручка гелевая синяя").closest("tr, li") as HTMLElement;
    expect(within(row).getByText("Out of stock")).toBeInTheDocument();
    expect(within(row).getByText("0")).toBeInTheDocument();
  });
});

it("labels the table columns", () => {
  render(<ProductList items={items} layout="table" />);
  expect(screen.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
    "SKU",
    "Name",
    "In stock",
  ]);
});

describe.each(["table", "cards"] as const)("ProductList actions as %s", (layout) => {
  it("has no actions unless a handler is given", () => {
    render(<ProductList items={items} layout={layout} />);
    expect(screen.queryByRole("button", { name: /Receive/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Write off/ })).not.toBeInTheDocument();
  });

  it("names each action after its product and reports the pick", async () => {
    const onAction = vi.fn();
    render(<ProductList items={items} layout={layout} onAction={onAction} />);

    await userEvent.click(screen.getByRole("button", { name: "Receive Кружка белая" }));
    await userEvent.click(screen.getByRole("button", { name: "Write off Кружка белая" }));

    expect(onAction).toHaveBeenNthCalledWith(1, mug, "receive");
    expect(onAction).toHaveBeenNthCalledWith(2, mug, "ship");
  });

  it("turns Write off off at zero stock and keeps Receive on", async () => {
    const onAction = vi.fn();
    render(<ProductList items={items} layout={layout} onAction={onAction} />);

    const writeOff = screen.getByRole("button", { name: "Write off Ручка гелевая синяя" });
    expect(writeOff).toBeDisabled();
    await userEvent.click(writeOff);
    expect(onAction).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Receive Ручка гелевая синяя" })).toBeEnabled();
  });
});

it("adds an Actions column when there are actions", () => {
  render(<ProductList items={items} layout="table" onAction={vi.fn()} />);
  expect(screen.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
    "SKU",
    "Name",
    "In stock",
    "Actions",
  ]);
});

describe("balance highlight", () => {
  afterEach(() => vi.useRealTimers());

  it("marks a changed balance for a moment, not the first one shown", () => {
    vi.useFakeTimers();
    const { rerender } = render(<ProductList items={items} layout="cards" />);
    const balance = () => screen.getByText("24").parentElement as HTMLElement;
    expect(balance()).not.toHaveClass("bg-accent-tint");

    rerender(<ProductList items={[{ ...mug, qty: 24 }, pen]} layout="cards" />);
    expect(balance()).not.toHaveClass("bg-accent-tint");

    rerender(<ProductList items={[{ ...mug, qty: 21 }, pen]} layout="cards" />);
    expect(screen.getByText("21").parentElement).toHaveClass("bg-accent-tint");

    act(() => void vi.advanceTimersByTime(1600));
    expect(screen.getByText("21").parentElement).not.toHaveClass("bg-accent-tint");
  });
});
