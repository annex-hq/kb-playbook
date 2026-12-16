import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AppShell } from "../../components/AppShell";
import { Button } from "../../components/Button";
import { getPrincipal } from "../../lib/principal";
import { messages } from "../../messages/en";
import { signOutAction } from "../(auth)/actions";

/** Pages of a signed-in member: the full bar, with the sign-out action. */
export default async function AppLayout({ children }: { children: ReactNode }) {
  // The proxy already sends a signed-out request to the sign-in page; this keeps a page closed without it.
  const principal = await getPrincipal();
  if (principal.kind === "anonymous") redirect("/sign-in");
  return (
    <AppShell
      profile={principal.member.profile}
      signOut={
        <form action={signOutAction}>
          <Button type="submit" variant="secondary">
            {messages.signOut}
          </Button>
        </form>
      }
    >
      {children}
    </AppShell>
  );
}
