/** Interface strings. Components read their text here and nowhere else (docs/interface-standards.md). */
export const messages = {
  appName: "Knowledge base",
  skipToContent: "Skip to content",
  menu: "Menu",
  closeMenu: "Close menu",
  mainNavigation: "Main navigation",
  drawerNavigation: "Navigation menu",
  homeLink: "Home",
  homeTitle: "Home",
} as const;

export type Messages = typeof messages;
