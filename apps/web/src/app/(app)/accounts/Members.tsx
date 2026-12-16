"use client";

import type { MemberSummary } from "@annex-hq/auth";
import { useId, useState, useTransition } from "react";
import { Button } from "../../../components/Button";
import { Dialog } from "../../../components/Dialog";
import { messages } from "../../../messages/en";
import { deactivateMemberAction, reactivateMemberAction } from "./actions";
import { DateValue } from "./DateValue";

/** The members, with their deactivation (confirmed) and reactivation (direct). */
export function Members({
  members,
  actingUserId,
}: {
  members: MemberSummary[];
  /** The admin looking at the screen: their own row has no button. */
  actingUserId: string;
}) {
  /** The member whose deactivation waits for a confirmation. */
  const [target, setTarget] = useState<MemberSummary>();
  const [deactivating, startDeactivating] = useTransition();
  const [reactivatingId, setReactivatingId] = useState<string>();
  const [reactivating, startReactivating] = useTransition();
  const id = useId();

  const deactivate = () => {
    if (target === undefined) return;
    startDeactivating(async () => {
      await deactivateMemberAction(target.userId);
      setTarget(undefined);
    });
  };

  const reactivate = (userId: string) => {
    setReactivatingId(userId);
    startReactivating(() => reactivateMemberAction(userId));
  };

  return (
    <>
      <ul className="flex flex-col gap-3">
        {members.map((member) => (
          <li
            key={member.userId}
            aria-labelledby={`${id}-${member.userId}`}
            className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4 tablet:flex-row tablet:items-center tablet:justify-between"
          >
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <p id={`${id}-${member.userId}`} className="min-w-0 break-words font-semibold">
                  {member.displayName}
                </p>
                {member.active ? null : (
                  <span className="rounded-pill border border-border-strong px-2 text-sm">
                    {messages.deactivatedBadge}
                  </span>
                )}
              </div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4">
                <dt className="text-text-muted">{messages.profileLabel}</dt>
                <dd>{messages.profileNames[member.profile]}</dd>
                <dt className="text-text-muted">{messages.createdLabel}</dt>
                <dd>
                  <DateValue date={member.createdAt} />
                </dd>
              </dl>
            </div>
            {member.userId === actingUserId ? null : (
              // One button for both states, so that the focus stays on the row after the change.
              <Button
                variant="secondary"
                aria-describedby={`${id}-${member.userId}`}
                loading={reactivating && reactivatingId === member.userId}
                onClick={() => (member.active ? setTarget(member) : reactivate(member.userId))}
              >
                {member.active ? messages.deactivate : messages.reactivate}
              </Button>
            )}
          </li>
        ))}
      </ul>

      <Dialog
        open={target !== undefined}
        title={messages.deactivateMemberTitle}
        cancelLabel={messages.cancel}
        confirmLabel={messages.deactivate}
        loading={deactivating}
        onCancel={() => setTarget(undefined)}
        onConfirm={deactivate}
      >
        {target === undefined ? null : messages.deactivateMemberBody(target.displayName)}
      </Dialog>
    </>
  );
}
