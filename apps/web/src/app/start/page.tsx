import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { LearningPath } from "@/components/learning-path";
import { getGuestLessons } from "@/lib/actions/guest";
import { GUEST_COOKIE, parseGuestCookie } from "@/lib/guest-progress";
import { getChapterSettings, visibleCourses } from "@/lib/pro-access";

export const metadata: Metadata = {
  title: "Start learning Excel free | Excelio",
  description: "See the full Excel path and start your first hands-on lesson right now, no account needed.",
  alternates: { canonical: "/start" },
};

const SIGNUP = "/signup?claim=1";

/** The Learn page for visitors without an account. The first lesson of the first two chapters is free to play; everything else asks them to sign up. */
export default async function StartPage() {
  const [guestLessons, courses, chapterAccess, cookieStore] = await Promise.all([
    getGuestLessons(),
    visibleCourses(),
    getChapterSettings(),
    cookies(),
  ]);
  if (guestLessons.length === 0) notFound();
  const guestIds = new Set(guestLessons.map((g) => g.lesson.id));

  // Back after finishing free lessons: they show as done, and the next step is the next free one or an account.
  const finishedIds = parseGuestCookie(cookieStore.get(GUEST_COOKIE)?.value).map((l) => l.lessonId).filter((id) => guestIds.has(id));
  const doneIds = new Set(finishedIds);
  const finished = guestLessons.every((g) => doneIds.has(g.lesson.id));
  // Lessons between the free ones are skipped over: the highlight goes to the next free lesson still to do.
  const currentId = finished
    ? courses.flatMap((c) => c.lessons).find((l) => !doneIds.has(l.id))?.id
    : guestLessons.find((g) => !doneIds.has(g.lesson.id))?.lesson.id;

  return (
    <div className="space-y-4">
      <LearningPath
        courses={courses}
        doneIds={doneIds}
        currentId={currentId}
        chapterAccess={chapterAccess}
        pro={false}
        lessonHref={(_course, lessonId) => (guestIds.has(lessonId) ? `/try?lesson=${lessonId}` : SIGNUP)}
        guidebookHref={() => "/dashboard/learn"}
        startLabel={finished ? "Create account to continue" : doneIds.size > 0 ? "Next free lesson" : "Start your lesson"}
        bigStart
      />
    </div>
  );
}
