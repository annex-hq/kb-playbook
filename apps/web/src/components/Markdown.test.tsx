// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { describe, expect, it } from "vitest";
import { Markdown } from "./Markdown";

const view = (text: string) => render(<Markdown>{text}</Markdown>).container;

describe("Markdown", () => {
  it("renders GFM tables and code blocks, both scrollable, without axe violation", async () => {
    const container = view(
      "| Name | Value |\n| --- | --- |\n| a | 1 |\n\n```ts\nconst a = 1;\n```\n\n- [x] done\n- [ ] left",
    );
    const table = screen.getByRole("table");
    expect(within(table).getByRole("columnheader", { name: "Name" })).toBeInTheDocument();
    expect(within(table).getByRole("cell", { name: "1" })).toBeInTheDocument();
    expect(table.parentElement).toHaveClass("markdown-table");
    expect(table.parentElement).toHaveAttribute("tabindex", "0");
    expect(container.querySelector("pre > code")).toHaveTextContent("const a = 1;");
    expect(container.querySelector("pre")).toHaveAttribute("tabindex", "0");
    const result = await axe.run(container, {
      // A fragment has no landmark of its own.
      rules: { region: { enabled: false }, "color-contrast": { enabled: false } },
    });
    expect(result.violations.map((v) => v.id)).toEqual([]);
  });

  it("puts the headings of a text below those of the screen", () => {
    view("# Top\n\n## Under");
    expect(screen.getByRole("heading", { level: 3 })).toHaveTextContent("Top");
    expect(screen.getByRole("heading", { level: 4 })).toHaveTextContent("Under");
  });

  it("ignores raw HTML", () => {
    const container = view(
      'Before <img src="https://evil.example/a.png" onerror="alert(1)"> after\n\n<script>alert(1)</script>\n\n<iframe src="https://evil.example"></iframe>',
    );
    expect(container.querySelector("img, script, iframe")).toBeNull();
    expect(container.textContent).toContain("Before");
    expect(container.textContent).not.toContain("<");
  });

  it.each([
    "[bad](javascript:alert(1))",
    "[bad](JavaScript:alert(1))",
    "[bad](data:text/html;base64,PHNjcmlwdD4=)",
    "[bad][ref]\n\n[ref]: javascript:alert(1)",
  ])("leaves only the text of %j", (text) => {
    const container = view(text);
    expect(container.querySelector("a")).toBeNull();
    expect(container).toHaveTextContent("bad");
    expect(container.innerHTML).not.toMatch(/javascript:|data:/i);
  });

  it.each(["https://evil.example/a.png", "//evil.example/a.png"])(
    "shows the image %s as a link, loading nothing",
    (address) => {
      const container = view(`![diagram](${address})`);
      expect(container.querySelector("img")).toBeNull();
      expect(screen.getByRole("link", { name: "diagram" })).toHaveAttribute("href", address);
    },
  );

  it("shows a data image as its text, loading nothing", () => {
    const container = view("![](data:image/png;base64,iVBORw0KGgo=)");
    expect(container.querySelector("img, a")).toBeNull();
    expect(container).toHaveTextContent("Image");
    expect(container.innerHTML).not.toContain("data:");
  });

  it("keeps one link for a linked image", () => {
    const container = view("[![badge](https://evil.example/a.png)](https://example.com)");
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelectorAll("a")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "badge" })).toHaveAttribute(
      "href",
      "https://example.com",
    );
  });

  it("gives the footnotes of two texts distinct anchors", () => {
    const { container } = render(
      <>
        <Markdown>{"One[^1]\n\n[^1]: a"}</Markdown>
        <Markdown>{"Two[^1]\n\n[^1]: b"}</Markdown>
      </>,
    );
    const ids = [...container.querySelectorAll("[id]")].map((element) => element.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const reference of container.querySelectorAll("[aria-describedby]")) {
      expect(ids).toContain(reference.getAttribute("aria-describedby"));
    }
  });

  it.each([
    ["blockquotes", `${">".repeat(3000)}a`],
    ["bullets", `${"- ".repeat(2000)}a`],
    ["ordered lists", `${"1. ".repeat(2000)}a`],
    ["lists in blockquotes", `${"> - ".repeat(1000)}a`],
    ["strong emphasis", `${"**".repeat(3000)}a${"**".repeat(3000)}`],
    ["emphasis", `${"*a _b ".repeat(1666)}x${" c_ d*".repeat(1666)}`],
  ])(
    "shows deeply nested %s as plain text",
    (_, text) => {
      const container = view(text);
      expect(container.textContent).toBe(text);
      expect(container.querySelectorAll(".markdown *")).toHaveLength(1);
    },
    // The longest of these texts takes seconds to parse.
    30_000,
  );

  it.each([
    ["images", `${"![".repeat(2500)}x${"](a)".repeat(2500)}`],
    ["emphasis", "*a".repeat(10_000)],
    ["links", `${"[".repeat(5000)}x${"](a)".repeat(3000)}`],
  ])("shows %s left open in one paragraph as plain text, quickly", (_, text) => {
    const start = Date.now();
    const container = view(text);
    expect(Date.now() - start).toBeLessThan(1000);
    expect(container.textContent).toBe(text);
  });

  it("still renders many links in separate paragraphs", () => {
    const text = Array.from({ length: 600 }, (_, i) => `[a${i}](https://example.com/${i})`).join(
      "\n\n",
    );
    expect(view(text).querySelectorAll("a")).toHaveLength(600);
  });

  it("still renders ordinary nesting", () => {
    const container = view(`${"> ".repeat(10)}- **a _b_ c**`);
    expect(container.querySelectorAll("blockquote")).toHaveLength(10);
    expect(container.querySelector("li strong em")).toHaveTextContent("b");
  });
});
