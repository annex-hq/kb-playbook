"use client";

import type { ComponentProps, MouseEvent } from "react";
import { Spinner } from "./Spinner";

export type ButtonVariant = "primary" | "secondary" | "destructive" | "link";

export interface ButtonProps extends ComponentProps<"button"> {
  variant?: ButtonVariant;
  /** Shows a spinner, keeps the width and blocks clicks. */
  loading?: boolean;
  /** Full width on mobile (main form actions). */
  fullWidth?: boolean;
}

const variants: Record<ButtonVariant, string> = {
  primary:
    "bg-accent-button text-on-accent-button enabled:hover:bg-accent-button-hover enabled:active:bg-accent-button-active",
  secondary:
    "border border-border-strong bg-transparent text-text enabled:hover:bg-surface enabled:active:bg-border",
  destructive:
    "bg-danger-button text-on-accent-button enabled:hover:bg-danger-button-hover enabled:active:bg-danger-button-active",
  link: "bg-transparent text-accent underline-offset-4 enabled:hover:underline enabled:active:opacity-80",
};

export function Button({
  variant = "primary",
  loading = false,
  fullWidth = false,
  type = "button",
  disabled,
  className = "",
  onClick,
  children,
  ...rest
}: ButtonProps) {
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (loading) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
  };

  return (
    <button
      {...rest}
      type={type}
      disabled={disabled}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
      data-variant={variant}
      onClick={handleClick}
      className={[
        "relative inline-flex h-11 items-center justify-center rounded-field px-4 text-base font-semibold",
        "outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent",
        "disabled:cursor-not-allowed disabled:opacity-50",
        loading ? "cursor-wait" : "",
        fullWidth ? "w-full tablet:w-auto" : "",
        variants[variant],
        className,
      ].join(" ")}
    >
      <span className={loading ? "opacity-0" : ""}>{children}</span>
      {loading ? (
        <span className="absolute inset-0 flex items-center justify-center">
          <Spinner />
        </span>
      ) : null}
    </button>
  );
}
