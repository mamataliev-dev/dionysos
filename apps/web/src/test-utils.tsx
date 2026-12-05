import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";

/**
 * The live region (`status` or `alert`) that has a message in it. The toast regions are always
 * in the page, so a plain `findByRole("alert")` also matches the empty one.
 */
export function findLiveMessage(role: "status" | "alert"): Promise<HTMLElement> {
  return waitFor(() => {
    const found = screen.getAllByRole(role).find((element) => element.textContent?.trim());
    if (!found) throw new Error(`No ${role} region has a message yet`);
    return found;
  });
}

/** jsdom has no matchMedia. This makes `(min-width: 768px)` match or not, and lets a test flip it. */
export function mockViewport(desktop: boolean) {
  let matches = desktop;
  const listeners = new Set<() => void>();
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return matches;
    },
    media: query,
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  }));
  return {
    set(next: boolean) {
      matches = next;
      listeners.forEach((listener) => listener());
    },
  };
}

export function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export type RowAction = "Receive" | "Write off" | "History";

/** The row's three-dots button, where every row action starts, on a phone and on desktop. */
export function rowActionOpener(name: string): HTMLElement {
  return screen.getByRole("button", { name: `Actions for ${name}` });
}

/** Picks a row action as a user would: opens the row's three-dots menu and chooses the item. */
export async function pickRowAction(
  user: ReturnType<typeof userEvent.setup>,
  action: RowAction,
  name: string,
) {
  await user.click(await screen.findByRole("button", { name: `Actions for ${name}` }));
  await user.click(await screen.findByRole("menuitem", { name: action }));
}
