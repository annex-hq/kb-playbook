import type { Profile } from "@annex-hq/auth";
import type { ReactNode } from "react";
import { messages } from "../messages/en";
import { NavDrawer } from "./NavDrawer";
import { navLinks } from "./navigation";
import { ScreenTitle } from "./ScreenTitle";

export interface AppShellProps {
  children: ReactNode;
  /** Screen title shown in the top bar on a path that has none of its own. */
  title?: string;
  /** Rendered above the top bar (the impersonation banner). */
  banner?: ReactNode;
  /** Logo only, for signed-out pages. */
  reduced?: boolean;
  /** The sign-out form of a signed-in member, shown in the bar and in the drawer. */
  signOut?: ReactNode;
  /** Profile of the signed-in member: decides which links are shown. */
  profile?: Profile;
}

const linkClass =
  "flex min-h-11 items-center rounded-field px-2 font-semibold text-accent outline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-accent";

/** Page frame: skip link, optional banner slot, top bar with navigation, and the main landmark. */
export function AppShell({
  children,
  title = messages.homeTitle,
  banner,
  reduced = false,
  signOut,
  profile,
}: AppShellProps) {
  const links = navLinks(profile);
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:flex focus:min-h-11 focus:items-center focus:rounded-field focus:bg-surface focus:px-4 focus:text-accent focus:outline-2 focus:outline-accent"
      >
        {messages.skipToContent}
      </a>
      {banner}
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex min-h-14 w-full max-w-5xl items-center gap-4 px-4">
          <a href="/" className={`${linkClass} gap-2 text-text`}>
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6 fill-accent">
              <rect x="3" y="3" width="18" height="18" rx="4" />
            </svg>
            <span>{messages.appName}</span>
          </a>
          {reduced ? null : (
            <>
              <p className="min-w-0 flex-1 truncate text-text-muted desktop:flex-none">
                <ScreenTitle fallback={title} />
              </p>
              <nav aria-label={messages.mainNavigation} className="hidden flex-1 desktop:block">
                <ul className="flex justify-end gap-2">
                  {links.map((link) => (
                    <li key={link.href}>
                      <a href={link.href} className={linkClass}>
                        {link.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
              {signOut ? <div className="hidden desktop:block">{signOut}</div> : null}
              <NavDrawer
                links={links}
                menuLabel={messages.menu}
                closeLabel={messages.closeMenu}
                navLabel={messages.drawerNavigation}
                footer={signOut}
              />
            </>
          )}
        </div>
      </header>
      <main id="main" className="mx-auto w-full max-w-5xl px-4 py-6">
        {children}
      </main>
    </>
  );
}
