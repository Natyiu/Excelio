"use server";

import { requireAuth } from "@/lib/auth-guards";
import { getChapterSettings, visibleCourses } from "@/lib/pro-access";
import { completeLessonWithXP } from "@/lib/actions/excel-learning";

/** How many chapters' opening lessons guests can play before we ask them to sign up. */
const GUEST_CHAPTERS = 2;

/**
 * The lessons people can try before signing up, in order: the first lesson of each of the
 * first two free chapters shown.
 */
export async function getGuestLessons() {
  const [courses, settings] = await Promise.all([visibleCourses(), getChapterSettings()]);
  return courses
    .filter((c) => settings[c.id]?.access !== "pro" && c.lessons[0])
    .slice(0, GUEST_CHAPTERS)
    .map((course) => ({ course, lesson: course.lessons[0]! }));
}

/** One guest lesson by id, or the first one when no id (or an unknown one) is given. */
export async function getGuestLesson(lessonId?: string) {
  const lessons = await getGuestLessons();
  return lessons.find((g) => g.lesson.id === lessonId) ?? lessons[0] ?? null;
}

/**
 * Give a newly signed-in learner the lessons they finished as a guest. Only guest lessons
 * can be claimed, and the XP comes from each lesson itself, not from the browser.
 */
export async function claimGuestLessons(
  finished: { lessonId: string; hintCount: number }[]
): Promise<{ xpAwarded: number; lessonTitle: string } | null> {
  await requireAuth();
  const guestLessons = await getGuestLessons();
  let xpAwarded = 0;
  const titles: string[] = [];
  for (const g of guestLessons) {
    const done = finished.find((f) => f.lessonId === g.lesson.id);
    if (!done) continue;
    const hints = Math.max(0, Math.min(10, Math.floor(done.hintCount) || 0));
    try {
      const result = await completeLessonWithXP(g.lesson.id, g.course.id, g.lesson.xpReward, hints);
      xpAwarded += result?.xpAwarded ?? 0;
      titles.push(g.lesson.title);
    } catch {
      // One lesson failing (say its chapter just went Pro) shouldn't lose the other.
    }
  }
  if (titles.length === 0) return null;
  return { xpAwarded, lessonTitle: titles.map((t) => `"${t}"`).join(" and ") };
}
