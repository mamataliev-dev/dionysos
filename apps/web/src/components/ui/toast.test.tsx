import { act, fireEvent, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Dialog from "@radix-ui/react-dialog";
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
  it("has its live regions in the page before the first toast", () => {
    renderProvider();

    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();
  });

  it("shows a success message in the polite status region", () => {
    renderProvider();

    act(() => toast.success("Written off 3 · A-100"));

    expect(screen.getByRole("status")).toHaveTextContent("Written off 3 · A-100");
    expect(screen.getByRole("alert")).toBeEmptyDOMElement();
  });

  it("shows the server's error message in the alert region", () => {
    renderProvider();

    act(() => toast.error("Only 10 in stock. You can't write off 12"));

    expect(screen.getByRole("alert")).toHaveTextContent("Only 10 in stock. You can't write off 12");
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("does not announce a message twice (one live region, no role on the toast)", () => {
    renderProvider();

    act(() => toast.error("Nope"));

    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });

  it("hides after about four seconds, and not before", () => {
    renderProvider();
    act(() => toast.success("Received 5 · A-100"));

    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS - 1));
    expect(screen.getByText("Received 5 · A-100")).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByText("Received 5 · A-100")).not.toBeInTheDocument();
  });

  it("stays while the pointer is over it, then hides after the time that was left", () => {
    renderProvider();
    act(() => toast.success("Read me"));
    const message = screen.getByText("Read me");
    const view = message.parentElement as HTMLElement;

    act(() => vi.advanceTimersByTime(3000));
    fireEvent.pointerEnter(view);
    act(() => vi.advanceTimersByTime(10_000));
    expect(screen.getByText("Read me")).toBeInTheDocument();

    fireEvent.pointerLeave(view);
    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS - 3000 - 1));
    expect(screen.getByText("Read me")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByText("Read me")).not.toBeInTheDocument();
  });

  it("stays while it has keyboard focus, then hides after the time that was left", () => {
    renderProvider();
    act(() => toast.error("Read me"));
    const view = screen.getByText("Read me").parentElement as HTMLElement;

    act(() => vi.advanceTimersByTime(1000));
    act(() => view.focus());
    act(() => vi.advanceTimersByTime(10_000));
    expect(screen.getByText("Read me")).toBeInTheDocument();

    act(() => view.blur());
    act(() => vi.advanceTimersByTime(TOAST_DURATION_MS - 1000));
    expect(screen.queryByText("Read me")).not.toBeInTheDocument();
  });

  it("starts paused when the pointer is already over the toast", () => {
    const matches = vi.spyOn(HTMLElement.prototype, "matches").mockImplementation(function (
      this: HTMLElement,
      selector: string,
    ) {
      return selector === ":hover";
    });
    renderProvider();
    act(() => toast.error("Under the cursor"));
    act(() => vi.advanceTimersByTime(10_000));
    expect(screen.getByText("Under the cursor")).toBeInTheDocument();
    matches.mockRestore();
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
    expect(screen.getByRole("status").textContent).toBe("twothreefour");
  });

  it("stays visible to assistive tech while a modal dialog is open", () => {
    // Radix marks everything outside an open dialog aria-hidden, except live regions.
    vi.useRealTimers();
    render(
      <ToastProvider>
        <Capture onApi={setToast} />
        <Dialog.Root open>
          <Dialog.Portal>
            <Dialog.Content aria-describedby={undefined}>
              <Dialog.Title>Write off</Dialog.Title>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </ToastProvider>,
    );

    act(() => toast.error("Only 10 in stock"));

    expect(screen.getByRole("alert")).toHaveTextContent("Only 10 in stock");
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
