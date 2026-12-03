"use client";

import { useState } from "react";
import { toast } from "sonner";
import { CancelCircleIcon as Cross, CheckmarkCircle02Icon as Check, Loading03Icon as Loader, Tick02Icon as Tick } from "@hugeicons/react";
import { createCheckoutSession } from "@/lib/actions/polar";
import { PRO_LIFETIME, PRO_MONTHLY, PRO_YEARLY, PRO_YEARLY_PER_MONTH, YEARLY_SAVING_PERCENT, money, type Billing } from "@/lib/plans";
import { TUTOR_LIMITS } from "@/lib/tutor";
import { cn } from "@/lib/utils";

type PlanId = "free" | Billing;

/** Lesson counts for the perk lines, from the chapters learners can see. */
export interface PlanStats {
  lessons: number;
  freeChapters: number;
}

interface Plan {
  id: PlanId;
  name: string;
  tagline: string;
  price: string;
  per: string;
  /** Tilted sticker on the price, like a note stuck on. */
  sticker?: string;
  /** What's actually charged, shown big under the price when it differs from the headline (yearly). */
  billed?: { now: string; was: string; per: string };
  /** The card's tint, mixed into the card colour so it works in light and dark. */
  tint: string;
  blurb: string;
  cta: string;
  featured?: boolean;
}

/**
 * Every plan side by side: the learner's Free plan, then the three ways to pay for Pro.
 * Each card lists the same perks, ticked or crossed, so the difference reads at a glance.
 * Pro buttons go straight to checkout. The Free card can't be chosen: it's the plan they're
 * on, shown as finished once they've used up the free chapters.
 */
