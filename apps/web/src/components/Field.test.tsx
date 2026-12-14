// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Field } from "./Field";

describe("Field", () => {
  it("associates the always visible label with the input", async () => {
    render(<Field label="Title" />);
    const input = screen.getByLabelText("Title");
    expect(input.tagName).toBe("INPUT");
    await userEvent.click(screen.getByText("Title"));
    expect(input).toHaveFocus();
  });

  it("links the help text to the input", () => {
    render(<Field label="Title" help="Short and specific" />);
    expect(screen.getByLabelText("Title")).toHaveAccessibleDescription("Short and specific");
  });

  it("shows the error with an icon and links it to the input", () => {
    render(<Field label="Title" help="Short" error="Title is required" />);
    const input = screen.getByLabelText("Title");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Short Title is required");
    expect(input).toHaveClass("border-danger");
    const message = screen.getByText("Title is required");
    expect(message.parentElement).toHaveClass("text-danger");
    expect(message.parentElement?.querySelector("svg[aria-hidden='true']")).not.toBeNull();
  });

  it("is not invalid without an error", () => {
    render(<Field label="Title" />);
    const input = screen.getByLabelText("Title");
    expect(input).not.toHaveAttribute("aria-invalid");
    expect(input).toHaveClass("border-border-strong");
  });

  it("renders disabled", () => {
    render(<Field label="Title" disabled />);
    expect(screen.getByLabelText("Title")).toBeDisabled();
  });

  it("shows the counter from 80% of the limit and in danger beyond it", async () => {
    const user = userEvent.setup();
    render(<Field label="Name" limit={10} />);
    const input = screen.getByLabelText("Name");
    expect(screen.queryByText(/\/10/)).toBeNull();
    await user.type(input, "1234567");
    expect(screen.queryByText(/\/10/)).toBeNull();
    await user.type(input, "8");
    expect(screen.getByText("8/10")).toHaveClass("text-text-muted");
    await user.type(input, "901");
    const counter = screen.getByText("11/10");
    expect(counter).toHaveClass("text-danger");
    expect(input).toHaveAccessibleDescription("11/10");
  });

  it("counts a controlled value", () => {
    render(<Field label="Name" limit={5} value="abcde" onChange={() => {}} />);
    expect(screen.getByText("5/5")).toBeInTheDocument();
  });
});
