import { useId } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { messages } from "../messages/en";

/** The part of an HTML syntax tree node that the image plugin reads and writes. */
interface Node {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: Node[];
}

/**
 * Turns every image into a link to it, so that nothing is loaded; inside a link, into its text.
 * Also prefixes the one anchor of the footnotes that `clobberPrefix` leaves alone.
 */
function rewrite({ prefix }: { prefix: string }) {
  const walk = (node: Node, inLink: boolean) => {
    const properties = node.properties;
    if (properties?.id === "footnote-label") properties.id = `${prefix}footnote-label`;
    if (properties?.ariaDescribedBy) properties.ariaDescribedBy = `${prefix}footnote-label`;
    node.children = node.children?.map((child) => {
      if (child.tagName !== "img") {
        walk(child, inLink || child.tagName === "a");
        return child;
      }
      const { src, alt } = child.properties ?? {};
      const text: Node = { type: "text", value: String(alt || messages.imageLink) };
      if (inLink) return text;
      return { type: "element", tagName: "a", properties: { href: src }, children: [text] };
    });
  };
  return (tree: Node) => walk(tree, false);
}

/** Far deeper than a written text; rendering a few thousand levels overflows the call stack. */
const MAX_NESTING = 100;

// Quotes, list items and footnotes opened on one line, checked before parsing: the time the parser
// takes grows with the square of their number.
const TOO_MANY_BLOCKS = new RegExp(
  `^(?:[ \\t]*(?:>|[-+*][ \\t]|\\d{1,9}[.)][ \\t]|\\[\\^[^\\]\\s]*\\]:)){${MAX_NESTING + 1}}`,
  "m",
);

/**
 * Links, images and emphasis left open in one paragraph: the parser's time grows faster than the
 * square of their number (measured: 500 ![ take 0.3 s, 2,500 take 7 s). Far more than a written text.
 */
const MAX_OPENERS = 500;

function tooManyOpeners(text: string) {
  return text.split(/\n[ \t]*\n/).some((paragraph) => {
    let count = 0;
    for (const char of paragraph)
      if ((char === "[" || char === "*") && ++count > MAX_OPENERS) return true;
    return false;
  });
}

const PLAIN_TEXT = "whitespace-pre-wrap break-words";

/** The part of a Markdown syntax tree that the nesting limit reads and writes. */
interface Tree {
  type: string;
  children?: Tree[];
  data?: Record<string, unknown>;
}

/** Empties and marks a tree nested too deep. Walks without recursion. */
function cut(tree: Tree) {
  const left: [Tree, number][] = [[tree, 0]];
  for (let next = left.pop(); next; next = left.pop()) {
    const [node, depth] = next;
    if (depth > MAX_NESTING) {
      tree.children = [];
      tree.data = { tooDeep: true };
      return;
    }
    for (const child of node.children ?? []) left.push([child, depth + 1]);
  }
}

/**
 * Shows a text nested too deep as it is written. The tree is cut as the parser returns it, before
 * the recursive passes that follow, GFM's first: this plugin comes before `remarkGfm`.
 */
function limitNesting(this: { data(): object }) {
  const data = this.data() as { fromMarkdownExtensions?: unknown[] };
  data.fromMarkdownExtensions = [...(data.fromMarkdownExtensions ?? []), { transforms: [cut] }];
  return (tree: Tree, file: { value: unknown }) => {
    if (!tree.data?.tooDeep) return;
    const text = { type: "text", value: String(file.value) };
    tree.children = [
      { type: "paragraph", data: { hProperties: { className: PLAIN_TEXT }, hChildren: [text] } },
    ];
  };
}

// The screen already has its `h1` and one `h2` per field: the headings of a text come below.
const components: Components = {
  h1: ({ node, ...props }) => <h3 {...props} />,
  h2: ({ node, ...props }) => <h4 {...props} />,
  h3: ({ node, ...props }) => <h5 {...props} />,
  h4: ({ node, ...props }) => <h6 {...props} />,
  h5: ({ node, ...props }) => <h6 {...props} />,
  // A refused address is emptied by react-markdown: what is left of the link is its text.
  a: ({ node, href, children, ...props }) =>
    href ? (
      <a {...props} href={href}>
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  // Wide blocks scroll on their own, and take the focus so that the keyboard can scroll them.
  pre: ({ node, ...props }) => (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable area must be reachable by keyboard
    <pre {...props} tabIndex={0} />
  ),
  table: ({ node, ...props }) => (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrollable area must be reachable by keyboard
    <div className="markdown-table" tabIndex={0}>
      <table {...props} />
    </div>
  ),
  // The only inputs are the boxes of a task list, which have no label of their own.
  input: ({ node, ...props }) => (
    <input {...props} aria-label={props.checked ? messages.taskDone : messages.taskNotDone} />
  ),
};

/**
 * The text of a member written in GitHub Flavored Markdown. Raw HTML is dropped, `javascript:` and
 * `data:` addresses are emptied and no image is loaded. A text nested too deep, or with too many open links or emphases, is shown as written.
 */
export function Markdown({ children }: { children: string }) {
  // Several texts share a page: the anchors of their footnotes must not collide.
  const prefix = `${useId()}-`;
  if (TOO_MANY_BLOCKS.test(children) || tooManyOpeners(children)) {
    return (
      <div className="markdown">
        <p className={PLAIN_TEXT}>{children}</p>
      </div>
    );
  }
  return (
    <div className="markdown">
      <ReactMarkdown
        skipHtml
        remarkPlugins={[limitNesting, remarkGfm]}
        rehypePlugins={[[rewrite, { prefix }]]}
        remarkRehypeOptions={{
          clobberPrefix: prefix,
          footnoteLabel: messages.footnotes,
          footnoteBackLabel: messages.footnoteBack,
        }}
        components={components}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
