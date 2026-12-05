import { useSyncExternalStore } from "react";

/** Rows per request: cards on a phone are tall, so fewer of them; the table has a fixed height of this many rows. */
export const PAGE_SIZE = { phone: 10, desktop: 7 } as const;

const DESKTOP_QUERY = "(min-width: 768px)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia(DESKTOP_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

const getSnapshot = () => window.matchMedia(DESKTOP_QUERY).matches;
// The server cannot know the viewport. null means "not known yet", so nothing is guessed
// during hydration.
const getServerSnapshot = () => null;

export function useIsDesktop(): boolean | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
