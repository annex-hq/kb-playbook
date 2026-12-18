"use client";

import { useId, useState } from "react";
import { messages } from "../messages/en";
import { Markdown } from "./Markdown";
import { Tabs } from "./Tabs";
import { TextArea, type TextAreaProps } from "./TextArea";

export interface MarkdownFieldProps extends TextAreaProps {
  /** A new value with an `error` shows the Write tab again (the result of a new submit). */
  revealOn?: unknown;
  writeLabel?: string;
  previewLabel?: string;
}

/** A `TextArea` of Markdown with Write and Preview tabs. The text area stays in the form. */
export function MarkdownField({
  label,
  revealOn,
  writeLabel = messages.writeTab,
  previewLabel = messages.previewTab,
  defaultValue,
  onChange,
  ...rest
}: MarkdownFieldProps) {
  const id = useId();
  const [selected, setSelected] = useState(0);
  const [text, setText] = useState(String(defaultValue ?? ""));
  const [seen, setSeen] = useState(revealOn);
  // Adjusted during the render, so that the field is visible when the form focuses its first error.
  if (revealOn !== seen) {
    setSeen(revealOn);
    if (rest.error) setSelected(0);
  }
  // A required text is stored trimmed: the preview shows what the entry page will.
  const stored = rest.required ? text.trim() : text;

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      <Tabs
        label={messages.markdownTabs(label)}
        selected={selected}
        onSelect={setSelected}
        tabs={[
          {
            key: "write",
            label: writeLabel,
            panel: (
              <TextArea
                {...rest}
                id={id}
                label={label}
                externalLabel
                defaultValue={defaultValue}
                onChange={(event) => {
                  setText(event.target.value);
                  onChange?.(event);
                }}
                className="w-full"
              />
            ),
          },
          {
            key: "preview",
            label: previewLabel,
            focusable: true,
            panel:
              selected !== 1 ? null : text.trim() ? (
                <Markdown>{stored}</Markdown>
              ) : (
                <p className="text-text-muted">{messages.nothingToPreview}</p>
              ),
          },
        ]}
      />
    </div>
  );
}
