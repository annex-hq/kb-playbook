"use client";

import { useActionState, useEffect, useState } from "react";
import { Button } from "../../../components/Button";
import { Field } from "../../../components/Field";
import { Toast } from "../../../components/Toast";
import { messages } from "../../../messages/en";
import { useFocusFirstError } from "../../(auth)/useFocusFirstError";
import { changeDisplayNameAction } from "./actions";

/** The member's login, read-only, and their display name. */
export function ProfileForm({ login, displayName }: { login: string; displayName: string }) {
  const [state, action, pending] = useActionState(changeDisplayNameAction, undefined);
  const form = useFocusFirstError(state);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setSaved(state !== undefined && state.error === undefined);
  }, [state]);

  return (
    <>
      <form ref={form} action={action} noValidate className="flex flex-col gap-4">
        <Field label={messages.loginLabel} value={login} readOnly />
        <Field
          label={messages.displayNameLabel}
          name="displayName"
          autoComplete="name"
          defaultValue={state?.value ?? displayName}
          error={state?.error}
        />
        <div>
          <Button type="submit" loading={pending} fullWidth>
            {messages.save}
          </Button>
        </div>
      </form>
      <Toast open={saved} onClose={() => setSaved(false)}>
        {messages.nameSaved}
      </Toast>
    </>
  );
}
