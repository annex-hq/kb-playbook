import type { Profile } from "@annex-hq/auth";
import { messages } from "../messages/en";

export interface NavLink {
  href: string;
  label: string;
}

/**
 * Links to pages that exist, for a member of that profile. A feature adds its own when it adds its
 * page. Showing a link grants nothing: the page's services check the rights.
 */
export function navLinks(profile?: Profile): readonly NavLink[] {
  const home = { href: "/", label: messages.homeLink };
  if (profile === undefined) return [home];
  const newEntry = { href: "/new-entry", label: messages.newEntryLink };
  const account = { href: "/account", label: messages.accountLink };
  if (profile !== "admin") return [home, newEntry, account];
  return [home, newEntry, { href: "/accounts", label: messages.accountsLink }, account];
}
