/** Escapes the characters a regular expression would read as syntax. */
const literal = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * `text` with each case-insensitive occurrence of a word marked. Text and words are rendered as
 * text by React, never as HTML.
 */
export function Highlight({ text, words }: { text: string; words: string[] }) {
  if (words.length === 0) return text;
  // Longest first, so a word that contains another is marked whole.
  const pattern = [...words]
    .sort((a, b) => b.length - a.length)
    .map(literal)
    .join("|");
  // With a capturing group, the matches sit at the odd indexes of the split.
  const parts = text.split(new RegExp(`(${pattern})`, "gi"));
  return parts.map((part, index) =>
    index % 2 === 1 ? (
      <mark
        // biome-ignore lint/suspicious/noArrayIndexKey: the parts of a fixed text keep their order
        key={index}
        className="bg-transparent font-semibold text-inherit underline decoration-2 underline-offset-2"
      >
        {part}
      </mark>
    ) : (
      part
    ),
  );
}
