"use client";

import { ENTRY_LIMITS, ENTRY_STATUSES, slugify } from "@annex-hq/knowledge/rules";
import { type FormEvent, startTransition, useActionState, useState } from "react";
import { Banner } from "../../../components/Banner";
import { Button } from "../../../components/Button";
import { Field } from "../../../components/Field";
import { LeaveWarning } from "../../../components/LeaveWarning";
import { MarkdownField } from "../../../components/MarkdownField";
import { Select } from "../../../components/Select";
import { Switch } from "../../../components/Switch";
import { TextArea } from "../../../components/TextArea";
import { messages } from "../../../messages/en";
import { useFocusFirstError } from "../../(auth)/useFocusFirstError";
import { createEntryAction } from "./actions";
import { newEntryForm } from "./form-state";

const labels = messages.entryFieldLabels;

/** The creation form of an entry. */
export function EntryForm() {
  const [state, action, pending] = useActionState(createEntryAction, newEntryForm);
  const form = useFocusFirstError(state);
  const { errors, values } = state;
  // The slug follows the title until the member edits it.
  const [slug, setSlug] = useState(values.slug);
  const [slugEdited, setSlugEdited] = useState(false);
  const [isPrivate, setPrivate] = useState(values.private);

  // React resets a form after its `action`, which would lose a choice of the select: submit by hand.
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => action(data));
  };

  const field = (name: Exclude<keyof typeof ENTRY_LIMITS, "slug">) => ({
    name,
    label: labels[name],
    limit: ENTRY_LIMITS[name],
    defaultValue: values[name],
    error: errors[name],
  });

  return (
    <form ref={form} action={action} onSubmit={submit} noValidate className="flex flex-col gap-4">
      {Object.keys(errors).length > 0 ? (
        <Banner variant="form" title={messages.formErrors} />
      ) : null}
      <Field
        {...field("title")}
        required
        onChange={(event) => {
          if (!slugEdited) setSlug(slugify(event.target.value));
        }}
      />
      <Field
        name="slug"
        label={labels.slug}
        limit={ENTRY_LIMITS.slug}
        value={slug}
        error={errors.slug}
        required
        autoCapitalize="none"
        spellCheck={false}
        className="font-mono"
        onChange={(event) => {
          setSlug(event.target.value);
          setSlugEdited(true);
        }}
      />
      <TextArea {...field("summary")} required rows={2} />
      <TextArea {...field("appliesWhen")} required rows={2} />
      <MarkdownField {...field("rule")} revealOn={state} required />
      <MarkdownField {...field("rationale")} revealOn={state} required />
      <Field
        name="tags"
        label={labels.tags}
        help={messages.tagsHelp}
        defaultValue={values.tags}
        error={errors.tags}
        autoCapitalize="none"
        spellCheck={false}
        className="font-mono"
      />
      <TextArea {...field("notAppliesWhen")} rows={2} />
      <MarkdownField {...field("alternatives")} revealOn={state} />
      <MarkdownField {...field("body")} revealOn={state} rows={8} />
      <Select
        name="status"
        label={labels.status}
        defaultValue={values.status}
        error={errors.status}
      >
        {ENTRY_STATUSES.map((status) => (
          <option key={status} value={status}>
            {messages.statusNames[status]}
          </option>
        ))}
      </Select>
      <Switch
        name="private"
        label={labels.private}
        description={isPrivate ? messages.privateOn : messages.privateOff}
        checked={isPrivate}
        onChange={(event) => setPrivate(event.target.checked)}
      />
      <div>
        <Button type="submit" loading={pending} fullWidth>
          {messages.createEntrySubmit}
        </Button>
      </div>
      <LeaveWarning form={form} saving={pending} />
    </form>
  );
}
