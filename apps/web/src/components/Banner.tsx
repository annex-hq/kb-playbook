import type { ReactNode } from "react";
import { Button } from "./Button";
import { ErrorIcon } from "./Field";

export interface BannerProps {
  /** `form`: summary of a form's errors, at the top of the form. `server`: persistent network or server error. */
  variant: "form" | "server";
  title: string;
  children?: ReactNode;
  /** `server` only: shows the retry button. */
  onRetry?: () => void;
  retryLabel?: string;
}

export function Banner({ variant, title, children, onRetry, retryLabel = "Retry" }: BannerProps) {
  return (
    <div
      role="alert"
      data-variant={variant}
      className="flex flex-col gap-3 rounded-card border border-danger bg-surface p-4 text-text tablet:flex-row tablet:items-start"
    >
      <div className="flex flex-1 items-start gap-2">
        <span className="mt-1 text-danger">
          <ErrorIcon />
        </span>
        <div className="flex flex-col gap-1">
          <p className="font-semibold text-danger">{title}</p>
          {children ? <div className="text-base">{children}</div> : null}
        </div>
      </div>
      {variant === "server" && onRetry ? (
        <Button variant="secondary" onClick={onRetry}>
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}
