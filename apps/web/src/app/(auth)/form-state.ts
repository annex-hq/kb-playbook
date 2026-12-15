export type SetupField =
  "setupSecret" | "login" | "displayName" | "password" | "passwordConfirmation";
export type SignInField = "login" | "password";

/** What a form shows after a submit: an error under each field in error and the non-secret values typed. */
export type FormState<Field extends string> = {
  errors: Partial<Record<Field, string>>;
  values: Partial<Record<Field, string>>;
};

export const emptySetupState: FormState<SetupField> = { errors: {}, values: {} };
export const emptySignInState: FormState<SignInField> = { errors: {}, values: {} };
