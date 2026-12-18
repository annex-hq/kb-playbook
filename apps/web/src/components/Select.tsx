import type { SelectHTMLAttributes } from "react";
import { type ControlProps, FieldFrame } from "./Field";

export interface SelectProps
  extends Omit<ControlProps, "limit">,
    SelectHTMLAttributes<HTMLSelectElement> {}

/** Native select, framed like `Field`. Its options are its children. */
export function Select({ label, help, error, id, className = "", disabled, ...rest }: SelectProps) {
  return (
    <FieldFrame {...{ label, help, error, id, disabled }}>
      {(control) => (
        <select
          {...rest}
          {...control}
          disabled={disabled}
          className={`h-11 ${control.className} ${className}`}
        />
      )}
    </FieldFrame>
  );
}
