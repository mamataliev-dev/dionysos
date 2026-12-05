const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** "04.12.2026, 14:32" in the browser's time zone. */
export function formatDateTime(iso: string): string {
  return dateFormat.format(new Date(iso)).replace(/\//g, ".");
}

const dayFormat = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

/** "04.12.2026" in the browser's time zone. */
export function formatDate(iso: string): string {
  return dayFormat.format(new Date(iso)).replace(/\//g, ".");
}
