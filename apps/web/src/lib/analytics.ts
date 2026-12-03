import posthog from "posthog-js";

/**
 * Funnel events sent to PostHog. Pageviews already cover landing on `/` and opening `/try`;
 * these mark the steps a pageview can't see.
 */
type FunnelEvent =
  | { name: "guest_step_completed"; props: { lesson_id: string; step: number; steps: number } }
  | { name: "guest_lesson_finished"; props: { lesson_id: string; hints: number } }
  | { name: "guest_next_lesson_clicked"; props: { lesson_id: string } }
  | { name: "guest_signup_clicked"; props: { via: "signup" | "login" } }
  | { name: "signed_up"; props: { method: string } }
  | { name: "tutor_started"; props: { lesson_id: string; plan: string } }
  | { name: "tutor_ended"; props: { lesson_id: string; seconds: number; quizzes_passed: number } };

/** Does nothing until PostHog is set up (no project key in local dev or previews). */
export function track<E extends FunnelEvent>(name: E["name"], props: E["props"]) {
  if (!posthog.__loaded) return;
  posthog.capture(name, props);
}
