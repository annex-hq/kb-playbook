import { type Principal, resolvePrincipal, SESSION_COOKIE_NAME } from "@annex-hq/auth";
import { cookies } from "next/headers";
import { cache } from "react";

/** The principal of the request, resolved once from the session cookie and shared by everything that renders it. */
export const getPrincipal = cache(async (): Promise<Principal> => {
  const jar = await cookies();
  return resolvePrincipal({ cookie: jar.get(SESSION_COOKIE_NAME)?.value });
});
