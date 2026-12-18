"use client";

import { countCharacters } from "@annex-hq/knowledge/rules";
import { type InputHTMLAttributes, type ReactNode, useId, useState } from "react";

/** What every form control takes around the control itself. */
export interface ControlProps {
  label: string;
  help?: ReactNode;
  error?: string;
  /** Character limit. The counter shows from 80% of it and turns `danger` beyond it. */
  limit?: number;
  /** The label is rendered by the caller, tied to the control by its `id`. */
  externalLabel?: boolean;
}

export interface FieldProps
  extends ControlProps,
    Omit<InputHTMLAttributes<HTMLInputElement>, "maxLength"> {}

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

/** The characters of a control's value, controlled or not, as the limits count them. */
export function useLength(value: unknown, defaultValue: unknown) {
  const [typed, setTyped] = useState(() => countCharacters(String(defaultValue ?? "")));
  return {
    length: value === undefined ? typed : countCharacters(String(value)),
    count: (text: string) => setTyped(countCharacters(text)),
  };
}

/** Label, help, error and counter around a control, linked to it by the props given to `children`. */
export function FieldFrame({
  label,
  help,
  error,
  limit,
  length = 0,
  id,
  disabled,
  externalLabel,
  children,
}: ControlProps & {
  length?: number;
  id?: string | undefined;
  disabled?: boolean | undefined;
  children: (control: {
    id: string;
    "aria-invalid": true | undefined;
    "aria-describedby": string | undefined;
    className: string;
  }) => ReactNode;
}) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const helpId = `${inputId}-help`;
  const errorId = `${inputId}-error`;
  const counterId = `${inputId}-counter`;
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
      {externalLabel ? null : (
        <label htmlFor={inputId} className="font-semibold">
          {label}
        </label>
      )}
      {help ? (
        <p id={helpId} className="text-sm text-text-muted">
          {help}
        </p>
      ) : null}
      {children({
        id: inputId,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": describedBy,
        className: [
          "rounded-field border bg-surface px-3 text-base text-text",
          "outline-offset-2 focus-visible:outline-2",
          "disabled:cursor-not-allowed disabled:text-disabled",
          borderClass,
        ].join(" "),
      })}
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
  const { length, count } = useLength(value, defaultValue);
  return (
    <FieldFrame {...{ label, help, error, limit, length, id, disabled }}>
      {(control) => (
        <input
          {...rest}
          {...control}
          value={value}
          defaultValue={defaultValue}
          disabled={disabled}
          onChange={(event) => {
            count(event.target.value);
            onChange?.(event);
          }}
          className={`h-11 ${control.className} ${className}`}
        />
      )}
    </FieldFrame>
  );
}
