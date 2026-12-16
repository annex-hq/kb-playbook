import { getOwnLogin, listTokens, requireMember } from "@annex-hq/auth";
import { env } from "../../../env";
import { getPrincipal } from "../../../lib/principal";
import { messages } from "../../../messages/en";
import { ConnectAgent } from "./ConnectAgent";
import { PasswordForm } from "./PasswordForm";
import { ProfileForm } from "./ProfileForm";
import { Tokens } from "./Tokens";

export default async function AccountPage() {
  const principal = await getPrincipal();
  const { displayName } = requireMember(principal);
  const [login, tokens] = await Promise.all([getOwnLogin(principal), listTokens(principal)]);
  return (
    <div className="flex max-w-reading flex-col gap-8">
      <h1 className="text-2xl font-semibold">{messages.accountTitle}</h1>
      <section className="flex flex-col gap-4">
        <h2 className="text-xl font-semibold">{messages.accountProfileTitle}</h2>
        <ProfileForm login={login} displayName={displayName} />
      </section>
      <section className="flex flex-col gap-4">
        <h2 className="text-xl font-semibold">{messages.passwordLabel}</h2>
        <PasswordForm />
      </section>
      <section className="flex flex-col gap-4">
        <Tokens tokens={tokens} />
        <ConnectAgent appUrl={env.APP_URL} />
      </section>
    </div>
  );
}
