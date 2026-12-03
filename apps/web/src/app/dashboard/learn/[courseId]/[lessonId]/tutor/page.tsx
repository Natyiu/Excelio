import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCourseById } from "@/data/lessons";
import { TutorRoom } from "@/components/tutor/tutor-room";
import { Paywall } from "@/components/paywall";
import { getChapterSettings, getPlanStats, getProProducts, hasPro, isAdmin, isProCourse } from "@/lib/pro-access";

export const metadata: Metadata = { title: "Talk to Excelio | Excelio" };

/** A voice call with Excelio about one lesson. Same access rules as the lesson itself. */
export default async function LessonTutorPage({ params }: { params: Promise<{ courseId: string; lessonId: string }> }) {
  const { courseId, lessonId } = await params;
  const course = getCourseById(courseId);
  const lesson = course?.lessons.find((l) => l.id === lessonId || l.slug === lessonId);
  const [chapterSettings, admin, needsPro, pro] = await Promise.all([
    getChapterSettings(),
    isAdmin(),
    course ? isProCourse(course.id) : Promise.resolve(false),
    hasPro(),
  ]);
  if (!course || !lesson || (chapterSettings[course.id]?.hidden && !admin)) notFound();
  if (!admin && needsPro && !pro) return <Paywall products={await getProProducts()} stats={await getPlanStats()} freeFinished />;

  return <TutorRoom lesson={lesson} course={course} backHref={`/dashboard/learn/${course.id}/${lesson.id}`} />;
}
