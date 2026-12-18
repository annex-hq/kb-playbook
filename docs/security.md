# Security

The app is behind authentication and exposed to the internet: every response carries security headers, and attempts that can be guessed (sign-in, setup secret check, invitation acceptance, the current password of a password change, failed bearer tokens) go through a rate limiter.

## Headers

`apps/web/next.config.ts` sends `securityHeaders()` (`apps/web/src/security-headers.ts`) on every route (`/:path*`).

| Header                      | Value                                                                                                                                                                                                                                                                                                                    |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Content-Security-Policy`   | `default-src 'self'`; scripts and styles `'self' 'unsafe-inline'` (Next.js inlines them and a static header cannot carry a nonce); `'unsafe-eval'` in development only; `object-src 'none'`; `frame-ancestors 'none'`; images, fonts and connections limited to `'self'` (`data:`/`blob:` for images, `data:` for fonts) |
| `Strict-Transport-Security` | `max-age=63072000; includeSubDomains`                                                                                                                                                                                                                                                                                    |
| `X-Content-Type-Options`    | `nosniff`                                                                                                                                                                                                                                                                                                                |
| `Referrer-Policy`           | `strict-origin-when-cross-origin`                                                                                                                                                                                                                                                                                        |
| `X-Frame-Options`           | `DENY`                                                                                                                                                                                                                                                                                                                   |
| `Permissions-Policy`        | accelerometer, autoplay, camera, display-capture, geolocation, gyroscope, magnetometer, microphone, payment and usb denied                                                                                                                                                                                               |

A feature that needs another origin (an image host, an API) widens the matching CSP directive in `security-headers.ts` and its test in the same change.

## Markdown

Markdown written by members is rendered without raw HTML, with `javascript:` and `data:` links neutralised and no external image loaded. One component renders it, `apps/web/src/components/Markdown.tsx` (`react-markdown` and `remark-gfm`, `skipHtml`, no raw HTML plugin): a refused address leaves the text of the link, and every image is shown as a link to it. A text nested more than 100 levels deep in its syntax tree (each list level counts twice) is shown as plain text, so that it cannot overflow the call stack. `Markdown.test.tsx` covers these rules.

## Rate limiter

`limit({ key, max, windowSeconds })` in `packages/auth` (`src/rate-limit.ts`) returns `{ allowed, retryAfterSeconds }`. It is a fixed window per key: the first call of a key starts the window, each call counts (refused ones included), and the first call after `windowSeconds` starts a new window. Counters live in the `rate_limits` Postgres table (one atomic upsert per call), so every serverless instance shares them. `createRateLimiter(db, clock)` builds the same limiter on any database and clock; tests use it with `createTestDb`.

Usage rule: callers choose the key and the numbers. A key names the action and the thing attempted (`sign-in:<login>`, `setup-secret`), never a secret in clear. A caller that gets `allowed: false` refuses the attempt and sends the delay as `Retry-After`. Sign-in, the setup secret check, invitation acceptance and a password change must call `limit()` before checking the credential; failed bearer tokens are counted after the check, per client (`bearer:<clientKey>`, 10 per 15 minutes). `signInWithPassword`, `createFirstAdmin`, the acceptance of an invitation (`invitation:<clientKey>`) and the current-password check of a password change (a per-member key) do, with 5 attempts per 15 minutes (see [authentication.md](authentication.md)).

## Tokens in links

An invitation link carries its token in the path, so `next dev` does not log `/invitation/…` requests (`logging` in `apps/web/next.config.ts`). The form sends the token in its data, never as a bound action argument.

## Tests

`apps/web/src/security-headers.test.ts` covers the headers of the exported config; `packages/auth/src/rate-limit.test.ts` covers the limiter on `createTestDb`. See [testing.md](testing.md).
