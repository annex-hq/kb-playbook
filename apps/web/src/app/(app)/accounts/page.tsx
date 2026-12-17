import {
  ForbiddenError,
  getInvitationValidityDays,
  INVITATION_VALIDITY_MAX_DAYS,
  listInvitations,
  listMembers,
  requireAdmin,
} from "@annex-hq/auth";
import { getPrincipal } from "../../../lib/principal";
import { messages } from "../../../messages/en";
import { AccountTabs } from "./AccountTabs";
import { Invitations } from "./Invitations";
import { LinkValidityForm } from "./LinkValidityForm";
import { Members } from "./Members";

export default async function AccountsPage() {
  const principal = await getPrincipal();
  let actingUserId: string;
  let members: Awaited<ReturnType<typeof listMembers>>;
  let invitations: Awaited<ReturnType<typeof listInvitations>>;
  let validityDays: number;
  try {
    actingUserId = requireAdmin(principal).userId;
    [members, invitations, validityDays] = await Promise.all([
      listMembers(principal),
      listInvitations(principal),
      getInvitationValidityDays(principal),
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
        invitations={
          <>
            <Invitations invitations={invitations} />
            <LinkValidityForm days={validityDays} maxDays={INVITATION_VALIDITY_MAX_DAYS} />
          </>
        }
      />
    </div>
  );
}
