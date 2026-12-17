"use client";

import { useActionState, useEffect, useState } from "react";
import { Button } from "../../../components/Button";
import { Field } from "../../../components/Field";
import { Toast } from "../../../components/Toast";
import { messages } from "../../../messages/en";
import { useFocusFirstError } from "../../(auth)/useFocusFirstError";
import { setInvitationValidityAction } from "./actions";

/** The number of days a new invitation link stays valid. */
export function LinkValidityForm({ days, maxDays }: { days: number; maxDays: number }) {
  const [state, action, pending] = useActionState(setInvitationValidityAction, undefined);
  const form = useFocusFirstError(state);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setSaved(state !== undefined && state.error === undefined);
  }, [state]);

  return (
    <>
      <form ref={form} action={action} noValidate className="flex flex-col gap-4">
        <Field
          label={messages.linkValidityLabel}
          help={messages.linkValidityHelp(maxDays)}
          name="days"
          type="number"
          inputMode="numeric"
          min={1}
          max={maxDays}
          defaultValue={state?.value ?? days}
          error={state?.error}
        />
        <div>
          <Button type="submit" variant="secondary" loading={pending} fullWidth>
            {messages.save}
          </Button>
        </div>
      </form>
      <Toast open={saved} onClose={() => setSaved(false)}>
        {messages.linkValiditySaved}
      </Toast>
    </>
  );
}
