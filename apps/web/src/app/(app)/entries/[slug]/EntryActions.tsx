"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Button } from "../../../../components/Button";
import { Dialog } from "../../../../components/Dialog";
import { messages } from "../../../../messages/en";
import { deleteEntryAction, verifyEntryAction } from "../actions";

const linkClass =
  "inline-flex h-11 items-center justify-center rounded-field border border-border-strong px-4 font-semibold outline-offset-2 hover:bg-surface focus-visible:outline-2 focus-visible:outline-accent";

/** The actions of the entry page: inline from 640 px, in a "⋯" menu below. */
export function EntryActions({ slug, title }: { slug: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [verifying, startVerifying] = useTransition();
  const [deleting, startDeleting] = useTransition();
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  // The open menu closes when the member points or tabs elsewhere; its dialog is not elsewhere.
  useEffect(() => {
    if (!open || confirming) return;
    const closeOutside = (event: Event) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("focusin", closeOutside);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("focusin", closeOutside);
    };
  }, [open, confirming]);

  // From 640 px the toggle is not displayed: focusing it does nothing.
  const close = () => {
    setOpen(false);
    toggleRef.current?.focus();
  };

  const verify = () => {
    if (open) close();
    startVerifying(() => verifyEntryAction(slug));
  };

  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Escape from any control of the menu */}
      <div
        ref={rootRef}
        className="relative"
        onKeyDown={(event) => {
          if (event.key === "Escape" && open) close();
        }}
      >
        <Button
          ref={toggleRef}
          variant="secondary"
          className="min-w-11 tablet:hidden"
          aria-label={messages.moreActions}
          aria-expanded={open}
          aria-controls={menuId}
          onClick={() => setOpen(!open)}
        >
          <span aria-hidden="true">⋯</span>
        </Button>
        <div
          id={menuId}
          className={`${open ? "flex" : "hidden"} absolute top-full left-0 z-30 mt-2 min-w-56 flex-col gap-2 rounded-card border border-border bg-surface p-2 shadow-overlay tablet:static tablet:mt-0 tablet:flex tablet:flex-row tablet:flex-wrap tablet:border-0 tablet:bg-transparent tablet:p-0 tablet:shadow-none`}
        >
          <a href={`/entries/${slug}/edit`} className={linkClass}>
            {messages.editEntryLink}
          </a>
          <Button variant="secondary" loading={verifying} onClick={verify}>
            {messages.verifyEntry}
          </Button>
          <a href={`/entries/${slug}/history`} className={linkClass}>
            {messages.historyTitle}
          </a>
          <Button variant="secondary" onClick={() => setConfirming(true)}>
            {messages.deleteEntry}
          </Button>
        </div>
      </div>
      <Dialog
        open={confirming}
        title={messages.deleteEntryTitle}
        cancelLabel={messages.cancel}
        confirmLabel={messages.deleteEntry}
        loading={deleting}
        onCancel={() => setConfirming(false)}
        onConfirm={() => startDeleting(() => deleteEntryAction(slug))}
      >
        <p className="break-words">{messages.deleteEntryBody(title)}</p>
      </Dialog>
    </>
  );
}
