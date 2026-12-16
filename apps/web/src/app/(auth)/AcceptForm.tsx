"use client";

import { useActionState } from "react";
import { Button } from "../../components/Button";
import { Field } from "../../components/Field";
import { messages } from "../../messages/en";
import { acceptInvitationAction } from "./actions";
import { emptyAcceptState } from "./form-state";
import { useFocusFirstError } from "./useFocusFirstError";

/** The one message of every link that cannot be accepted. */
export function InvalidInvitation() {
  return <p role="alert">{messages.invitationInvalid}</p>;
}

export function AcceptForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(acceptInvitationAction, emptyAcceptState);
  const form = useFocusFirstError(state);
  const { errors, values } = state;

  if (state.linkInvalid) return <InvalidInvitation />;

  return (
    <form ref={form} action={action} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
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
        {messages.invitationSubmit}
      </Button>
    </form>
  );
}
