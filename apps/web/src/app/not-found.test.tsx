// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import axe from "axe-core";
import { expect, it } from "vitest";
import NotFound from "./not-found";

it("says the page is not found and has no axe violation", async () => {
  const { container } = render(<NotFound />);
  expect(screen.getByRole("heading", { level: 1, name: "Page not found" })).toBeTruthy();
  const result = await axe.run(container, {
    // jsdom has no colour rendering; contrast is covered by globals.test.ts.
    rules: { "color-contrast": { enabled: false } },
  });
  expect(result.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});
