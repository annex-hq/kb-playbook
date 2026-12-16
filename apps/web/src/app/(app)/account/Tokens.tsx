"use client";

import type { TokenSummary } from "@annex-hq/auth";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Button } from "../../../components/Button";
import { Dialog } from "../../../components/Dialog";
import { Field } from "../../../components/Field";
import { Toast } from "../../../components/Toast";
import { messages } from "../../../messages/en";
import { DateValue } from "../accounts/DateValue";
import { createTokenAction, revokeTokenAction } from "./actions";

/** Create a token, see its plaintext once, and the active tokens with their revocation. */
export function Tokens({ tokens }: { tokens: TokenSummary[] }) {
  const [token, setToken] = useState<string>();
  const [failure, setFailure] = useState<{ error: string; name: string; scope: string }>();
  const [copied, setCopied] = useState(false);
  const [creating, startCreating] = useTransition();
  /** The token whose revocation waits for a confirmation. */
  const [target, setTarget] = useState<TokenSummary>();
  const [revoking, startRevoking] = useTransition();
  const [revokedCount, setRevokedCount] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();

  // The revoked row and its button are gone: the focus goes back to the list.
  useEffect(() => {
    if (revokedCount > 0) heading.current?.focus();
  }, [revokedCount]);

  // Not `useActionState`: it would send the previous result, a token, back as an argument, which Next logs.
  const create = (data: FormData) =>
    startCreating(async () => {
      const created = await createTokenAction(data);
      setCopied(false);
      if ("error" in created) {
        // React resets the form after its action: what was chosen comes back as the default.
        setFailure({
          error: created.error,
          name: String(data.get("name") ?? ""),
          scope: String(data.get("scope") ?? ""),
        });
        return;
      }
      setFailure(undefined);
      setToken(created.token);
    });

  const revoke = () => {
    if (target === undefined) return;
    startRevoking(async () => {
      await revokeTokenAction(target.id);
      setTarget(undefined);
      setRevokedCount((count) => count + 1);
    });
  };

  const copy = async () => {
    if (token === undefined) return;
    await navigator.clipboard.writeText(token);
    setCopied(true);
  };

  return (
    <>
      <h2
        ref={heading}
        id={`${id}-heading`}
        tabIndex={-1}
        className="text-xl font-semibold outline-accent"
      >
        {messages.apiTokensTitle}
      </h2>
      <form action={create} noValidate className="flex flex-col gap-4">
        <Field
          label={messages.tokenNameLabel}
          name="name"
          autoComplete="off"
          defaultValue={failure?.name}
          error={failure?.error}
        />
        <fieldset className="flex flex-wrap gap-4">
          <legend className="font-semibold">{messages.scopeLabel}</legend>
          {(["full_access", "read_only"] as const).map((scope) => (
            <label key={scope} className="flex min-h-11 min-w-11 items-center gap-2">
              <input
                type="radio"
                name="scope"
                value={scope}
                defaultChecked={scope === (failure?.scope ?? "full_access")}
                className="size-5 accent-accent-button"
              />
              {messages.scopeNames[scope]}
            </label>
          ))}
        </fieldset>
        <div>
          <Button type="submit" loading={creating} fullWidth>
            {messages.createTokenSubmit}
          </Button>
        </div>
      </form>

      {token === undefined ? null : (
        <div className="flex flex-col gap-2">
          <Field
            label={messages.tokenLabel}
            help={messages.tokenShownOnce}
            value={token}
            readOnly
            onFocus={(event) => event.target.select()}
          />
          <div>
            <Button variant="secondary" onClick={copy}>
              {messages.copy}
            </Button>
          </div>
        </div>
      )}

      {tokens.length === 0 ? (
        <p className="text-text-muted">{messages.noTokens}</p>
      ) : (
        <ul aria-labelledby={`${id}-heading`} className="flex flex-col gap-3">
          {tokens.map((row) => (
            <li
              key={row.id}
              aria-labelledby={`${id}-${row.id}`}
              className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4 tablet:flex-row tablet:items-center tablet:justify-between"
            >
              <div className="flex min-w-0 flex-col gap-1">
                <p id={`${id}-${row.id}`} className="break-words font-semibold">
                  {row.name}
                </p>
                <dl className="grid grid-cols-[auto_1fr] gap-x-4">
                  <dt className="text-text-muted">{messages.scopeLabel}</dt>
                  <dd>{messages.scopeNames[row.scope]}</dd>
                  <dt className="text-text-muted">{messages.createdLabel}</dt>
                  <dd>
                    <DateValue date={row.createdAt} />
                  </dd>
                  <dt className="text-text-muted">{messages.lastUsedLabel}</dt>
                  <dd>
                    {row.lastUsedAt ? <DateValue date={row.lastUsedAt} /> : messages.neverUsed}
                  </dd>
                </dl>
              </div>
              <Button
                variant="secondary"
                aria-describedby={`${id}-${row.id}`}
                onClick={() => setTarget(row)}
              >
                {messages.revoke}
              </Button>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={target !== undefined}
        title={messages.revokeTokenTitle}
        cancelLabel={messages.cancel}
        confirmLabel={messages.revoke}
        loading={revoking}
        onCancel={() => setTarget(undefined)}
        onConfirm={revoke}
      >
        {target === undefined ? null : messages.revokeTokenBody(target.name)}
      </Dialog>
      <Toast open={copied} onClose={() => setCopied(false)}>
        {messages.tokenCopied}
      </Toast>
    </>
  );
}
