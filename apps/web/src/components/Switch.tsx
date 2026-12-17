import { type InputHTMLAttributes, useId } from "react";

export interface SwitchProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "role"> {
  label: string;
  /** What the current state means. */
  description: string;
}

/** On/off control: the thumb's position shows the state, not the colour alone. */
export function Switch({ label, description, ...rest }: SwitchProps) {
  const descriptionId = useId();
  return (
    <div className="flex flex-col gap-1">
      <label className="relative flex min-h-11 cursor-pointer items-center gap-3 self-start has-disabled:cursor-not-allowed has-disabled:text-disabled">
        <input
          {...rest}
          type="checkbox"
          // biome-ignore lint/a11y/useAriaPropsForRole: a native checkbox exposes its checked state itself
          role="switch"
          aria-describedby={descriptionId}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className="flex h-6 w-11 shrink-0 items-center rounded-pill border border-border-strong bg-surface px-0.5 outline-offset-2 after:size-4 after:rounded-pill after:bg-border-strong after:transition-transform peer-checked:bg-accent-button peer-checked:after:translate-x-5 peer-checked:after:bg-on-accent-button peer-focus-visible:outline-2 peer-focus-visible:outline-accent"
        />
        <span className="font-semibold">{label}</span>
      </label>
      <p id={descriptionId} className="text-sm text-text-muted">
        {description}
      </p>
    </div>
  );
}
