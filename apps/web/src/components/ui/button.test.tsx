import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button } from "./button";

describe("Button", () => {
  it("is a plain button that does not submit a form unless asked", async () => {
    const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <Button>Save</Button>
      </form>,
    );

    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByRole("button")).toHaveAttribute("type", "button");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("calls onClick", async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Add product</Button>);

    await userEvent.click(screen.getByRole("button", { name: "Add product" }));

    expect(onClick).toHaveBeenCalledOnce();
  });

  it("ignores clicks while disabled", async () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Write off
      </Button>,
    );

    await userEvent.click(screen.getByRole("button"));

    expect(screen.getByRole("button")).toBeDisabled();
    expect(onClick).not.toHaveBeenCalled();
  });

  describe("loading", () => {
    it("keeps its label, is marked busy and ignores repeat taps", async () => {
      const onClick = vi.fn();
      render(
        <Button loading onClick={onClick}>
          Write off 3
        </Button>,
      );
      const button = screen.getByRole("button", { name: "Write off 3" });

      await userEvent.click(button);
      await userEvent.click(button);

      expect(button).toHaveAttribute("aria-busy", "true");
      expect(onClick).not.toHaveBeenCalled();
    });

    it("stays focusable, so focus is not lost when it starts loading", () => {
      render(<Button loading>Save</Button>);

      expect(screen.getByRole("button")).not.toBeDisabled();
    });

    it("does not submit a form a second time", async () => {
      const onSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
      render(
        <form onSubmit={onSubmit}>
          <Button type="submit" loading>
            Save
          </Button>
        </form>,
      );

      await userEvent.click(screen.getByRole("button"));

      expect(onSubmit).not.toHaveBeenCalled();
    });

    it("is not marked busy when it is not loading", () => {
      render(<Button>Save</Button>);

      expect(screen.getByRole("button")).not.toHaveAttribute("aria-busy");
    });
  });

  describe("icons", () => {
    it("Receive and Write off carry their own icon", () => {
      const { container, rerender } = render(<Button variant="receive">Receive</Button>);
      expect(container.querySelector("svg")).toBeInTheDocument();

      rerender(<Button variant="writeOff">Write off</Button>);
      expect(container.querySelector("svg")).toBeInTheDocument();
    });

    it("Primary has no icon unless one is passed", () => {
      const { container } = render(<Button>Save</Button>);

      expect(container.querySelector("svg")).not.toBeInTheDocument();
    });

    it("shows a spinner instead of the type icon while loading", () => {
      const { container } = render(
        <Button variant="receive" loading>
          Receive
        </Button>,
      );

      expect(container.querySelectorAll("svg")).toHaveLength(1);
      expect(container.querySelector("svg")).toHaveClass("animate-spin");
    });
  });
});
