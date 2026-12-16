import type { createAuth, Principal } from "@annex-hq/auth";

type Auth = Pick<ReturnType<typeof createAuth>, "deactivateMember" | "reactivateMember">;

/** The member behaviour of the Accounts screen, on injected services and principal. */
export function createMemberActions({
  auth,
  principal,
}: {
  auth: Auth;
  principal: () => Promise<Principal>;
}) {
  async function deactivate(userId: string): Promise<void> {
    await auth.deactivateMember(await principal(), { userId });
  }

  async function reactivate(userId: string): Promise<void> {
    await auth.reactivateMember(await principal(), { userId });
  }

  return { deactivate, reactivate };
}
