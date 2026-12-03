import Link from "next/link";
import { Cancel01Icon as Close } from "@hugeicons/react";
import { Mascot } from "@/components/mascot";
import { PlanCards, type PlanStats } from "@/components/plan-cards";
import type { Billing } from "@/lib/plans";

/**
 * The Pro paywall: every plan side by side under the mascot. Shown when a learner opens a
 * chapter set to Pro in Admin (with `freeFinished`), and on the Upgrade page. `products` are
 * the Polar product ids per billing period; a missing one makes its button explain that
 * payments aren't set up.
 */
export function Paywall({
  products,
  stats,
  freeFinished = false,
  eyebrow = "You finished the free chapters",
  heading = "Go Pro to keep learning",
  closeHref = "/dashboard",
}: {
  products: Partial<Record<Billing, string>>;
  stats: PlanStats;
  freeFinished?: boolean;
  eyebrow?: string;
  heading?: string;
  closeHref?: string;
}) {
  return (
    <div className="relative min-h-screen bg-brand-soft/50 font-apple text-foreground">
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-60 [background-image:linear-gradient(to_right,var(--border)_1px,transparent_1px),linear-gradient(to_bottom,var(--border)_1px,transparent_1px)] [background-size:72px_32px] [mask-image:radial-gradient(ellipse_at_top,black_10%,transparent_60%)]"
      />
      <Link
        href={closeHref as never}
        aria-label="Close"
        className="absolute right-5 top-5 z-10 flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <Close className="h-6 w-6" />
      </Link>

      <div className="relative mx-auto max-w-7xl px-4 py-12 md:px-6 lg:py-16">
        <header className="mx-auto max-w-xl text-center">
          <Mascot mood="trophy" size={96} className="mx-auto" />
          <p className="mt-2 text-[13px] font-bold uppercase tracking-wide text-muted-foreground">{eyebrow}</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight sm:text-4xl">{heading}</h1>
        </header>
        <div className="mt-12">
          <PlanCards products={products} stats={stats} freeFinished={freeFinished} />
        </div>
      </div>
    </div>
  );
}
