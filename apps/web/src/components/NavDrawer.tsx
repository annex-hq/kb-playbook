"use client";

import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Button } from "./Button";
import type { NavLink } from "./navigation";

export interface NavDrawerProps {
  links: readonly NavLink[];
  menuLabel: string;
  closeLabel: string;
  navLabel: string;
  /** Rendered after the links (the sign-out action). */
  footer?: ReactNode;
}

const FOCUSABLE = "a[href], button:not([disabled])";

/** Menu button and full-screen drawer, below 1024 px. Escape closes it and focus returns to the button. */
export function NavDrawer({ links, menuLabel, closeLabel, navLabel, footer }: NavDrawerProps) {
  const [open, setOpen] = useState(false);
  const drawerId = useId();
  const menuRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (open) {
      closeRef.current?.focus();
    } else if (wasOpen.current) {
      menuRef.current?.focus();
    }
    wasOpen.current = open;
  }, [open]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      setOpen(false);
      return;
    }
    if (event.key !== "Tab" || !panelRef.current) return;
    const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div className="desktop:hidden">
      <Button
        ref={menuRef}
        variant="secondary"
        aria-expanded={open}
        aria-controls={drawerId}
        onClick={() => setOpen(true)}
      >
        {menuLabel}
      </Button>
      {open ? (
        <div
          id={drawerId}
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-label={menuLabel}
          onKeyDown={handleKeyDown}
          className="fixed inset-0 z-40 flex flex-col gap-6 overflow-y-auto bg-background p-4"
        >
          <div className="flex justify-end">
            <Button ref={closeRef} variant="secondary" onClick={() => setOpen(false)}>
              {closeLabel}
            </Button>
          </div>
          <nav aria-label={navLabel}>
            <ul className="flex flex-col gap-2">
              {links.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    onClick={() => setOpen(false)}
                    className="flex min-h-11 items-center rounded-field px-2 text-xl font-semibold text-accent outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          {footer}
        </div>
      ) : null}
    </div>
  );
}
