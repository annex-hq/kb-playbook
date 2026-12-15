import { resolvePrincipal, SESSION_COOKIE_NAME } from "@annex-hq/auth";
import { type NextRequest, NextResponse } from "next/server";
import { guardRedirect } from "./lib/guard";

/** Signed-out requests go to the sign-in page, with their own path as return address. */
export async function proxy(request: NextRequest) {
  const principal = await resolvePrincipal({
    cookie: request.cookies.get(SESSION_COOKIE_NAME)?.value,
  });
  const { pathname, search } = request.nextUrl;
  const target = guardRedirect(principal, { pathname, search });
  return target ? NextResponse.redirect(new URL(target, request.url)) : NextResponse.next();
}

export const config = {
  // Static assets and the crawler file are not pages; `/api` and `/mcp` authenticate by bearer token,
  // never by the session cookie, and answer 401 themselves.
  matcher: ["/((?!_next/|api(?:/|$)|mcp(?:/|$)|favicon.ico|robots.txt).*)"],
};
