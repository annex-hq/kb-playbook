# Interface standards

Rules every screen follows. Feature need analysis relies on them; the tokens and base components are in [design-system.md](design-system.md).

## Accessibility

- WCAG 2.x level AA.
- Touch targets are at least 44×44 px.
- State is never conveyed by colour alone (icon, text or shape accompanies it).
- Each new screen is covered by an automated axe check (`axe-core` run on the rendered component in a Vitest + Testing Library test, as in `apps/web/src/components/AppShell.test.tsx`). Colour contrast is checked by `apps/web/src/app/globals.test.ts`, not by axe, because jsdom does not compute colours.
- Landmarks: `header`, `nav` (one per distinct label) and `main`. A skip link ("Skip to content") is the first tab stop and targets `#main`. `<html lang>` is set.
- Focus order follows the reading order. Overlays (drawer, dialog) move focus inside on open, trap Tab and Shift+Tab, close with Escape and give focus back to the element that opened them.

## Performance

- No font is loaded: the system font stack is used.
- Server components by default; a component is a client component only when it needs state or events (such as the navigation drawer, `apps/web/src/components/NavDrawer.tsx`).
- The home page and the entry page are server components: beyond the drawer and the screen title, only the entry actions and the toast run on the client.

## SEO

Nothing is public, every page requires sign-in, so nothing is indexed. `apps/web/src/app/robots.ts` disallows every path for every crawler and the root layout metadata sets `robots: { index: false, follow: false }` (`noindex`) on every page; a page that overrides `robots` in its own metadata must keep `index: false`.

## Mobile first

Layouts are written for 320 px first and widened with the `tablet:` (640 px) and `desktop:` (1024 px) breakpoints.

## Strings

Interface text comes from the translation files in `apps/web/src/messages/` (today `en.ts`), never from literals in components. A reusable component takes its labels as props with an English default taken from there.

## Layout

`AppShell` (`apps/web/src/components/AppShell.tsx`) is the frame rendered by the `(app)` layout `apps/web/src/app/(app)/layout.tsx` (signed-in pages; the `(auth)` layout shows the logo only):

- a skip link, then an optional `banner` slot above the top bar (used later by the impersonation banner);
- the top bar: logo, screen title (`title`) and the navigation. From 1024 px the links sit in the bar; below, a menu button opens a full-screen drawer (`NavDrawer`) holding the same links. `reduced` shows the logo only, for signed-out pages;
- `<main id="main">` around the page, which therefore renders no `main` of its own and starts with its `h1`.

The links are listed in `apps/web/src/components/navigation.ts`; only links to existing pages are listed, and a feature adds its own when it adds its page. The New entry link is listed for every member. The Account link is listed for every member and the Accounts link for the `admin` profile alone. A page other than the home page gives its screen title in `ScreenTitle.tsx`.
