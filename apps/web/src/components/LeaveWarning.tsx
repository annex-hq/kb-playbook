"use client";

import { type RefObject, useEffect, useRef, useState } from "react";
import { messages } from "../messages/en";
import { Dialog } from "./Dialog";

export interface LeaveWarningProps {
  form: RefObject<HTMLFormElement | null>;
  /** The form is being saved or reloaded on purpose: the browser's prompt stays silent. */
  saving?: boolean;
}

const content = (form: HTMLFormElement) => JSON.stringify([...new FormData(form)]);

/**
 * Warns before the input of `form` is lost, while it differs from what the form loaded: the
 * browser's prompt on close and reload, a confirmation on a link or on another form (sign out).
 */
export function LeaveWarning({ form, saving = false }: LeaveWarningProps) {
  const [dirty, setDirty] = useState(false);
  const [leave, setLeave] = useState<{ go: () => void } | null>(null);
  const loaded = useRef<string | null>(null);
  // The member chose to leave: nothing more is asked until they type again.
  const leaving = useRef(false);

  // After each render, for the values that the form sets itself.
  useEffect(() => {
    if (!form.current) return;
    const current = content(form.current);
    loaded.current ??= current;
    setDirty(current !== loaded.current);
  });

  useEffect(() => {
    const element = form.current;
    if (!element) return;
    const compare = () => {
      leaving.current = false;
      setDirty(content(element) !== loaded.current);
    };
    element.addEventListener("input", compare);
    element.addEventListener("change", compare);
    return () => {
      element.removeEventListener("input", compare);
      element.removeEventListener("change", compare);
    };
  }, [form]);

  useEffect(() => {
    if (!dirty || saving) return;
    const prompt = (event: BeforeUnloadEvent) => {
      if (!leaving.current) event.preventDefault();
    };
    window.addEventListener("beforeunload", prompt);
    return () => window.removeEventListener("beforeunload", prompt);
  }, [dirty, saving]);

  // Caught on the window, before the link or the form acts; replayed if the member leaves.
  useEffect(() => {
    if (!dirty) return;
    const hold = (event: Event, go: () => void) => {
      event.preventDefault();
      event.stopPropagation();
      setLeave({
        go: () => {
          leaving.current = true;
          go();
        },
      });
    };
    const click = (event: MouseEvent) => {
      if (leaving.current || event.defaultPrevented || event.button !== 0) return;
      // A modified click opens the link elsewhere and keeps the form.
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element).closest<HTMLAnchorElement>("a[href]");
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      const [address, anchor] = link.href.split("#");
      const samePage = anchor !== undefined && address === window.location.href.split("#")[0];
      if (samePage || !/^https?:/.test(link.href)) return;
      hold(event, () => link.click());
    };
    const submit = (event: SubmitEvent) => {
      const other = event.target as HTMLFormElement;
      if (leaving.current || other === form.current) return;
      hold(event, () => other.requestSubmit(event.submitter));
    };
    window.addEventListener("click", click, true);
    window.addEventListener("submit", submit, true);
    return () => {
      window.removeEventListener("click", click, true);
      window.removeEventListener("submit", submit, true);
    };
  }, [dirty, form]);

  return (
    <Dialog
      open={leave !== null}
      title={messages.leaveTitle}
      cancelLabel={messages.stay}
      confirmLabel={messages.leave}
      onCancel={() => setLeave(null)}
      onConfirm={() => {
        setLeave(null);
        leave?.go();
      }}
    >
      {messages.leaveBody}
    </Dialog>
  );
}
