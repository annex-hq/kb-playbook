// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ScreenTitle } from "./ScreenTitle";

const { usePathname } = vi.hoisted(() => ({ usePathname: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname }));

describe("ScreenTitle", () => {
  it.each([
    ["/entries/env", "Entry"],
    // Slugs that read like the last part of another screen.
    ["/entries/history", "Entry"],
    ["/entries/edit", "Entry"],
    ["/entries/env/edit", "Edit entry"],
    ["/entries/env/history", "History"],
    ["/entries/history/edit", "Edit entry"],
    ["/entries/edit/history", "History"],
    ["/new-entry", "New entry"],
    ["/", "Home"],
  ])("titles %s %j", (path, title) => {
    usePathname.mockReturnValue(path);
    const { container } = render(<ScreenTitle fallback="Home" />);
    expect(container).toHaveTextContent(title);
    expect(container.textContent).toBe(title);
  });
});
