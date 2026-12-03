"use client";

import { FlashIcon as Zap, LockIcon as Lock, Tick02Icon as Tick } from "@hugeicons/react";
import { pressable } from "@/components/game-ui";
import { cn } from "@/lib/utils";

/** One free lesson on the guest path, as the server knows it before this lesson finished. */
export interface GuestPathStep {
  lessonId: string;
  title: string;
  /** "Chapter 2", for the small label. */
  chapterLabel: string;
  /** XP already earned for it in this browser, if it was finished before. */
  xp?: number;
}

/** The guest path: the free lessons in order, then the first chapter that needs an account. */
export interface GuestPath {
  steps: GuestPathStep[];
  locked?: { chapterLabel: string; title: string; lessons: number };
}

/**
 * The finish card's body for guests: a recap of the free lessons (done, up next, or locked),
 * the XP so far, and the one next step. After the last free lesson that step is the paywall.
 */
export function GuestFinish({
  path,
  lessonId,
  earnedXp,
  onNext,
  onSignUp,
  onSignIn,
}: {
  path: GuestPath;
  lessonId: string;
  earnedXp: number;
  /** Set while there's another free lesson to play. */
  onNext?: () => void;
  /** After the last free lesson: create an account to save the XP and keep learning. */
  onSignUp: () => void;
  onSignIn: () => void;
}) {
  const rows = path.steps.map((s) => {
    const xp = s.lessonId === lessonId ? earnedXp : s.xp;
    return { ...s, xp, done: xp !== undefined };
  });
  const total = rows.reduce((n, r) => n + (r.xp ?? 0), 0);
  const doneCount = rows.filter((r) => r.done).length;
  const nextIdx = rows.findIndex((r) => !r.done);

  return (
    <div className="space-y-5 text-left">
      <div className="overflow-hidden rounded-2xl border-2 border-border">
        <div className="flex items-center justify-between border-b-2 border-border bg-muted/40 px-4 py-2.5">
          <span className="text-[12px] font-bold uppercase tracking-wide text-muted-foreground">Your free lessons</span>
          <span className="text-[12px] font-bold tabular-nums text-muted-foreground">
            {doneCount} of {rows.length} done
          </span>
        </div>

        <ol>
          {rows.map((r, i) => (
            <li
              key={r.lessonId}
              className="flex items-center gap-3 border-b border-border px-4 py-3 animate-in fade-in slide-in-from-bottom-1 fill-mode-both"
              style={{ animationDelay: `${150 + i * 120}ms` }}
            >
              <span
                className={cn(
                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] font-bold",
                  r.done ? "bg-brand text-brand-foreground" : "border-2 border-brand text-brand"
                )}
              >
                {r.done ? <Tick className="h-4 w-4" /> : i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{r.chapterLabel}</span>
                <span className="block truncate text-[15px] font-semibold">{r.title}</span>
              </span>
              {r.done ? (
                <span className="shrink-0 text-[14px] font-bold tabular-nums text-brand">+{r.xp} XP</span>
              ) : i === nextIdx ? (
                <span className="shrink-0 rounded-full bg-brand-soft px-2.5 py-0.5 text-[12px] font-bold text-brand">Up next</span>
              ) : null}
            </li>
          ))}

          {path.locked && (
            <li
              className="flex items-center gap-3 border-b border-border px-4 py-3 animate-in fade-in slide-in-from-bottom-1 fill-mode-both"
              style={{ animationDelay: `${150 + rows.length * 120}ms` }}
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <Lock className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1 opacity-70">
                <span className="block text-[11px] font-bold uppercase tracking-wide text-muted-foreground">{path.locked.chapterLabel}</span>
                <span className="block truncate text-[15px] font-semibold">{path.locked.title}</span>
              </span>
              <span className="shrink-0 text-[12px] font-semibold text-muted-foreground">
                {path.locked.lessons} {path.locked.lessons === 1 ? "lesson" : "lessons"}
              </span>
            </li>
          )}
        </ol>

        <div className="flex items-center justify-between bg-brand-soft/60 px-4 py-3">
          <span className="flex items-center gap-1.5 text-[14px] font-bold">
            <Zap className="h-4 w-4 text-brand" />
            Total XP
          </span>
          <span className="text-xl font-extrabold tabular-nums text-brand">{total}</span>
        </div>
      </div>

      {onNext ? (
        <>
          <p className="text-center text-[13px] text-muted-foreground">One more free lesson before you need an account.</p>
          <div className="space-y-3 text-center">
            <button type="button" onClick={onNext} className={pressable("brand", "w-full py-3.5 text-[17px]")}>
              Start next lesson
            </button>
            <button type="button" onClick={onSignIn} className="text-sm font-semibold text-muted-foreground hover:text-foreground">
              Already have an account? <span className="text-brand">Sign in</span>
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="text-center text-[14px] text-muted-foreground">
            That&apos;s the end of the free lessons. Create a free account to save your <span className="font-bold text-foreground">{total} XP</span> and keep learning.
          </p>
          <div className="space-y-3">
            <button type="button" onClick={onSignUp} className={pressable("brand", "w-full py-3.5 text-[17px]")}>
              Create free account
            </button>
            <button type="button" onClick={onSignIn} className={pressable("outline", "w-full py-3")}>
              I already have an account
            </button>
          </div>
        </>
      )}
    </div>
  );
}
