import { ForbiddenError, listInvitations } from "@annex-hq/auth";
import { getPrincipal } from "../../../lib/principal";
import { messages } from "../../../messages/en";
import { Invitations } from "./Invitations";

export default async function AccountsPage() {
  let invitations: Awaited<ReturnType<typeof listInvitations>>;
  try {
    invitations = await listInvitations(await getPrincipal());
  } catch (error) {
    if (!(error instanceof ForbiddenError)) throw error;
    return <h1 className="text-2xl font-semibold">{messages.noAccess}</h1>;
  }
  return (
    <div className="flex max-w-reading flex-col gap-6">
      <h1 className="text-2xl font-semibold">{messages.accountsTitle}</h1>
      <Invitations invitations={invitations} />
    </div>
  );
}
