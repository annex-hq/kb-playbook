import { anonymous, setupIsOpen } from "@annex-hq/auth";
import { notFound } from "next/navigation";
import { messages } from "../../../messages/en";
import { SetupForm } from "../SetupForm";

// Reads the database on every request, never at build time.
export const dynamic = "force-dynamic";

export default async function SetupPage() {
  // Once an account exists the page does not exist.
  if (!(await setupIsOpen(anonymous))) notFound();
  return (
    <>
      <h1 className="text-2xl font-semibold">{messages.setupTitle}</h1>
      <p className="text-text-muted">{messages.setupIntro}</p>
      <SetupForm />
    </>
  );
}
