import { messages } from "../messages/en";

export interface NavLink {
  href: string;
  label: string;
}

/** Links to pages that exist. A feature adds its own when it adds its page. */
export const navLinks: readonly NavLink[] = [{ href: "/", label: messages.homeLink }];
