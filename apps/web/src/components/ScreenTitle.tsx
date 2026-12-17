"use client";

import { usePathname } from "next/navigation";
import { messages } from "../messages/en";

const titles: Record<string, string> = {
  "/account": messages.accountTitle,
  "/accounts": messages.accountsTitle,
  "/new-entry": messages.newEntryTitle,
};

/** The title of the current screen: the layout that renders the bar does not know the path. */
export function ScreenTitle({ fallback }: { fallback: string }) {
  const path = usePathname() ?? "";
  if (path.startsWith("/entries/") && path.endsWith("/edit")) return messages.editEntryTitle;
  if (path.startsWith("/entries/") && path.endsWith("/history")) return messages.historyTitle;
  if (path.startsWith("/entries/")) return messages.entryTitle;
  return titles[path] ?? fallback;
}
