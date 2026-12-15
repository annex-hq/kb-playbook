"use client";

import { useActionState } from "react";
import { Button } from "../../components/Button";
import { Field } from "../../components/Field";
import { messages } from "../../messages/en";
import { signInAction } from "./actions";
import { emptySignInState } from "./form-state";
import { useFocusFirstError } from "./useFocusFirstError";

/** `next` is the return address, already reduced to a path of this application. */
export function SignInForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(signInAction, emptySignInState);
  const form = useFocusFirstError(state);
  const { errors, values } = state;

  return (
    <form ref={form} action={action} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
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
        label={messages.passwordLabel}
        name="password"
        type="password"
        autoComplete="current-password"
        error={errors.password}
      />
      <Button type="submit" loading={pending} fullWidth>
        {messages.signInSubmit}
      </Button>
    </form>
  );
}
