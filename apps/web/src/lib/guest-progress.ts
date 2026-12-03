/**
 * Lessons finished before signing up, remembered in this browser so their XP can be
 * claimed once the learner has an account. Only lesson ids and hints used are kept;
 * the server decides how much XP they're worth.
 */
export interface GuestLesson {
  lessonId: string;
  hintCount: number;
  finishedAt: string;
}

const KEY = "gridmaster:guest-lesson";
/** Same lessons, as a cookie (`id:hints,id:hints`), so the server can claim them before the dashboard renders. */
export const GUEST_COOKIE = "gm_guest_lesson";

/** Reads the cookie value. Older cookies held a single `id:hints`, which parses the same way. */
export function parseGuestCookie(raw: string | undefined): { lessonId: string; hintCount: number }[] {
  if (!raw) return [];
  return decodeURIComponent(raw)
    .split(",")
    .map((part) => {
      const [lessonId, hints] = part.split(":");
      return { lessonId: lessonId ?? "", hintCount: Number(hints) || 0 };
    })
    .filter((l) => l.lessonId);
}

export function saveGuestLesson(lessonId: string, hintCount: number) {
  const finished = [...readGuestLessons().filter((l) => l.lessonId !== lessonId), { lessonId, hintCount, finishedAt: new Date().toISOString() }];
  try {
    localStorage.setItem(KEY, JSON.stringify(finished));
  } catch {
    // Private mode or storage blocked.
  }
  try {
    const value = finished.map((l) => `${l.lessonId}:${l.hintCount}`).join(",");
    document.cookie = `${GUEST_COOKIE}=${encodeURIComponent(value)}; path=/; max-age=${60 * 60 * 24 * 7}; samesite=lax`;
  } catch {
    // Private mode or storage blocked: the learner just won't get the XP carried over.
  }
}

/** Every lesson this browser finished as a guest. Older saves held one object rather than a list. */
export function readGuestLessons(): GuestLesson[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      const list = (Array.isArray(parsed) ? parsed : [parsed]) as Partial<GuestLesson>[];
      return list
        .filter((l) => typeof l?.lessonId === "string")
        .map((l) => ({ lessonId: l.lessonId!, hintCount: Number(l.hintCount) || 0, finishedAt: String(l.finishedAt ?? "") }));
    }
  } catch {
    // fall through to the cookie
  }
  try {
    const raw = document.cookie.split("; ").find((c) => c.startsWith(`${GUEST_COOKIE}=`))?.slice(GUEST_COOKIE.length + 1);
    return parseGuestCookie(raw).map((l) => ({ ...l, finishedAt: "" }));
  } catch {
    return [];
  }
}

export function clearGuestLesson() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // nothing to clear
  }
  try {
    document.cookie = `${GUEST_COOKIE}=; path=/; max-age=0; samesite=lax`;
  } catch {
    // nothing to clear
  }
}

/** XP for a lesson: full reward without hints, 70% (at least 5) with them. Matches the server. */
export function lessonXp(xpReward: number, hintCount: number) {
  return hintCount === 0 ? xpReward : Math.max(Math.floor(xpReward * 0.7), 5);
}
