import { ForbiddenError, listInvitations, listMembers, requireAdmin } from "@annex-hq/auth";
import { getPrincipal } from "../../../lib/principal";
import { messages } from "../../../messages/en";
import { AccountTabs } from "./AccountTabs";
import { Invitations } from "./Invitations";
import { Members } from "./Members";

export default async function AccountsPage() {
  const principal = await getPrincipal();
  let actingUserId: string;
  let members: Awaited<ReturnType<typeof listMembers>>;
  let invitations: Awaited<ReturnType<typeof listInvitations>>;
  try {
    actingUserId = requireAdmin(principal).userId;
    [members, invitations] = await Promise.all([
      listMembers(principal),
      listInvitations(principal),
    ]);
  } catch (error) {
    if (!(error instanceof ForbiddenError)) throw error;
    return <h1 className="text-2xl font-semibold">{messages.noAccess}</h1>;
  }
  return (
    <div className="flex max-w-reading flex-col gap-6">
      <h1 className="text-2xl font-semibold">{messages.accountsTitle}</h1>
      <AccountTabs
        members={<Members members={members} actingUserId={actingUserId} />}
        invitations={<Invitations invitations={invitations} />}
      />
    </div>
  );
}
