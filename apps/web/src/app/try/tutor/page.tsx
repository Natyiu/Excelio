import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "@Batman/auth";
import { TutorRoom } from "@/components/tutor/tutor-room";
import { getGuestLesson } from "@/lib/actions/guest";

export const metadata: Metadata = {
  title: "Talk to Excelio, your Excel tutor | Excelio",
  description: "Have Excelio teach you your first Excel lesson out loud, then quiz you. No account needed.",
  alternates: { canonical: "/try/tutor" },
};

/** A free guest lesson (`?lesson=`, else the first), taught out loud by Excelio, for visitors without an account. */
export default async function TryTutorPage({ searchParams }: { searchParams: Promise<{ lesson?: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() }).catch(() => null);
  const guest = await getGuestLesson((await searchParams).lesson);
  if (!guest) notFound();
  if (session?.user) redirect(`/dashboard/learn/${guest.course.id}/${guest.lesson.id}/tutor`);

  return (
    <div className="min-h-screen bg-background font-apple text-foreground">
      <TutorRoom lesson={guest.lesson} course={guest.course} backHref={`/try?lesson=${guest.lesson.id}`} guest />
    </div>
  );
}
