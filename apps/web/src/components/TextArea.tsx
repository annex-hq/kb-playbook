"use client";

import type { TextareaHTMLAttributes } from "react";
import { type ControlProps, FieldFrame, useLength } from "./Field";

export interface TextAreaProps
  extends ControlProps,
    Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "maxLength"> {}

/** Multi-line text input, framed like `Field`. */
export function TextArea({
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
  externalLabel = false,
  rows = 4,
  ...rest
}: TextAreaProps) {
  const { length, count } = useLength(value, defaultValue);
  return (
    <FieldFrame {...{ label, help, error, limit, length, id, disabled, externalLabel }}>
      {(control) => (
        <textarea
          {...rest}
          {...control}
          rows={rows}
          value={value}
          defaultValue={defaultValue}
          disabled={disabled}
          onChange={(event) => {
            count(event.target.value);
            onChange?.(event);
          }}
          className={`min-h-11 py-2 ${control.className} ${className}`}
        />
      )}
    </FieldFrame>
  );
}
