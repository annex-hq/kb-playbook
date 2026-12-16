"use client";

import type { InvitationSummary } from "@annex-hq/auth";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Button } from "../../../components/Button";
import { Dialog } from "../../../components/Dialog";
import { Field } from "../../../components/Field";
import { Toast } from "../../../components/Toast";
import { messages } from "../../../messages/en";
import { createInvitationAction, revokeInvitationAction } from "./actions";

// A fixed time zone: the server and the browser render the same text.
const dateFormat = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

function DateValue({ date }: { date: Date }) {
  return <time dateTime={date.toISOString()}>{dateFormat.format(date)} UTC</time>;
}

/** Invite with a profile, the one-time link, and the pending invitations with their revocation. */
export function Invitations({ invitations }: { invitations: InvitationSummary[] }) {
  const [link, setLink] = useState<string>();
  const [copied, setCopied] = useState(false);
  const [creating, startCreating] = useTransition();
  /** The invitation whose revocation waits for a confirmation. */
  const [target, setTarget] = useState<string>();
  const [revoking, startRevoking] = useTransition();
  const [revokedCount, setRevokedCount] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = useId();

  // The revoked row and its button are gone: the focus goes back to the list.
  useEffect(() => {
    if (revokedCount > 0) heading.current?.focus();
  }, [revokedCount]);

  const invite = (data: FormData) =>
    startCreating(async () => {
      const created = await createInvitationAction(data);
      setLink(created.link);
      setCopied(false);
    });

  const revoke = () => {
    if (target === undefined) return;
    startRevoking(async () => {
      await revokeInvitationAction(target);
      setTarget(undefined);
      setRevokedCount((count) => count + 1);
    });
  };

  const copy = async () => {
    if (link === undefined) return;
    await navigator.clipboard.writeText(link);
    setCopied(true);
  };

  return (
    <>
      <form action={invite} className="flex flex-col gap-4">
        <fieldset className="flex flex-wrap gap-4">
          <legend className="font-semibold">{messages.profileLabel}</legend>
          {(["member", "admin"] as const).map((profile) => (
            <label key={profile} className="flex min-h-11 min-w-11 items-center gap-2">
              <input
                type="radio"
                name="profile"
                value={profile}
                defaultChecked={profile === "member"}
                className="size-5 accent-accent-button"
              />
              {messages.profileNames[profile]}
            </label>
          ))}
        </fieldset>
        <div>
          <Button type="submit" loading={creating} fullWidth>
            {messages.inviteSubmit}
          </Button>
        </div>
      </form>

      {link === undefined ? null : (
        <div className="flex flex-col gap-2">
          <Field
            label={messages.invitationLinkLabel}
            help={messages.invitationLinkHelp}
            value={link}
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

      <section aria-labelledby={`${id}-heading`} className="flex flex-col gap-3">
        <h2 ref={heading} id={`${id}-heading`} tabIndex={-1} className="text-xl font-semibold">
          {messages.invitationsTitle}
        </h2>
        {invitations.length === 0 ? (
          <p className="text-text-muted">{messages.noPendingInvitations}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {invitations.map((invitation) => (
              <li
                key={invitation.id}
                className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4 tablet:flex-row tablet:items-center tablet:justify-between"
              >
                <dl id={`${id}-${invitation.id}`} className="grid grid-cols-[auto_1fr] gap-x-4">
                  <dt className="text-text-muted">{messages.profileLabel}</dt>
                  <dd>{messages.profileNames[invitation.profile]}</dd>
                  <dt className="text-text-muted">{messages.invitedByLabel}</dt>
                  <dd className="break-words">{invitation.invitedBy}</dd>
                  <dt className="text-text-muted">{messages.createdLabel}</dt>
                  <dd>
                    <DateValue date={invitation.createdAt} />
                  </dd>
                  <dt className="text-text-muted">{messages.expiresLabel}</dt>
                  <dd>
                    <DateValue date={invitation.expiresAt} />
                  </dd>
                </dl>
                <Button
                  variant="secondary"
                  aria-describedby={`${id}-${invitation.id}`}
                  onClick={() => setTarget(invitation.id)}
                >
                  {messages.revoke}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Dialog
        open={target !== undefined}
        title={messages.revokeInvitationTitle}
        cancelLabel={messages.cancel}
        confirmLabel={messages.revoke}
        loading={revoking}
        onCancel={() => setTarget(undefined)}
        onConfirm={revoke}
      >
        {messages.revokeInvitationBody}
      </Dialog>
      <Toast open={copied} onClose={() => setCopied(false)}>
        {messages.linkCopied}
      </Toast>
    </>
  );
}
