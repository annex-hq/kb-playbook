"use client";

import { useEffect, useState } from "react";
import { Toast } from "../../../../components/Toast";

/** Says what was just done to the entry, once: the flag leaves the address, so a reload is silent. */
export function EntryToast({ message }: { message: string }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    // Opened after mounting: a live region announces only what appears in it.
    setOpen(true);
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  return (
    <Toast open={open} onClose={() => setOpen(false)}>
      {message}
    </Toast>
  );
}
