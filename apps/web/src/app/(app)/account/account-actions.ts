import {
  type createAuth,
  DISPLAY_NAME_MAX_LENGTH,
  RateLimitedError,
  SESSION_COOKIE_NAME,
  TakenError,
  TOKEN_NAME_MAX_LENGTH,
  type TokenScope,
  ValidationError,
} from "@annex-hq/auth";
import { messages } from "../../../messages/en";
import { type CookieJar, newPasswordErrors, text } from "../../(auth)/auth-actions";
import type { NameState, PasswordState } from "./form-state";

type Auth = Pick<
  ReturnType<typeof createAuth>,
  "changeDisplayName" | "changePassword" | "createToken" | "revokeToken"
>;

/** The behaviour of the Account screen, on injected services, principal and cookie store. */
export function createAccountActions({
  auth,
  principal,
  cookies,
}: {
  auth: Auth;
  principal: () => Promise<Parameters<Auth["changeDisplayName"]>[0]>;
  cookies: () => Promise<Pick<CookieJar, "get">>;
}) {
  async function rename(data: FormData): Promise<NameState> {
    const displayName = text(data, "displayName");
    try {
      await auth.changeDisplayName(await principal(), { displayName });
      return {};
    } catch (error) {
      if (!(error instanceof ValidationError)) throw error;
      const message =
        error instanceof TakenError
          ? messages.nameTaken
          : messages.displayNameInvalid(DISPLAY_NAME_MAX_LENGTH);
      return { error: message, value: displayName };
    }
  }

  async function changePassword(data: FormData): Promise<PasswordState> {
    const errors = newPasswordErrors(data);
    if (errors) return { errors };
    try {
      await auth.changePassword(await principal(), {
        currentPassword: text(data, "currentPassword"),
        newPassword: text(data, "password"),
        sessionToken: (await cookies()).get(SESSION_COOKIE_NAME)?.value ?? "",
      });
      return { errors: {} };
    } catch (error) {
      if (error instanceof RateLimitedError) {
        return { errors: { currentPassword: messages.tooManyAttempts } };
      }
      if (error instanceof ValidationError && error.fields[0] === "currentPassword") {
        return { errors: { currentPassword: messages.currentPasswordIncorrect } };
      }
      throw error;
    }
  }

  /** Answers the plaintext of the new token, which cannot be shown again. */
  async function createToken(data: FormData): Promise<{ token: string } | { error: string }> {
    try {
      const { token } = await auth.createToken(await principal(), {
        name: text(data, "name"),
        // The service refuses anything that is not a scope.
        scope: text(data, "scope") as TokenScope,
      });
      return { token };
    } catch (error) {
      if (!(error instanceof ValidationError)) throw error;
      return { error: messages.displayNameInvalid(TOKEN_NAME_MAX_LENGTH) };
    }
  }

  async function revokeToken(id: string): Promise<void> {
    await auth.revokeToken(await principal(), { id });
  }

  return { rename, changePassword, createToken, revokeToken };
}
