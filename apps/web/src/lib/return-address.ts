const HOME = "/";
// A placeholder origin to check where a value resolves, never used as a destination.
const BASE = "http://return-address.invalid";

/**
 * The path to return to after sign-in. Only a path of this application is kept: anything that a browser
 * could resolve to another site (`//host`, `https://…`, backslashes, control characters) gives the home page.
 */
export function safeReturnAddress(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//")) return HOME;
  // Backslashes and control characters (tabs and line breaks are dropped by URL parsers) hide a host.
  // biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting control characters is the point
  if (/[\\\u0000-\u001f\u007f]/.test(value)) return HOME;
  try {
    const url = new URL(value, BASE);
    if (url.origin !== BASE) return HOME;
    // Dot segments can leave a leading `//` (`/.//host`), which a browser reads as another site.
    if (url.pathname.startsWith("//")) return HOME;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return HOME;
  }
}