export function PlanCards({
  products,
  stats,
  freeFinished = false,
}: {
  products: Partial<Record<Billing, string>>;
  stats: PlanStats;
  /** They've reached a Pro chapter, so the free chapters are done. */
  freeFinished?: boolean;
}) {
  const [going, setGoing] = useState<Billing | null>(null);

  const plans: Plan[] = [
    {
      id: "free",
      name: "Free",
      tagline: freeFinished ? "Every free chapter done" : "The plan you're on",
      price: "$0",
      per: "/forever",
      tint: "#64748b",
      blurb: freeFinished ? "You've learned everything the free plan has. Go Pro for the rest." : "The free chapters, with your XP and streak saved.",
      cta: freeFinished ? "Finished" : "Your plan",
    },
    {
      id: "monthly",
      name: "Monthly",
      tagline: "Flexible, cancel anytime",
      price: money(PRO_MONTHLY),
      per: "/month",
      tint: "#0ea5e9",
      blurb: "Everything in Pro, paid month by month.",
      cta: "Choose Monthly",
    },
    {
      id: "yearly",
      name: "Yearly",
      tagline: "Best value",
      billed: { now: money(PRO_YEARLY), was: money(PRO_MONTHLY * 12), per: "billed yearly" },
      price: money(PRO_YEARLY_PER_MONTH),
      per: "/month",
      sticker: `save ${YEARLY_SAVING_PERCENT}%`,
      tint: "#1d9a52",
      blurb: "Everything in Pro for the price of a few months.",
      cta: "Choose Yearly",
      featured: true,
    },
    {
      id: "lifetime",
      name: "Lifetime",
      tagline: "Pay once, yours forever",
      price: money(PRO_LIFETIME),
      per: "/once",
      tint: "#7c3aed",
      blurb: "Every lesson we make, now and later, with no renewals.",
      cta: "Choose Lifetime",
    },
  ];

  // The same perks on every card; `on` says which plans include each one.
  const perks: { text: (id: PlanId) => string; on: (id: PlanId) => boolean }[] = [
    { text: (id) => (id === "free" ? `${stats.freeChapters} free chapters` : `All ${stats.lessons} lessons`), on: () => true },
    { text: (id) => `${(id === "free" ? TUTOR_LIMITS.free : TUTOR_LIMITS.pro).perDay / 60} min/day with Excelio`, on: () => true },
    { text: () => "XP, streaks, leaderboard", on: () => true },
    { text: () => "Advanced chapters", on: (id) => id !== "free" },
    { text: () => "Every new chapter", on: (id) => id !== "free" },
  ];

  async function checkout(billing: Billing) {
    const productId = products[billing];
    if (!productId) {
      toast.error("Payments aren't set up yet. Please try again later.");
      return;
    }
    setGoing(billing);
    try {
      const result = await createCheckoutSession(productId, window.location.origin);
      if (result.url) {
        window.location.assign(result.url);
        return;
      }
      toast.error(result.error ?? "Couldn't start checkout");
    } catch {
      toast.error("Something went wrong");
    }
    setGoing(null);
  }

  return (
    <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
      {plans.map((plan, i) => {
        const isFree = plan.id === "free";
        return (
          <div
            key={plan.id}
            className={cn(
              "group relative flex flex-col rounded-[28px] border-2 border-b-[6px] p-6 animate-in fade-in slide-in-from-bottom-2 fill-mode-both",
              "bg-[color-mix(in_oklab,var(--tint)_7%,var(--card))] transition-[background-color,border-color,transform,box-shadow] duration-200",
              // The featured plan comes first on phones, where only one card shows at a time; Free goes last.
              plan.featured ? "order-first border-brand sm:order-none" : "border-border",
              isFree && "order-last sm:order-none",
              isFree && freeFinished
                ? "opacity-75"
                : // Hovering a plan lights it up in its own colour, so it's clear which one you're looking at.
                  "hover:-translate-y-1 hover:border-[var(--tint)] hover:bg-[color-mix(in_oklab,var(--tint)_12%,var(--card))] hover:shadow-[0_10px_24px_-16px_color-mix(in_oklab,var(--tint)_40%,transparent)]"
            )}
            style={{ "--tint": plan.tint, animationDelay: `${i * 70}ms` } as React.CSSProperties}
          >
            {plan.featured && (
              <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-brand px-3 py-1 text-[12px] font-extrabold text-brand-foreground">
                Most popular
              </span>
            )}
            {isFree && freeFinished && (
              <span className="absolute -top-3.5 left-1/2 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-foreground px-3 py-1 text-[12px] font-extrabold text-background">
                <Tick className="h-3.5 w-3.5" /> Completed
              </span>
            )}

            <h2 className="border-b-2 border-border pb-3 text-[22px] font-bold tracking-tight">{plan.name}</h2>
            <p className="mt-3 text-[14px] text-muted-foreground">{plan.tagline}</p>

            <div className="relative mt-2 flex items-end gap-1.5">
              <span className={cn("text-[44px] font-extrabold leading-none tracking-tight tabular-nums", isFree && freeFinished && "text-muted-foreground")}>
                {plan.price}
              </span>
              <span className="pb-1 text-[14px] font-semibold text-muted-foreground">{plan.per}</span>
              {plan.sticker && (
                <span className="absolute -top-1 right-0 rotate-[8deg] rounded-full bg-[#fde047] px-2.5 py-0.5 text-[13px] font-bold text-[#3f3f00] shadow-[0_2px_0_rgb(0_0_0/0.12)]">
                  {plan.sticker}
                </span>
              )}
            </div>

            {plan.billed && (
              <p className="mt-3 flex w-fit items-baseline gap-1.5 rounded-full border-2 border-brand/30 bg-card px-3 py-1 text-[14px]">
                <span className="text-[16px] font-extrabold text-brand tabular-nums">{plan.billed.now}</span>
                <span className="font-semibold">{plan.billed.per}</span>
                <span className="text-muted-foreground line-through tabular-nums">{plan.billed.was}</span>
              </p>
            )}

            <ul className="mt-5 space-y-2.5 rounded-2xl bg-[color-mix(in_oklab,var(--tint)_13%,var(--card))] p-4 transition-colors duration-200 group-hover:bg-[color-mix(in_oklab,var(--tint)_20%,var(--card))]">
              {perks.map((perk) => {
                const on = perk.on(plan.id);
                return (
                  <li key={perk.text("yearly")} className={cn("flex items-start gap-2.5 whitespace-nowrap text-[14px] leading-snug", !on && "text-muted-foreground")}>
                    {on ? <Check className="mt-px h-[18px] w-[18px] shrink-0 text-brand" /> : <Cross className="mt-px h-[18px] w-[18px] shrink-0 text-rose-500/80" />}
                    {perk.text(plan.id)}
                  </li>
                );
              })}
            </ul>

            <p className="mt-4 flex-1 text-[14px] leading-snug text-foreground/80">{plan.blurb}</p>

            {isFree ? (
              <div className="mt-5 flex h-12 w-full items-center justify-center gap-1.5 rounded-full border-2 border-dashed border-border text-[16px] font-bold text-muted-foreground">
                {freeFinished && <Tick className="h-5 w-5" />}
                {plan.cta}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => checkout(plan.id as Billing)}
                disabled={going !== null}
                className={cn(
                  "mt-5 flex h-12 w-full items-center justify-center rounded-full border-b-4 text-[16px] font-bold transition-[transform,filter] active:translate-y-[3px] active:border-b-0 disabled:opacity-70",
                  plan.featured
                    ? "border-brand-deep bg-brand text-brand-foreground hover:brightness-105"
                    : "border-black/40 bg-foreground text-background transition-colors group-hover:border-[color-mix(in_oklab,var(--tint)_70%,black)] group-hover:bg-[var(--tint)] group-hover:text-white"
                )}
              >
                {going === plan.id ? <Loader className="h-5 w-5 animate-spin" /> : plan.cta}
              </button>
            )}
          </div>
        );
      })}
      <p className="text-center text-[13px] text-muted-foreground sm:col-span-2 xl:col-span-4">
        Secure checkout by Polar. Monthly and Yearly renew until you cancel; Lifetime never renews.
      </p>
    </div>
  );
}
