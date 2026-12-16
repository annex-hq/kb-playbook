"use client";

import { usePathname } from "next/navigation";
import { messages } from "../messages/en";

const titles: Record<string, string> = {
  "/account": messages.accountTitle,
  "/accounts": messages.accountsTitle,
};

/** The title of the current screen: the layout that renders the bar does not know the path. */
export function ScreenTitle({ fallback }: { fallback: string }) {
  return titles[usePathname() ?? ""] ?? fallback;
}
