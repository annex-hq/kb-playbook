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
  // The whole path: an entry may have the slug `edit` or `history`.
  if (/^\/entries\/[^/]+\/edit$/.test(path)) return messages.editEntryTitle;
  if (/^\/entries\/[^/]+\/history$/.test(path)) return messages.historyTitle;
  if (path.startsWith("/entries/")) return messages.entryTitle;
  return titles[path] ?? fallback;
}
