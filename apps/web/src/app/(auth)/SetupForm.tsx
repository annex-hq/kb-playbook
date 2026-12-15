"use client";

import { useActionState } from "react";
import { Button } from "../../components/Button";
import { Field } from "../../components/Field";
import { messages } from "../../messages/en";
import { setupAction } from "./actions";
import { emptySetupState } from "./form-state";
import { useFocusFirstError } from "./useFocusFirstError";

export function SetupForm() {
  const [state, action, pending] = useActionState(setupAction, emptySetupState);
  const form = useFocusFirstError(state);
  const { errors, values } = state;

  return (
    <form ref={form} action={action} noValidate className="flex flex-col gap-4">
      <Field
        label={messages.setupSecretLabel}
        name="setupSecret"
        type="password"
        autoComplete="off"
        error={errors.setupSecret}
      />
      <Field
        label={messages.loginLabel}
        name="login"
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        defaultValue={values.login}
        error={errors.login}
      />
      <Field
        label={messages.displayNameLabel}
        name="displayName"
        autoComplete="name"
        defaultValue={values.displayName}
        error={errors.displayName}
      />
      <Field
        label={messages.passwordLabel}
        name="password"
        type="password"
        autoComplete="new-password"
        error={errors.password}
      />
      <Field
        label={messages.passwordConfirmationLabel}
        name="passwordConfirmation"
        type="password"
        autoComplete="new-password"
        error={errors.passwordConfirmation}
      />
      <Button type="submit" loading={pending} fullWidth>
        {messages.setupSubmit}
      </Button>
    </form>
  );
}
