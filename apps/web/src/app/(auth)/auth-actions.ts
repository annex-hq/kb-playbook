import {
  anonymous,
  sessionCookie as buildSessionCookie,
  type createAuth,
  ForbiddenError,
  InvalidCredentialsError,
  NotFoundError,
  PASSWORD_MIN_LENGTH,
  RateLimitedError,
  SESSION_COOKIE_NAME,
  type sessionCookie,
  ValidationError,
} from "@annex-hq/auth";
import { safeReturnAddress } from "../../lib/return-address";
import { messages } from "../../messages/en";
import type { FormState, SetupField, SignInField } from "./form-state";

/** A form state, or where to go next (`redirect`), or the page does not exist (`notFound`). */
export type Outcome<Field extends string> =
  FormState<Field> | { redirect: string } | { notFound: true };

type Auth = Pick<
  ReturnType<typeof createAuth>,
  "createFirstAdmin" | "signInWithPassword" | "revokeSession" | "resolvePrincipal"
>;

/** The part of the cookie store the actions use; Next's `cookies()` fits it. */
export type CookieJar = {
  get(name: string): { value: string } | undefined;
  set(cookie: ReturnType<typeof sessionCookie>): unknown;
  delete(name: string): unknown;
};

const text = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
};

/** The setup, sign-in and sign-out behaviour of the screens, on injected services and cookie store. */
export function createAuthActions({
  auth,
  cookies,
  secure,
}: {
  auth: Auth;
  cookies: () => Promise<CookieJar>;
  /** The cookie is `secure` when the deployment is served over HTTPS. */
  secure: boolean;
}) {
  async function startSession(session: { token: string; expiresAt: Date }) {
    (await cookies()).set(buildSessionCookie(session, { production: secure }));
  }

  async function setup(data: FormData): Promise<Outcome<SetupField>> {
    const input = {
      setupSecret: text(data, "setupSecret"),
      login: text(data, "login").trim(),
      displayName: text(data, "displayName"),
      password: text(data, "password"),
    };
    const values = { login: input.login, displayName: input.displayName };
    const errors: FormState<SetupField>["errors"] = {};
    if (input.password.length < PASSWORD_MIN_LENGTH) {
      errors.password = messages.passwordTooShort(PASSWORD_MIN_LENGTH);
    } else if (input.password !== text(data, "passwordConfirmation")) {
      errors.passwordConfirmation = messages.passwordsDoNotMatch;
    }
    if (Object.keys(errors).length > 0) return { errors, values };

    try {
      await auth.createFirstAdmin(anonymous, input);
      const session = await auth.signInWithPassword(anonymous, {
        login: input.login,
        password: input.password,
      });
      await startSession(session);
      return { redirect: "/" };
    } catch (error) {
      if (error instanceof NotFoundError) return { notFound: true };
      if (error instanceof ForbiddenError) {
        return { errors: { setupSecret: messages.setupSecretIncorrect }, values };
      }
      if (error instanceof RateLimitedError) {
        return { errors: { setupSecret: messages.tooManyAttempts }, values };
      }
      if (error instanceof ValidationError) {
        return { errors: { [error.fields[0] ?? "setupSecret"]: error.message }, values };
      }
      throw error;
    }
  }

  async function signIn(data: FormData): Promise<Outcome<SignInField>> {
    const login = text(data, "login").trim();
    const password = text(data, "password");
    const values = { login };
    const errors: FormState<SignInField>["errors"] = {};
    if (login === "") errors.login = messages.loginRequired;
    if (password === "") errors.password = messages.passwordRequired;
    if (Object.keys(errors).length > 0) return { errors, values };

    try {
      await startSession(await auth.signInWithPassword(anonymous, { login, password }));
      return { redirect: safeReturnAddress(data.get("next")) };
    } catch (error) {
      // One message for an unknown login and a wrong password: it never says which.
      if (error instanceof InvalidCredentialsError) {
        return { errors: { password: messages.invalidCredentials }, values };
      }
      if (error instanceof RateLimitedError) {
        return { errors: { login: messages.tooManyAttempts }, values };
      }
      throw error;
    }
  }

  /** Revokes the session of the cookie, clears the cookie and answers where to go. */
  async function signOut(): Promise<{ redirect: string }> {
    const jar = await cookies();
    const token = jar.get(SESSION_COOKIE_NAME)?.value;
    if (token) {
      const principal = await auth.resolvePrincipal({ cookie: token });
      if (principal.kind === "member") await auth.revokeSession(principal, { token });
    }
    jar.delete(SESSION_COOKIE_NAME);
    return { redirect: "/sign-in" };
  }

  return { setup, signIn, signOut };
}
