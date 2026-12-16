import { anonymous, invitationIsValid } from "@annex-hq/auth";
import { messages } from "../../../../messages/en";
import { AcceptForm, InvalidInvitation } from "../../AcceptForm";

// Reads the database on every request, never at build time.
export const dynamic = "force-dynamic";

/** Open to everyone: a signed-in member sees the form too. */
export default async function InvitationPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const valid = await invitationIsValid(anonymous, { token });
  return (
    <>
      <h1 className="text-2xl font-semibold">{messages.invitationTitle}</h1>
      {valid ? <AcceptForm token={token} /> : <InvalidInvitation />}
    </>
  );
}
