import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProductList } from "./product-list";

const items = [
  { sku: "A-100", name: "Кружка белая", qty: 24 },
  { sku: "A-102", name: "Ручка гелевая синяя", qty: 0 },
];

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
