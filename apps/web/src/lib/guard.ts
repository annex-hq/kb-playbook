import type { Principal } from "@annex-hq/auth";

/** The pages open to nobody-signed-in. Every other page needs a member. */
export const PUBLIC_PATHS = ["/setup", "/sign-in"] as const;

export const SIGN_IN_PATH = "/sign-in";

/** Where to send a request: the sign-in page with its own path as return address, or nowhere (`null`). */
export function guardRedirect(
  principal: Principal,
  request: { pathname: string; search: string },
): string | null {
  if (principal.kind === "member") return null;
  if ((PUBLIC_PATHS as readonly string[]).includes(request.pathname)) return null;
  return `${SIGN_IN_PATH}?next=${encodeURIComponent(`${request.pathname}${request.search}`)}`;
}
