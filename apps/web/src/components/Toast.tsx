"use client";

import { type ReactNode, useEffect, useRef } from "react";

export interface ToastProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  /** Milliseconds before the toast closes itself. */
  duration?: number;
}

export function Toast({ open, onClose, children, duration = 4000 }: ToastProps) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => onCloseRef.current(), duration);
    return () => clearTimeout(timer);
  }, [open, duration]);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-0 flex justify-center p-4"
    >
      {open ? (
        <div className="pointer-events-auto flex items-center gap-2 rounded-field border border-success bg-surface px-4 py-3 text-text shadow-overlay">
          <svg
            aria-hidden="true"
            className="size-5 shrink-0 text-success"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M4 10.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>{children}</span>
        </div>
      ) : null}
    </div>
  );
}
