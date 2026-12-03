import type { Metadata } from "next";
import { auth } from "@Batman/auth";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { LessonWorkspace } from "@/components/learning/lesson-workspace";
import { getGuestLessons } from "@/lib/actions/guest";
import { visibleCourses } from "@/lib/pro-access";
import type { GuestPath } from "@/components/learning/guest-finish";
import { GUEST_COOKIE, lessonXp, parseGuestCookie } from "@/lib/guest-progress";

export const metadata: Metadata = {
  title: "Try your first Excel lesson free | Excelio",
  description: "Start learning Excel right now, no account needed. A hands-on lesson in a real spreadsheet.",
  alternates: { canonical: "/try" },
};

/**
 * The free lessons (the first lesson of the first two chapters), playable without an account.
 * `?lesson=` picks one; otherwise it opens the first one this browser hasn't finished.
 * Signing up at the end claims the XP.
 */
export default async function TryPage({ searchParams }: { searchParams: Promise<{ lesson?: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() }).catch(() => null);
  if (session?.user) redirect("/dashboard");

  const [lessons, courses, { lesson: wanted }, cookieStore] = await Promise.all([getGuestLessons(), visibleCourses(), searchParams, cookies()]);
  const finished = parseGuestCookie(cookieStore.get(GUEST_COOKIE)?.value);
  const done = new Set(finished.map((l) => l.lessonId));
  const firstUndone = lessons.findIndex((g) => !done.has(g.lesson.id));
  // All done already: reopen the last one, whose finish screen asks them to sign up.
  const index = Math.max(0, wanted ? lessons.findIndex((g) => g.lesson.id === wanted) : firstUndone === -1 ? lessons.length - 1 : firstUndone);
  const guest = lessons[index];
  if (!guest) notFound();
  const next = lessons[index + 1];
  // The free lessons (with XP already earned for any finished here) and the chapter after them, for the finish card.
  const chapterLabel = (courseId: string) => `Chapter ${courses.findIndex((c) => c.id === courseId) + 1}`;
  const lastFree = courses.findIndex((c) => c.id === lessons[lessons.length - 1]?.course.id);
  const lockedCourse = courses[lastFree + 1];
  const path: GuestPath = {
    steps: lessons.map((g) => {
      const f = finished.find((l) => l.lessonId === g.lesson.id);
      return {
        lessonId: g.lesson.id,
        title: g.lesson.title,
        chapterLabel: chapterLabel(g.course.id),
        xp: f ? lessonXp(g.lesson.xpReward, f.hintCount) : undefined,
      };
    }),
    locked: lockedCourse ? { chapterLabel: chapterLabel(lockedCourse.id), title: lockedCourse.title, lessons: lockedCourse.lessons.length } : undefined,
  };

  return (
    <div className="min-h-screen bg-background font-apple text-foreground">
      <LessonWorkspace
        key={guest.lesson.id}
        lesson={guest.lesson}
        course={guest.course}
        guest
        guestNextHref={next ? `/try?lesson=${next.lesson.id}` : undefined}
        guestPath={path}
      />
    </div>
  );
}
