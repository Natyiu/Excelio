import { redirect } from "next/navigation";
import { Paywall } from "@/components/paywall";
import { getPlanStats, getProProducts, hasPro } from "@/lib/pro-access";
import { claimGuestFromCookie } from "@/lib/guest-claim";
import { GuestClaim } from "@/components/guest-claim";

/** Go Pro from anywhere (the landing page's pricing links here). */
export default async function UpgradePage() {
  // Fresh from sign-up with free lessons done as a guest: they're saved before checkout.
  const claimed = await claimGuestFromCookie();
  if (await hasPro()) redirect("/dashboard/pro" as never);
  return (
    <>
    <GuestClaim claimed={claimed} />
    <Paywall
      products={await getProProducts()}
      stats={await getPlanStats()}
      eyebrow="Excelio Pro"
      heading="Unlock every chapter, all the way to LAMBDA"
    />
    </>
  );
}
