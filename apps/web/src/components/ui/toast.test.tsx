import { act, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TOAST_DURATION_MS, ToastProvider, useToast, type ToastApi } from "./toast";

// The tests call the toast API directly. A component hands it over in an effect, because
// writing to a variable outside the component while it renders is a side effect.
let toast: ToastApi;

function setToast(api: ToastApi) {
  toast = api;
}

function Capture({ onApi }: { onApi: (api: ToastApi) => void }) {
  const api = useToast();
  useEffect(() => onApi(api), [api, onApi]);
  return null;
}

function renderProvider() {
  return render(
    <ToastProvider>
      <Capture onApi={setToast} />
    </ToastProvider>,
  );
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Toast", () => {
  it("shows a success message as a polite status", () => {
    renderProvider();

    act(() => toast.success("Written off 3 · A-100"));

    expect(screen.getByRole("status")).toHaveTextContent("Written off 3 · A-100");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows the server's error message as an alert", () => {
    renderProvider();

    act(() => toast.error("Only 10 in stock. You can't write off 12"));

    expect(screen.getByRole("alert")).toHaveTextContent("Only 10 in stock. You can't write off 12");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("hides after about four seconds, and not before", () => {
    renderProvider();
    act(() => toast.success("Received 5 · A-100"));

    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS - 1));
    expect(screen.getByRole("status")).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("hides each toast on its own timer", () => {
    renderProvider();
    act(() => toast.success("first"));
    act(() => vi.advanceTimersByTime(2000));
    act(() => toast.success("second"));

    act(() => vi.advanceTimersByTime(2000));

    expect(screen.queryByText("first")).not.toBeInTheDocument();
    expect(screen.getByText("second")).toBeInTheDocument();
  });

  it("keeps at most three toasts, dropping the oldest", () => {
    renderProvider();

    act(() => {
      toast.success("one");
      toast.success("two");
      toast.success("three");
      toast.success("four");
    });

    expect(screen.queryByText("one")).not.toBeInTheDocument();
    expect(screen.getAllByRole("status").map((el) => el.textContent)).toEqual([
      "two",
      "three",
      "four",
    ]);
  });

  it("clears its timers when it unmounts", () => {
    const { unmount } = renderProvider();
    act(() => toast.success("bye"));

    unmount();

    expect(vi.getTimerCount()).toBe(0);
  });

  it("throws a clear error when used outside the provider", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(() => render(<Capture onApi={setToast} />)).toThrow(
      "useToast must be used inside <ToastProvider>",
    );

    spy.mockRestore();
  });
});
