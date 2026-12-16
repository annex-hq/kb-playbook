/** What the display name form shows after a submit: nothing in error means the name is saved. */
export type NameState = { error?: string; value?: string };

/** What the password form shows after a submit: no error means the password is changed. Never a password. */
export type PasswordState = {
  errors: Partial<Record<"currentPassword" | "password" | "passwordConfirmation", string>>;
};
