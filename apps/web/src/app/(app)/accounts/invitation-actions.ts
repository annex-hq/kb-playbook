import {
  type createAuth,
  INVITATION_VALIDITY_MAX_DAYS,
  type Principal,
  type Profile,
  ValidationError,
} from "@annex-hq/auth";
import { messages } from "../../../messages/en";
import type { ValidityState } from "./form-state";

type Auth = Pick<
  ReturnType<typeof createAuth>,
  "createInvitation" | "revokeInvitation" | "setInvitationValidityDays"
>;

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

  async function setValidity(data: FormData): Promise<ValidityState> {
    const value = String(data.get("days") ?? "");
    try {
      // The service refuses anything that is not a whole number of days in range.
      await auth.setInvitationValidityDays(await principal(), { days: Number(value) });
      return {};
    } catch (error) {
      if (!(error instanceof ValidationError)) throw error;
      return { error: messages.linkValidityInvalid(INVITATION_VALIDITY_MAX_DAYS), value };
    }
  }

  return { create, revoke, setValidity };
}
