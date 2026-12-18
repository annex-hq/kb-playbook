// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import RootLayout from "../app/layout";
import { AppShell } from "./AppShell";

async function violations(container: Element) {
  const result = await axe.run(container, {
    // jsdom has no layout engine or colour rendering; contrast is covered by globals.test.ts.
    rules: { "color-contrast": { enabled: false } },
  });
  return result.violations.map((v) => `${v.id}: ${v.help}`);
}

describe("AppShell", () => {
  it("has no axe violation", async () => {
    const { container } = render(
      <AppShell>
        <h1>Page</h1>
      </AppShell>,
    );
    expect(await violations(container)).toEqual([]);
  });

  it("has no axe violation with the drawer open", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <AppShell>
        <h1>Page</h1>
      </AppShell>,
    );
    await user.click(screen.getByRole("button", { name: "Menu" }));
    expect(await violations(container)).toEqual([]);
  });

  it("exposes the header, navigation and main landmarks and a skip link", () => {
    render(
      <AppShell>
        <h1>Page</h1>
      </AppShell>,
    );
    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Main navigation" })).toBeInTheDocument();
    expect(screen.getByRole("main")).toHaveAttribute("id", "main");
    expect(screen.getByRole("link", { name: "Skip to content" })).toHaveAttribute("href", "#main");
  });

  it("makes the skip link the first stop of the tab order", async () => {
    const user = userEvent.setup();
    render(
      <AppShell>
        <h1>Page</h1>
      </AppShell>,
    );
    await user.tab();
    expect(screen.getByRole("link", { name: "Skip to content" })).toHaveFocus();
  });

  it("shows the title and only the links to existing pages", () => {
    render(
      <AppShell title="Entries">
        <h1>Page</h1>
      </AppShell>,
    );
    const header = screen.getByRole("banner");
    expect(within(header).getByText("Entries")).toBeInTheDocument();
    const nav = within(header).getByRole("navigation", { name: "Main navigation" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((a) => a.getAttribute("href")),
    ).toEqual(["/"]);
  });

  it("adds the Accounts link for an admin only, in the bar and in the drawer", async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <AppShell profile="admin">
        <h1>Page</h1>
      </AppShell>,
    );
    await user.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.getAllByRole("link", { name: "Accounts" })).toHaveLength(2);
    unmount();

    render(
      <AppShell profile="member">
        <h1>Page</h1>
      </AppShell>,
    );
    await user.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.queryByRole("link", { name: "Accounts" })).not.toBeInTheDocument();
  });

  it("adds the Account link for every member", () => {
    for (const profile of ["member", "admin"] as const) {
      const { unmount } = render(
        <AppShell profile={profile}>
          <h1>Page</h1>
        </AppShell>,
      );
      expect(screen.getByRole("link", { name: "Account" })).toHaveAttribute("href", "/account");
      unmount();
    }
  });

  it("adds the New entry link for every member", () => {
    for (const profile of ["member", "admin"] as const) {
      const { unmount } = render(
        <AppShell profile={profile}>
          <h1>Page</h1>
        </AppShell>,
      );
      expect(screen.getByRole("link", { name: "New entry" })).toHaveAttribute("href", "/new-entry");
      unmount();
    }
  });

  it("renders the banner slot above the top bar", () => {
    render(
      <AppShell banner={<div role="status">Impersonating</div>}>
        <h1>Page</h1>
      </AppShell>,
    );
    const banner = screen.getByRole("status");
    const header = screen.getByRole("banner");
    expect(banner.compareDocumentPosition(header) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("reduces the bar to the logo for signed-out pages", () => {
    render(
      <AppShell reduced>
        <h1>Sign in</h1>
      </AppShell>,
    );
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Menu" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Knowledge base" })).toBeInTheDocument();
  });
});

describe("AppShell sign-out slot", () => {
  it("shows the slot in the bar and in the drawer, and nothing without it", async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      <AppShell signOut={<button type="button">Sign out</button>}>
        <h1>Page</h1>
      </AppShell>,
    );
    expect(
      within(screen.getByRole("banner")).getAllByRole("button", { name: "Sign out" }),
    ).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Menu" }));
    expect(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Sign out" }),
    ).toBeInTheDocument();
    unmount();

    render(
      <AppShell>
        <h1>Page</h1>
      </AppShell>,
    );
    expect(screen.queryByRole("button", { name: "Sign out" })).not.toBeInTheDocument();
  });
});

describe("NavDrawer", () => {
  it("opens from the menu button and closes with Escape, returning focus to the button", async () => {
    const user = userEvent.setup();
    render(
      <AppShell>
        <h1>Page</h1>
      </AppShell>,
    );
    const menu = screen.getByRole("button", { name: "Menu" });
    expect(menu).toHaveAttribute("aria-expanded", "false");

    await user.click(menu);
    expect(menu).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("dialog", { name: "Menu" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close menu" })).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(menu).toHaveAttribute("aria-expanded", "false");
    expect(menu).toHaveFocus();
  });

  it("opens and closes by keyboard alone", async () => {
    const user = userEvent.setup();
    render(
      <AppShell>
        <h1>Page</h1>
      </AppShell>,
    );
    const menu = screen.getByRole("button", { name: "Menu" });
    menu.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(menu).toHaveFocus();
  });

  it("closes with its close button and keeps the focus inside while open", async () => {
    const user = userEvent.setup();
    render(
      <AppShell>
        <h1>Page</h1>
      </AppShell>,
    );
    const menu = screen.getByRole("button", { name: "Menu" });
    await user.click(menu);
    const dialog = screen.getByRole("dialog");
    await user.tab();
    await user.tab();
    await user.tab();
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    await user.click(screen.getByRole("button", { name: "Close menu" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(menu).toHaveFocus();
  });
});

describe("NavDrawer links", () => {
  it("closes the drawer when a link is followed", async () => {
    const user = userEvent.setup();
    render(
      <AppShell>
        <h1>Page</h1>
      </AppShell>,
    );
    await user.click(screen.getByRole("button", { name: "Menu" }));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("link", { name: "Home" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("RootLayout", () => {
  it("sets the language and renders the page", () => {
    const html = renderToStaticMarkup(
      <RootLayout>
        <h1>Page</h1>
      </RootLayout>,
    );
    expect(html).toContain('<html lang="en">');
    expect(html).toContain("<h1>Page</h1>");
  });
});
