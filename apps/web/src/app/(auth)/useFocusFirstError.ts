"use client";

import { useEffect, useRef } from "react";

/** After each submit, moves focus to the first field in error of the form (`aria-invalid`). */
export function useFocusFirstError(state: unknown) {
  const form = useRef<HTMLFormElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new state is a new submit result, whose errors must be announced again
  useEffect(() => {
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [state]);
  return form;
}
