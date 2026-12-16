"use client";

import { useActionState, useEffect, useId, useState } from "react";
import { Button } from "../../../components/Button";
import { Field } from "../../../components/Field";
import { Toast } from "../../../components/Toast";
import { messages } from "../../../messages/en";
import { useFocusFirstError } from "../../(auth)/useFocusFirstError";
import { changePasswordAction } from "./actions";
import type { PasswordState } from "./form-state";

const initialState: PasswordState = { errors: {} };

export function PasswordForm() {
  const [state, action, pending] = useActionState(changePasswordAction, initialState);
  const form = useFocusFirstError(state);
  const [changed, setChanged] = useState(false);
  const warningId = useId();
  const { errors } = state;

  useEffect(() => {
    setChanged(state !== initialState && Object.keys(state.errors).length === 0);
  }, [state]);

  return (
    <>
      <form ref={form} action={action} noValidate className="flex flex-col gap-4">
        <Field
          label={messages.currentPasswordLabel}
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          error={errors.currentPassword}
        />
        <Field
          label={messages.newPasswordLabel}
          name="password"
          type="password"
          autoComplete="new-password"
          error={errors.password}
        />
        <Field
          label={messages.newPasswordConfirmationLabel}
          name="passwordConfirmation"
          type="password"
          autoComplete="new-password"
          error={errors.passwordConfirmation}
        />
        <p id={warningId} className="text-text-muted">
          {messages.passwordChangeWarning}
        </p>
        <div>
          <Button type="submit" loading={pending} aria-describedby={warningId} fullWidth>
            {messages.changePasswordSubmit}
          </Button>
        </div>
      </form>
      <Toast open={changed} onClose={() => setChanged(false)}>
        {messages.passwordChanged}
      </Toast>
    </>
  );
}
