"use client";

import { useEffect, useState } from "react";
import { Toast } from "../../../../components/Toast";
import { messages } from "../../../../messages/en";

/** Says that the entry was created, once: the flag leaves the address, so a reload is silent. */
export function CreatedToast() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    // Opened after mounting: a live region announces only what appears in it.
    setOpen(true);
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  return (
    <Toast open={open} onClose={() => setOpen(false)}>
      {messages.entryCreated}
    </Toast>
  );
}
