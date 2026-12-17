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
 * `data:` addresses are emptied and no image is loaded.
 */
export function Markdown({ children }: { children: string }) {
  // Several texts share a page: the anchors of their footnotes must not collide.
  const prefix = `${useId()}-`;
  return (
    <div className="markdown">
      <ReactMarkdown
        skipHtml
        remarkPlugins={[remarkGfm]}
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
