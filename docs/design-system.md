# Design system

Sober, dense, readable working tool, like technical documentation. Mobile first, light and dark themes, strings up to 40% longer than English must fit, touch targets at least 44×44 px, state never conveyed by colour alone. Tailwind CSS v4 in `apps/web`; the tokens live in `apps/web/src/app/globals.css` and the components in `apps/web/src/components/`.

## Rule: role tokens only

Components use colour roles (`bg-surface`, `text-text-muted`, `border-border-strong`, `outline-accent`…) and never a colour literal (hex, `rgb()`, `hsl()`, Tailwind palette such as `bg-blue-600`, `white`, `black`) nor a `dark:` variant. A theme switch only changes the values of the role variables. `apps/web/src/components/colours.test.ts` fails when a component source breaks the rule (`findColourViolations` in `colours.ts`).

## Tokens

CSS variables in `@theme static` (all are emitted, used or not), named by role. `--color-*: initial` removes the default Tailwind palette. Dark values apply under `:root[data-theme="dark"]` and, when no `data-theme` attribute is set, under `@media (prefers-color-scheme: dark)` on `:root:not([data-theme])`. `data-theme="light"` keeps the light values whatever the system theme.

| Role                                                    | Light   | Dark    |
| ------------------------------------------------------- | ------- | ------- |
| `background`                                            | #FAFAF9 | #0C0A09 |
| `surface`                                               | #FFFFFF | #1C1917 |
| `text`                                                  | #1C1917 | #FAFAF9 |
| `text-muted`                                            | #57534E | #A8A29E |
| `border`                                                | #E7E5E4 | #44403C |
| `border-strong`                                         | #78716C | #78716C |
| `accent` (links, text)                                  | #2563EB | #60A5FA |
| `accent-button` (fill)                                  | #2563EB | #2563EB |
| `on-accent-button`                                      | #FFFFFF | #FFFFFF |
| `danger`                                                | #B91C1C | #F87171 |
| `danger-button` (fill)                                  | #B91C1C | #B91C1C |
| `success`                                               | #15803D | #4ADE80 |
| `notice` (amber, reserved for the impersonation banner) | #B45309 | #FBBF24 |
| `disabled`                                              | #A8A29E | #78716C |

`accent-button-hover`, `accent-button-active`, `danger-button-hover` and `danger-button-active` are derived (`color-mix` of the fill with black, 8% and 16%).

- **Typography**: system font stack for text (`font-sans`), `ui-monospace, monospace` for code, slugs and tags (`font-mono`); no font is loaded. Body 16 px, line height 1.6; scale 14/16/20/24/30 (`text-sm`, `base`, `xl`, `2xl`, `3xl`); weights 400 and 600.
- **Spacing**: step of 4 px (`--spacing: 4px`, so `p-4` is 16 px); used values 4, 8, 12, 16, 24, 32, 48.
- **Radii**: `rounded-field` 6 px (fields, buttons), `rounded-card` 10 px, `rounded-pill` 999 px (tags, badges).
- **Shadow**: `shadow-overlay` (a utility reading `var(--shadow-overlay)` at use time) for menus and dialogs: `0 4px 16px rgb(0 0 0 / 0.12)` in light, a 1 px `border` in dark.
- **Breakpoints**, mobile first: base below 640 px, `tablet:` from 640 px, `desktop:` from 1024 px. Reading width capped at 72 characters (`max-w-reading`).

### Contrast

`apps/web/src/app/globals.test.ts` computes the WCAG 2.x ratio of each pair in both themes and fails under the minimum:

| Pair                                 | Minimum |
| ------------------------------------ | ------- |
| `text` / `background`                | 4.5     |
| `text-muted` / `surface`             | 4.5     |
| `accent` / `surface`                 | 4.5     |
| `on-accent-button` / `accent-button` | 4.5     |
| `on-accent-button` / `danger-button` | 4.5     |
| `danger` / `surface`                 | 4.5     |
| `success` / `surface`                | 4.5     |
| `notice` / `surface`                 | 4.5     |
| `border-strong` / `background`       | 3       |

The same test checks every role value of both themes and that the `prefers-color-scheme` block equals the `data-theme="dark"` block.

## Components

Each works in both themes from 320 px wide. Labels default to English; each takes a prop for the translated text.

- **`Button`** — `variant`: `primary` (`accent-button`, one per screen), `secondary` (`border-strong` border, transparent), `destructive` (`danger-button`), `link` (`accent` text). States: rest, hover (fill darkened 8%, enabled buttons only), focus (2 px `accent` outline, 2 px offset), active, disabled (opacity 0.5, `not-allowed`, native `disabled`), `loading` (spinner over the transparent label so the width and the accessible name are kept, `aria-busy` and `aria-disabled`, clicks ignored, focus kept). Height 44 px, padding 16 px, text 16 px weight 600. `fullWidth` makes it full width below 640 px (main form actions). `type` defaults to `button`. A Client Component (`"use client"`): it owns its click handler, so Server Components such as the app layout can render it.
- **`Field`** — text input. The label is always visible and tied to the input (`htmlFor`); `help` (14 px `text-muted`), `error` (below, `danger`, with an icon, `aria-invalid`) and the counter are linked through `aria-describedby`. States: rest (`border-strong`), focus (`accent` outline), error (`danger` border and message), disabled. `limit` shows the counter `n/limit` from 80% of the limit and in `danger` beyond it; the input is not truncated. Characters are counted as the services count them (`countCharacters` of `@annex-hq/knowledge/rules`: code points, a line break being one). `FieldFrame` and `useLength` (`Field.tsx`) give `TextArea` and `Select` the same label, help, error and counter.
- **`TextArea`** — multi-line input with the props and states of `Field`; `rows` (default 4), resizable.
- **`Tabs`** — ARIA tabs (`label`, `tabs`, `selected`, `onSelect`): arrows, Home and End move between them, 44 px targets, every panel stays mounted. Used by the Accounts screen and `MarkdownField`.
- **`Markdown`** — a member's Markdown, styled by the `.markdown` block of `globals.css`; a Server or Client Component (see [security.md](security.md)).
- **`MarkdownField`** — `TextArea` with Write and Preview tabs, the label above them (`externalLabel`); `revealOn` brings the Write tab back on a new submit result that has an error.
- **`LeaveWarning`** — given a `form` ref, warns before its unsaved input is lost (see [entries.md](entries.md)); `saving` silences the browser's prompt during a save or a deliberate reload.
- **`Select`** — native select framed like `Field`; its options are its children.
- **`Switch`** — on/off control (a checkbox with `role="switch"`) with a visible label and a `description` of the current state, linked through `aria-describedby`. The state is shown by the position of the thumb, not by colour alone; the label row is 44 px high.
- **`Banner`** — `variant="form"`: `danger` summary of a form's errors, at the top of the form; `variant="server"`: persistent network or server error with a Retry button (`onRetry`, `retryLabel`). `role="alert"`, with an icon.
- **`Toast`** — `success` toast at the bottom, closed after 4 s (`duration`) through `onClose`. The `aria-live="polite"` region is always rendered so the message is announced when it appears.
- **`Dialog`** — confirmation dialog: title, body, Cancel (secondary) and confirm (destructive, `loading`); a bottom sheet below 640 px, centred from 640 px. `role="dialog"`, `aria-modal`, named by its title. Initial focus on Cancel; Tab and Shift+Tab cycle inside, focus moved outside is brought back; Escape cancels; focus returns to the opener on close.

There is no `/_design` page: the components are exercised by their colocated tests (`*.test.tsx`, jsdom with Testing Library, see [testing.md](testing.md)).
