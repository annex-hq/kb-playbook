// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button, type ButtonVariant } from "./Button";

describe("Button", () => {
  it("is a Client Component, so Server Components can render it (it owns an onClick handler)", () => {
    const source = readFileSync("src/components/Button.tsx", "utf8");
    expect(source).toMatch(/^"use client";/);
  });

  it.each<ButtonVariant>(["primary", "secondary", "destructive", "link"])(
    "renders the %s variant with an accessible name",
    (variant) => {
      render(<Button variant={variant}>Save</Button>);
      const button = screen.getByRole("button", { name: "Save" });
      expect(button).toHaveAttribute("data-variant", variant);
      expect(button).toHaveClass("h-11");
    },
  );

  it("uses the role token of its variant", () => {
    render(
      <>
        <Button variant="primary">P</Button>
        <Button variant="destructive">D</Button>
        <Button variant="link">L</Button>
      </>,
    );
    expect(screen.getByRole("button", { name: "P" })).toHaveClass("bg-accent-button");
    expect(screen.getByRole("button", { name: "D" })).toHaveClass("bg-danger-button");
    expect(screen.getByRole("button", { name: "L" })).toHaveClass("text-accent");
  });

  it("fires onClick from the keyboard", async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    render(<Button onClick={onClick}>Save</Button>);
    await user.tab();
    expect(screen.getByRole("button", { name: "Save" })).toHaveFocus();
    await user.keyboard("{Enter}");
    await user.keyboard(" ");
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it("does not fire clicks when disabled", async () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Save
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Save" });
    expect(button).toBeDisabled();
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("does not fire clicks when loading, keeps its label and shows a spinner", async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    render(
      <Button loading onClick={onClick}>
        Save
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Save" });
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(button.querySelector("svg.animate-spin")).not.toBeNull();
    expect(button).toHaveClass("cursor-wait");
    expect(screen.getByText("Save")).not.toHaveClass("invisible", "hidden");
    await user.click(button);
    button.focus();
    await user.keyboard("{Enter}");
    expect(onClick).not.toHaveBeenCalled();
  });

  it("is full width on mobile on request", () => {
    render(<Button fullWidth>Save</Button>);
    expect(screen.getByRole("button", { name: "Save" })).toHaveClass("w-full", "tablet:w-auto");
  });

  it("defaults to type button so it never submits a form by accident", () => {
    render(<Button>Save</Button>);
    expect(screen.getByRole("button", { name: "Save" })).toHaveAttribute("type", "button");
  });
});
