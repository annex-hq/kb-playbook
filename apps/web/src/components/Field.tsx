"use client";

import { type InputHTMLAttributes, useId, useState } from "react";

export interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "maxLength"> {
  label: string;
  help?: string;
  error?: string;
  /** Character limit. The counter shows from 80% of it and turns `danger` beyond it. */
  limit?: number;
}

export function ErrorIcon() {
  return (
    <svg
      aria-hidden="true"
      className="size-4 shrink-0"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <circle cx="8" cy="8" r="6.5" />
      <path d="M8 4.5v4M8 11v.01" strokeLinecap="round" />
    </svg>
  );
}

export function Field({
  label,
  help,
  error,
  limit,
  id,
  className = "",
  value,
  defaultValue,
  onChange,
  disabled,
  ...rest
}: FieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const helpId = `${inputId}-help`;
  const errorId = `${inputId}-error`;
  const counterId = `${inputId}-counter`;
  const [typedLength, setTypedLength] = useState(String(defaultValue ?? "").length);
  const length = value === undefined ? typedLength : String(value).length;
  const showCounter = limit !== undefined && length >= limit * 0.8;
  const overLimit = limit !== undefined && length > limit;

  const describedBy =
    [help ? helpId : null, showCounter ? counterId : null, error ? errorId : null]
      .filter(Boolean)
      .join(" ") || undefined;

  let borderClass = "border-border-strong focus-visible:outline-accent";
  if (error) borderClass = "border-danger focus-visible:outline-danger";
  if (disabled) borderClass = "border-disabled";

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={inputId} className="font-semibold">
        {label}
      </label>
      {help ? (
        <p id={helpId} className="text-sm text-text-muted">
          {help}
        </p>
      ) : null}
      <input
        {...rest}
        id={inputId}
        value={value}
        defaultValue={defaultValue}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        onChange={(event) => {
          setTypedLength(event.target.value.length);
          onChange?.(event);
        }}
        className={[
          "h-11 rounded-field border bg-surface px-3 text-base text-text",
          "outline-offset-2 focus-visible:outline-2",
          "disabled:cursor-not-allowed disabled:text-disabled",
          borderClass,
          className,
        ].join(" ")}
      />
      <div className="flex items-start justify-between gap-2 text-sm">
        {error ? (
          <p id={errorId} className="flex items-start gap-1 text-danger">
            <ErrorIcon />
            <span>{error}</span>
          </p>
        ) : (
          <span />
        )}
        {showCounter ? (
          <p
            id={counterId}
            className={overLimit ? "text-danger" : "text-text-muted"}
            data-over-limit={overLimit || undefined}
          >
            {length}/{limit}
          </p>
        ) : null}
      </div>
    </div>
  );
}
