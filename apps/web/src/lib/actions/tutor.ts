"use server";

import { createHash } from "crypto";
import { headers } from "next/headers";
import prisma from "@Batman/db";
import { env } from "@Batman/env/server";
import { getCourseById } from "@/data/lessons";
import { getSession } from "@/lib/session";
import { getGuestLessons } from "@/lib/actions/guest";
import { hasPro, isAdmin, isProCourse } from "@/lib/pro-access";
import { TUTOR_LIMITS, TUTOR_TOOLS, tutorInstructions, type TutorPlan } from "@/lib/tutor";

const DEFAULT_MODEL = "gpt-realtime-2.1-mini";
const DEFAULT_VOICE = "marin";
const DAY_MS = 24 * 60 * 60 * 1000;

export type TutorStart =
  | { ok: true; sessionId: string; clientSecret: string; model: string; seconds: number; plan: TutorPlan }
  | { ok: false; reason: "unavailable" | "signin" | "pro_lesson" | "limit"; plan?: TutorPlan };

/** A guest is counted by their IP, hashed so we never store the address itself. */
async function guestKey(): Promise<string> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  return createHash("sha256").update(`${env.BETTER_AUTH_SECRET}:${ip}`).digest("hex").slice(0, 32);
}

/** Seconds already used in the last 24 hours. A session still running counts in full. */
async function usedToday(where: { userId: string } | { guestKey: string }): Promise<number> {
  const sessions = await prisma.tutorSession.findMany({
    where: { ...where, createdAt: { gte: new Date(Date.now() - DAY_MS) } },
    select: { allowedSeconds: true, usedSeconds: true },
  });
  return sessions.reduce((sum, s) => sum + (s.usedSeconds ?? s.allowedSeconds), 0);
}

/**
 * Start a voice call with Excelio about one lesson: checks who's asking and how many minutes
 * they have left today, then asks OpenAI for a short-lived key the browser connects with.
 * The real API key never leaves the server.
 */
export async function startTutorSession(courseId: string, lessonId: string): Promise<TutorStart> {
  if (!env.OPENAI_API_KEY) return { ok: false, reason: "unavailable" };

  const session = await getSession().catch(() => null);
  const course = getCourseById(courseId);
  const lesson = course?.lessons.find((l) => l.id === lessonId);
  if (!course || !lesson) return { ok: false, reason: "unavailable" };

  let plan: TutorPlan;
  let who: { userId: string } | { guestKey: string };
  if (session?.user) {
    const [pro, admin, needsPro] = await Promise.all([hasPro(), isAdmin(), isProCourse(course.id)]);
    if (needsPro && !pro && !admin) return { ok: false, reason: "pro_lesson" };
    plan = pro || admin ? "pro" : "free";
    who = { userId: session.user.id };
  } else {
    // Guests can only talk through the free guest lessons.
    const guestLessons = await getGuestLessons();
    if (!guestLessons.some((g) => g.lesson.id === lesson.id)) return { ok: false, reason: "signin" };
    plan = "guest";
    who = { guestKey: await guestKey() };
  }

  const limits = TUTOR_LIMITS[plan];
  const left = limits.perDay - (await usedToday(who));
  if (left < 30) return { ok: false, reason: "limit", plan };
  const seconds = Math.min(limits.perSession, left);

  const model = env.OPENAI_REALTIME_MODEL ?? DEFAULT_MODEL;
  const res = await fetch("https://api.openai.com/v1/realtime/client_secrets", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.OPENAI_API_KEY}`,
      "Content-Type": "application/json",
      // Lets OpenAI tell abusive users apart without us sending who they are.
      "OpenAI-Safety-Identifier": "userId" in who ? who.userId : who.guestKey,
    },
    body: JSON.stringify({
      // The key only has to last until the browser connects.
      expires_after: { anchor: "created_at", seconds: 120 },
      session: {
        type: "realtime",
        model,
        instructions: tutorInstructions(lesson, course, plan, seconds),
        tools: TUTOR_TOOLS,
        tool_choice: "auto",
        audio: {
          input: {
            transcription: { model: "gpt-4o-mini-transcribe" },
            turn_detection: { type: "semantic_vad", eagerness: "medium" },
            noise_reduction: { type: "near_field" },
          },
          output: { voice: env.OPENAI_REALTIME_VOICE ?? DEFAULT_VOICE },
        },
      },
    }),
  });
  if (!res.ok) {
    console.error("Tutor: OpenAI client secret failed", res.status, await res.text().catch(() => ""));
    return { ok: false, reason: "unavailable" };
  }
  const data = (await res.json()) as { value?: string };
  if (!data.value) return { ok: false, reason: "unavailable" };

  const row = await prisma.tutorSession.create({
    data: { ...who, lessonId: lesson.id, plan, allowedSeconds: seconds },
    select: { id: true },
  });
  return { ok: true, sessionId: row.id, clientSecret: data.value, model, seconds, plan };
}

/**
 * Record how long a call really lasted, so unused minutes go back to the learner's day.
 * Measured on the server from when the call started, never taken from the browser.
 */
export async function finishTutorSession(sessionId: string): Promise<void> {
  const row = await prisma.tutorSession.findUnique({
    where: { id: sessionId },
    select: { allowedSeconds: true, usedSeconds: true, createdAt: true },
  });
  if (!row || row.usedSeconds !== null) return;
  const elapsed = (Date.now() - row.createdAt.getTime()) / 1000;
  const used = Math.max(0, Math.min(row.allowedSeconds, Math.round(elapsed)));
  await prisma.tutorSession.update({ where: { id: sessionId }, data: { usedSeconds: used } });
}
