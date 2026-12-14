// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Toast } from "./Toast";

describe("Toast", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("lives in a polite live region that exists before the message", () => {
    const { container, rerender } = render(
      <Toast open={false} onClose={() => {}}>
        Saved
      </Toast>,
    );
    const region = container.querySelector("[aria-live='polite']");
    expect(region).not.toBeNull();
    expect(screen.queryByText("Saved")).toBeNull();
    rerender(
      <Toast open onClose={() => {}}>
        Saved
      </Toast>,
    );
    expect(region).toContainElement(screen.getByText("Saved"));
  });

  it("closes after 4 seconds", () => {
    const onClose = vi.fn();
    render(
      <Toast open onClose={onClose}>
        Saved
      </Toast>,
    );
    act(() => vi.advanceTimersByTime(3999));
    expect(onClose).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("does not start a timer while closed", () => {
    const onClose = vi.fn();
    render(
      <Toast open={false} onClose={onClose}>
        Saved
      </Toast>,
    );
    act(() => vi.advanceTimersByTime(10000));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("keeps its timer when the parent re-renders with a new onClose", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(
      <Toast open onClose={first}>
        Saved
      </Toast>,
    );
    act(() => vi.advanceTimersByTime(3000));
    rerender(
      <Toast open onClose={second}>
        Saved
      </Toast>,
    );
    act(() => vi.advanceTimersByTime(1000));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
  });
});
