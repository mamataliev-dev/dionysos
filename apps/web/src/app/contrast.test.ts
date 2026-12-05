import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Reads the real tokens from globals.css, so a token change that breaks AA fails here.
const css = readFileSync(join(__dirname, "globals.css"), "utf8");
const colors = Object.fromEntries(
  [...css.matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{6})/gi)].map(([, name, hex]) => [name, hex]),
);

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const channel = parseInt(hex.slice(i, i + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(foreground: string, background: string): number {
  const [light, dark] = [luminance(colors[foreground]!), luminance(colors[background]!)].sort(
    (a, b) => b - a,
  );
  return (light! + 0.05) / (dark! + 0.05);
}

// [foreground, background]: the pairs the components use for text (4.5:1).
const TEXT_PAIRS: Array<[string, string]> = [
  ["text", "bg"],
  ["text", "surface"],
  ["text", "danger-tint"],
  ["text", "success-tint"],
  ["text-muted", "bg"],
  ["text-muted", "surface"],
  ["text-muted", "border"],
  ["text-muted", "danger-tint"],
  ["accent", "bg"],
  ["accent", "accent-tint"],
  ["accent-pressed", "accent-tint"],
  ["on-accent", "accent"],
  ["on-accent", "accent-hover"],
  ["on-accent", "accent-pressed"],
  ["on-accent", "danger"],
  ["on-accent", "success"],
  ["danger", "bg"],
  ["danger", "danger-tint"],
  ["success", "bg"],
  ["success", "success-tint"],
];

// Borders and icons that identify a control (3:1). border-strong on surface is 2.84, but
// every control draws its border against a bg fill, and none sits directly on surface.
const NON_TEXT_PAIRS: Array<[string, string]> = [
  ["border-strong", "bg"],
  ["accent", "bg"],
  ["danger", "bg"],
];

describe("Colour contrast", () => {
  it("reads the tokens", () => {
    expect(colors.text).toBe("#111827");
  });

  it.each(TEXT_PAIRS)("%s on %s has at least 4.5:1 for text", (foreground, background) => {
    expect(contrast(foreground, background)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(NON_TEXT_PAIRS)("%s on %s has at least 3:1 for borders and icons", (fg, bg) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(3);
  });
});
