import { redirect } from "next/navigation";
import { getPrincipal } from "../../../lib/principal";
import { safeReturnAddress } from "../../../lib/return-address";
import { messages } from "../../../messages/en";
import { SignInForm } from "../SignInForm";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { next } = await searchParams;
  const returnAddress = safeReturnAddress(Array.isArray(next) ? next[0] : next);
  if ((await getPrincipal()).kind === "member") redirect(returnAddress);
  return (
    <>
      <h1 className="text-2xl font-semibold">{messages.signInTitle}</h1>
      <SignInForm next={returnAddress} />
    </>
  );
}
