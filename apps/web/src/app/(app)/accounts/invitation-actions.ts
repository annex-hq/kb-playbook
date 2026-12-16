import type { createAuth, Principal, Profile } from "@annex-hq/auth";

type Auth = Pick<ReturnType<typeof createAuth>, "createInvitation" | "revokeInvitation">;

/** The invitation behaviour of the Accounts screen, on injected services and principal. */
export function createInvitationActions({
  auth,
  principal,
  appUrl,
}: {
  auth: Auth;
  principal: () => Promise<Principal>;
  /** `APP_URL`: the origin of the invitation link. */
  appUrl: string;
}) {
  /** Creates an invitation and answers its link, which cannot be shown again. */
  async function create(data: FormData): Promise<{ link: string }> {
    // The service refuses anything that is not a profile.
    const profile = (data.get("profile") ?? undefined) as Profile | undefined;
    const { token } = await auth.createInvitation(await principal(), { profile });
    return { link: new URL(`/invitation/${token}`, appUrl).toString() };
  }

  async function revoke(id: string): Promise<void> {
    await auth.revokeInvitation(await principal(), { id });
  }

  return { create, revoke };
}
