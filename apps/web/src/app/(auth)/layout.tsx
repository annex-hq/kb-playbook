import type { ReactNode } from "react";
import { AppShell } from "../../components/AppShell";

/** Signed-out pages: the bar holds the logo only. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <AppShell reduced>
      <div className="mx-auto flex max-w-md flex-col gap-4">{children}</div>
    </AppShell>
  );
}
