import type { Metadata } from "next";
import type { ReactNode } from "react";

// A temporary page for checking the base components against the Figma Components board.
export const metadata: Metadata = {
  title: "Components preview",
  robots: { index: false, follow: false },
};

export default function PreviewLayout({ children }: { children: ReactNode }) {
  return children;
}
