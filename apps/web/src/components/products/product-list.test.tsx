import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formatDate } from "@/lib/format-date";
import { pickRowAction } from "@/test-utils";
import { ProductList } from "./product-list";

const mug = {
  sku: "A-100",
  name: "Кружка белая",
  qty: 24,
  createdAt: "2026-12-05T10:00:00.000Z",
  updatedAt: "2026-12-06T09:30:00.000Z",
};
const pen = {
  sku: "A-102",
  name: "Ручка гелевая синяя",
  qty: 0,
  createdAt: "2026-12-05T10:00:00.000Z",
  updatedAt: "2026-12-06T09:30:00.000Z",
};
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
    "Created at",
    "Updated at",
    "In stock",
  ]);
});

describe.each(["table", "cards"] as const)("ProductList actions as %s", (layout) => {
  it("has no actions unless a handler is given", () => {
    render(<ProductList items={items} layout={layout} />);
    expect(screen.queryByRole("button", { name: /Actions for/ })).not.toBeInTheDocument();
  });

  it("puts Receive, Write off and History in one menu per product and reports the pick", async () => {
    const onAction = vi.fn();
    const onHistory = vi.fn();
    const user = userEvent.setup();
    render(<ProductList items={items} layout={layout} onAction={onAction} onHistory={onHistory} />);

    expect(screen.queryByRole("button", { name: /^Receive/ })).not.toBeInTheDocument();
    await pickRowAction(user, "Receive", "Кружка белая");
    await pickRowAction(user, "Write off", "Кружка белая");
    await pickRowAction(user, "History", "Кружка белая");

    expect(onAction).toHaveBeenNthCalledWith(1, mug, "receive");
    expect(onAction).toHaveBeenNthCalledWith(2, mug, "ship");
    expect(onHistory).toHaveBeenCalledWith(mug);
  });

  it("turns Write off off at zero stock and keeps Receive on", async () => {
    const onAction = vi.fn();
    const user = userEvent.setup();
    render(<ProductList items={items} layout={layout} onAction={onAction} />);

    await user.click(screen.getByRole("button", { name: "Actions for Ручка гелевая синяя" }));
    const writeOff = await screen.findByRole("menuitem", { name: "Write off" });
    expect(writeOff).toHaveAttribute("aria-disabled", "true");
    await user.click(writeOff);
    expect(onAction).not.toHaveBeenCalled();
    expect(screen.getByRole("menuitem", { name: "Receive" })).not.toHaveAttribute("aria-disabled");
  });
});

it("shows when each product was created and last updated", () => {
  render(<ProductList items={[mug]} layout="table" />);
  const row = screen.getByText("Кружка белая").closest("tr") as HTMLElement;
  expect(within(row).getByText(formatDate(mug.createdAt))).toBeInTheDocument();
  expect(within(row).getByText(formatDate(mug.updatedAt))).toBeInTheDocument();
});

it("shows the dates on a phone card and no 0 for zero stock", () => {
  render(<ProductList items={[mug, pen]} layout="cards" />);
  expect(screen.getAllByText(`Created ${formatDate(mug.createdAt)}`)).toHaveLength(2);
  expect(screen.getAllByText(`Updated ${formatDate(mug.updatedAt)}`)).toHaveLength(2);
  const row = screen.getByText("Ручка гелевая синяя").closest("li") as HTMLElement;
  expect(within(row).getByText("Out of stock")).toBeInTheDocument();
  expect(within(row).getByTestId("balance")).toHaveClass("sr-only");
});

describe("ProductList height", () => {
  it("pads a short table page to seven rows", () => {
    const { container } = render(<ProductList items={items} layout="table" onAction={vi.fn()} />);
    expect(container.querySelectorAll("tr[aria-hidden=true]")).toHaveLength(5);
  });

  it("pads a short cards page to ten", () => {
    const { container } = render(<ProductList items={items} layout="cards" onAction={vi.fn()} />);
    expect(container.querySelectorAll("li[aria-hidden=true]")).toHaveLength(8);
  });

  it("adds no padding to a full table page", () => {
    const full = Array.from({ length: 7 }, (_, index) => ({
      sku: `S-${index}`,
      name: `P${index}`,
      qty: 1,
      createdAt: "2026-12-05T10:00:00.000Z",
      updatedAt: "2026-12-06T09:30:00.000Z",
    }));
    const { container } = render(<ProductList items={full} layout="table" onAction={vi.fn()} />);
    expect(container.querySelector("tr[aria-hidden=true]")).toBeNull();
  });
});

it("adds an Actions column when there are actions", () => {
  render(<ProductList items={items} layout="table" onAction={vi.fn()} />);
  expect(screen.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
    "SKU",
    "Name",
    "Created at",
    "Updated at",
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

describe("ProductList column sorting", () => {
  it("has no sort buttons without onSort", () => {
    render(<ProductList items={items} layout="table" />);
    expect(screen.queryByRole("button", { name: /Name/ })).not.toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Name" })).not.toHaveAttribute("aria-sort");
  });

  it("marks the sorted column with aria-sort and the others as none", () => {
    render(
      <ProductList
        items={items}
        layout="table"
        sort={{ sort: "name", dir: "desc" }}
        onSort={() => {}}
      />,
    );
    expect(screen.getByRole("columnheader", { name: "Name" })).toHaveAttribute(
      "aria-sort",
      "descending",
    );
    expect(screen.getByRole("columnheader", { name: "SKU" })).toHaveAttribute("aria-sort", "none");
  });

  it.each([
    ["SKU", "sku"],
    ["Name", "name"],
    ["Created at", "createdAt"],
    ["Updated at", "updatedAt"],
    ["In stock", "qty"],
  ])("calls onSort with the field when %s is clicked", async (title, field) => {
    const onSort = vi.fn();
    const user = userEvent.setup();
    render(
      <ProductList
        items={items}
        layout="table"
        sort={{ sort: "sku", dir: "asc" }}
        onSort={onSort}
      />,
    );
    await user.click(screen.getByRole("button", { name: title }));
    expect(onSort).toHaveBeenCalledWith(field);
  });
});
