import { cookies } from "next/headers";
import { claimGuestLessons } from "@/lib/actions/guest";
import { GUEST_COOKIE, parseGuestCookie } from "@/lib/guest-progress";

/**
 * If this browser finished guest lessons before signing up, mark them complete and award
 * their XP now, before the dashboard reads progress. Safe to call repeatedly: XP is only
 * ever awarded once per lesson.
 */
export async function claimGuestFromCookie(): Promise<{ xpAwarded: number; lessonTitle: string } | null> {
  const finished = parseGuestCookie((await cookies()).get(GUEST_COOKIE)?.value);
  if (finished.length === 0) return null;
  return claimGuestLessons(finished).catch(() => null);
}
