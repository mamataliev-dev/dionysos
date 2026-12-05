import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Badge } from "./badge";
import { Banner } from "./banner";
import { Skeleton } from "./skeleton";

describe("Badge", () => {
  it("says 'Out of stock' in words, so zero stock does not rely on color", () => {
    render(<Badge />);

    expect(screen.getByText("Out of stock")).toBeInTheDocument();
  });

  it("takes other text", () => {
    render(<Badge>Low</Badge>);

    expect(screen.getByText("Low")).toBeInTheDocument();
  });
});

describe("Skeleton", () => {
  it("is hidden from assistive technology", () => {
    const { container } = render(<Skeleton />);

    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
  });

  it.each([
    ["title", "h-6"],
    ["body", "h-4"],
    ["short", "h-4"],
    ["qty", "h-8"],
    ["button", "h-12"],
  ] as const)("%s is sized like the real content", (type, heightClass) => {
    const { container } = render(<Skeleton type={type} />);

    expect(container.firstElementChild).toHaveClass(heightClass);
  });

  it("fills its container when stretched, and has a fixed width otherwise", () => {
    const { container, rerender } = render(<Skeleton type="body" />);
    expect(container.firstElementChild).toHaveClass("w-[240px]");

    rerender(<Skeleton type="body" stretch />);
    expect(container.firstElementChild).toHaveClass("w-full");
    expect(container.firstElementChild).not.toHaveClass("w-[240px]");
  });
});

describe("Banner", () => {
  it("is an alert that says the server can't be reached", () => {
    render(<Banner />);

    expect(screen.getByRole("alert")).toHaveTextContent("Can't reach the server");
  });

  it("calls onRetry from its Retry button", async () => {
    const onRetry = vi.fn();
    render(<Banner onRetry={onRetry} />);

    await userEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("shows Retry as loading and ignores taps while retrying", async () => {
    const onRetry = vi.fn();
    render(<Banner onRetry={onRetry} retrying />);
    const retry = screen.getByRole("button", { name: "Retry" });

    await userEvent.click(retry);

    expect(retry).toHaveAttribute("aria-busy", "true");
    expect(onRetry).not.toHaveBeenCalled();
  });

  it("has no Retry button without onRetry", () => {
    render(<Banner />);

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("shows another message when given one", () => {
    render(<Banner message="Something went wrong. Please try again." />);

    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong. Please try again.");
  });
});
