// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Banner } from "./Banner";

describe("Banner", () => {
  it("renders the form-level summary as an alert", () => {
    render(
      <Banner variant="form" title="2 fields need attention">
        <ul>
          <li>Title is required</li>
        </ul>
      </Banner>,
    );
    const banner = screen.getByRole("alert");
    expect(banner).toHaveTextContent("2 fields need attention");
    expect(banner).toHaveTextContent("Title is required");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("renders the persistent server error with a Retry button", async () => {
    const onRetry = vi.fn();
    render(
      <Banner variant="server" title="Connection lost" onRetry={onRetry}>
        Check your network.
      </Banner>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("takes a translated retry label", () => {
    render(<Banner variant="server" title="x" onRetry={() => {}} retryLabel="Réessayer" />);
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeInTheDocument();
  });
});
