import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SortControl } from "./sort-control";

describe("SortControl", () => {
  it("changes the field and keeps the direction", async () => {
    const onChange = vi.fn();
    render(<SortControl value={{ sort: "sku", dir: "desc" }} onChange={onChange} />);
    await userEvent.setup().selectOptions(screen.getByLabelText("Sort by"), "qty");
    expect(onChange).toHaveBeenCalledWith({ sort: "qty", dir: "desc" });
  });

  it("flips the direction and keeps the field", async () => {
    const onChange = vi.fn();
    render(<SortControl value={{ sort: "name", dir: "asc" }} onChange={onChange} />);
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: "Ascending, switch to descending" }));
    expect(onChange).toHaveBeenCalledWith({ sort: "name", dir: "desc" });
  });
});
