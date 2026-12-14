/**
 * Components use role tokens only: no colour literal and no `dark:` variant.
 * Returns what a component source breaks of that rule.
 */
const RULES: ReadonlyArray<readonly [string, RegExp]> = [
  ["hex colour", /#[0-9a-fA-F]{3,8}\b/],
  ["colour function", /\b(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color|color-mix)\(/],
  [
    "Tailwind palette or white/black utility",
    /\b[a-z-]*(?:bg|text|border|ring|outline|fill|stroke|from|via|to|divide|decoration|shadow|accent|caret)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)(?:-\d{2,3})?\b/,
  ],
  ["dark: variant", /\bdark:/],
];

export function findColourViolations(source: string): string[] {
  return RULES.filter(([, pattern]) => pattern.test(source)).map(([name]) => name);
}
