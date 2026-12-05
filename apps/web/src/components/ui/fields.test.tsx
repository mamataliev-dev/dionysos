import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { QuantityInput } from "./quantity-input";
import { TextInput } from "./text-input";

describe("TextInput", () => {
  it("has a visible label that names the field", () => {
    render(<TextInput label="Name" />);

    expect(screen.getByLabelText("Name")).toBeInTheDocument();
  });

  it("accepts typing", async () => {
    render(<TextInput label="Name" />);

    await userEvent.type(screen.getByLabelText("Name"), "Кружка белая");

    expect(screen.getByLabelText("Name")).toHaveValue("Кружка белая");
  });

  it("describes the field with its hint", () => {
    render(<TextInput label="Name" hint="Shown in the product list" />);

    expect(screen.getByLabelText("Name")).toHaveAccessibleDescription("Shown in the product list");
    expect(screen.getByLabelText("Name")).not.toHaveAttribute("aria-invalid");
  });

  it("shows the error instead of the hint and marks the field invalid", () => {
    render(<TextInput label="Name" hint="Shown in the product list" error="Enter a name" />);
    const input = screen.getByLabelText("Name");

    expect(screen.getByText("Enter a name")).toBeInTheDocument();
    expect(screen.queryByText("Shown in the product list")).not.toBeInTheDocument();
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Enter a name");
  });

  it("is not editable when disabled", async () => {
    render(<TextInput label="Name" disabled />);

    await userEvent.type(screen.getByLabelText("Name"), "x");

    expect(screen.getByLabelText("Name")).toBeDisabled();
    expect(screen.getByLabelText("Name")).toHaveValue("");
  });

  it("forwards a ref and uses a given id", () => {
    render(<TextInput label="SKU" id="sku-field" />);

    expect(screen.getByLabelText("SKU")).toHaveAttribute("id", "sku-field");
  });

  it("gives each field its own id", () => {
    render(
      <>
        <TextInput label="SKU" />
        <TextInput label="Name" />
      </>,
    );

    expect(screen.getByLabelText("SKU").id).not.toBe(screen.getByLabelText("Name").id);
  });
});

describe("QuantityInput", () => {
  it("is labelled Quantity and opens the numeric keypad", () => {
    render(<QuantityInput />);
    const input = screen.getByLabelText("Quantity");

    expect(input).toHaveAttribute("inputmode", "numeric");
    // Text, not type="number", so the form can show its own message for 0, -1 and 1.5.
    expect(input).toHaveAttribute("type", "text");
    expect(input).toHaveAttribute("placeholder", "0");
  });

  it("keeps characters a number input would drop, so they can be validated", async () => {
    render(<QuantityInput />);

    await userEvent.type(screen.getByLabelText("Quantity"), "1.5");

    expect(screen.getByLabelText("Quantity")).toHaveValue("1.5");
  });

  it("shows 'Max N' for a write-off", () => {
    render(<QuantityInput max={12} />);

    expect(screen.getByText("Max 12")).toBeInTheDocument();
    expect(screen.getByLabelText("Quantity")).toHaveAccessibleDescription("Max 12");
  });

  it("shows no helper without a max", () => {
    render(<QuantityInput />);

    expect(screen.queryByText(/Max/)).not.toBeInTheDocument();
  });

  it("shows 'Max 0' when nothing is in stock", () => {
    render(<QuantityInput max={0} />);

    expect(screen.getByText("Max 0")).toBeInTheDocument();
  });

  it("keeps 'Max N' next to an error, and describes the field with both", () => {
    render(<QuantityInput max={12} error="Only 12 in stock. You can't write off more" />);
    const input = screen.getByLabelText("Quantity");

    expect(screen.getByText("Max 12")).toBeInTheDocument();
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Only 12 in stock. You can't write off more Max 12");
  });

  it("takes a custom label", () => {
    render(<QuantityInput label="Receive quantity" />);

    expect(screen.getByLabelText("Receive quantity")).toBeInTheDocument();
  });
});
