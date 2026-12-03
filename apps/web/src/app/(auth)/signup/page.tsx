import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuthConfig } from "@/lib/actions/user";
import { SignUpForm } from "@/components/sign-up-form";
import { parseBilling, upgradeHref } from "@/lib/plans";

export const metadata: Metadata = {
  title: "Create your free account | Excelio",
  description: "Create a free Excelio account to save your progress and learn Excel with hands-on lessons in a real spreadsheet.",
  alternates: { canonical: "/signup" },
};

export default async function SignUpPage({ searchParams }: { searchParams: Promise<{ claim?: string; plan?: string }> }) {
  const { claim, plan: rawPlan } = await searchParams;
  // Picked a Pro plan on the guest paywall: checkout for it follows sign-up.
  const plan = parseBilling(rawPlan);
  const authConfig = await getAuthConfig();
  if (!authConfig.signupsEnabled) {
    redirect("/login?message=signups-disabled");
  }

  return (
    <div>
      <div className="mb-4 text-center">
        <h1 className="text-xl font-bold tracking-tight">{plan ? "Create your account" : claim ? "Claim your XP" : "Create your free account"}</h1>
        <p className="mt-0.5 text-[14px] text-muted-foreground">
          {plan ? "Your progress comes with you. Checkout is next." : claim ? "Sign up free to keep your progress." : "Learn Excel by doing, for free."}
        </p>
      </div>

      <SignUpForm next={upgradeHref(plan)} />

      <p className="mt-4 text-center text-[13px] text-muted-foreground">
        Already have an account?{" "}
        <Link href={(plan ? `/login?claim=1&plan=${plan}` : claim ? "/login?claim=1" : "/login") as never} className="font-bold text-brand hover:underline">
          Log in
        </Link>
      </p>
    </div>
  );
}
