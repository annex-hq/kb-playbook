"use client";

import { ENTRY_LIMITS, ENTRY_STATUSES, slugify } from "@annex-hq/knowledge/rules";
import { unstable_rethrow } from "next/navigation";
import {
  type FormEvent,
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
} from "react";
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
import { createEntryAction, updateEntryAction } from "./actions";
import { type EditedEntry, type EntryFormState, newEntryForm } from "./form-state";

const labels = messages.entryFieldLabels;

function Padlock() {
  return (
    <svg
      aria-hidden="true"
      className="size-4 shrink-0"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    >
      <rect x="3" y="7" width="10" height="7" rx="1" />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
    </svg>
  );
}

/** The form of an entry: creates one, or edits `entry`. */
export function EntryForm({ entry }: { entry?: EditedEntry }) {
  const save = entry ? updateEntryAction.bind(null, entry.slug) : createEntryAction;
  const [state, action, pending] = useActionState(
    // A save that throws (network down, server error) must not reach an error boundary, which would
    // unmount the form and lose what was typed.
    async (previous: EntryFormState, data: FormData): Promise<EntryFormState> => {
      try {
        return await save(previous, data);
      } catch (error) {
        // A redirect travels as an error.
        unstable_rethrow(error);
        return { ...previous, errors: {}, refusal: "failed" };
      }
    },
    entry ? { errors: {}, values: entry.values } : newEntryForm,
  );
  const form = useFocusFirstError(state);
  const { errors, values } = state;
  // The slug follows the title until the member edits it.
  const [slug, setSlug] = useState(values.slug);
  const [slugEdited, setSlugEdited] = useState(false);
  const [isPrivate, setPrivate] = useState(values.private);
  const privateLocked = entry !== undefined && !entry.canMakePrivate;
  let privateDescription: string = isPrivate ? messages.privateOn : messages.privateOff;
  if (privateLocked) privateDescription = messages.onlyAuthorPrivate;

  // A refusal of the whole save has no field to focus: its banner, at the top, takes the focus.
  const refusal = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new state is a new submit result, whose refusal must be shown again
  useEffect(() => {
    refusal.current?.focus();
  }, [state]);

  // Reloaded after the render that silences the unsaved warning.
  const [reloading, setReloading] = useState(false);
  useEffect(() => {
    if (reloading) window.location.reload();
  }, [reloading]);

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
      {state.refusal ? (
        <div ref={refusal} tabIndex={-1}>
          <RefusalBanner refusal={state.refusal} onReload={() => setReloading(true)} />
        </div>
      ) : null}
      {entry ? <input type="hidden" name="expectedUpdatedAt" value={entry.updatedAt} /> : null}
      <Field
        {...field("title")}
        required
        onChange={(event) => {
          if (!entry && !slugEdited) setSlug(slugify(event.target.value));
        }}
      />
      <Field
        name="slug"
        label={labels.slug}
        limit={ENTRY_LIMITS.slug}
        value={slug}
        error={errors.slug}
        required={!entry}
        readOnly={entry !== undefined}
        help={
          entry ? (
            <span className="flex items-center gap-1">
              <Padlock />
              {messages.slugLocked}
            </span>
          ) : undefined
        }
        autoCapitalize="none"
        spellCheck={false}
        className={entry ? "font-mono text-text-muted" : "font-mono"}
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
        description={privateDescription}
        checked={isPrivate}
        disabled={privateLocked}
        onChange={(event) => setPrivate(event.target.checked)}
      />
      <div>
        <Button type="submit" loading={pending} fullWidth>
          {entry ? messages.save : messages.createEntrySubmit}
        </Button>
      </div>
      <LeaveWarning form={form} saving={pending || reloading} />
    </form>
  );
}

function RefusalBanner({
  refusal,
  onReload,
}: {
  refusal: NonNullable<EntryFormState["refusal"]>;
  onReload: () => void;
}) {
  if (refusal === "changed") {
    return (
      <Banner
        variant="server"
        title={messages.entryChanged}
        onRetry={onReload}
        retryLabel={messages.reload}
      />
    );
  }
  if (refusal === "failed") return <Banner variant="server" title={messages.saveFailed} />;
  const title = refusal === "not_found" ? messages.entryNotFound : messages.onlyAuthorPrivate;
  return <Banner variant="form" title={title} />;
}
