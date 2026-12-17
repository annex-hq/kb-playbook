export type SetupField =
  "setupSecret" | "login" | "displayName" | "password" | "passwordConfirmation";
export type SignInField = "login" | "password";
export type AcceptField = "login" | "displayName" | "password" | "passwordConfirmation";

/** What a form shows after a submit: an error under each field in error and the non-secret values typed. */
export type FormState<Field extends string> = {
  errors: Partial<Record<Field, string>>;
  values: Partial<Record<Field, string>>;
};

export const emptySetupState: FormState<SetupField> = { errors: {}, values: {} };
export const emptySignInState: FormState<SignInField> = { errors: {}, values: {} };

/** The acceptance form can also learn that its link stopped being valid. */
export type AcceptState = FormState<AcceptField> & { linkInvalid?: true };
export const emptyAcceptState: AcceptState = { errors: {}, values: {} };
