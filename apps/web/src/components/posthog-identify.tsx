"use client";

import { useEffect, useRef } from "react";
import posthog from "posthog-js";
import { authClient } from "@/lib/auth-client";
import { track } from "@/lib/analytics";
import { GUEST_COOKIE } from "@/lib/guest-progress";

/** An account made this recently counts as a fresh signup the first time it's seen here. */
const NEW_ACCOUNT_MS = 30 * 60 * 1000;
const SIGNUP_SENT_KEY = "excelio:signup-tracked";

/**
 * Ties PostHog's anonymous visitor to the account once someone signs in, so their visit
 * before signing up and everything after shows as one person. Admins are tagged
 * `is_internal` so they can be left out of the numbers.
 */
export function PostHogIdentify() {
  const { data: session, isPending } = authClient.useSession();
  const identifiedAs = useRef<string | null>(null);

  useEffect(() => {
    if (isPending || !posthog.__loaded) return;
    const user = session?.user as { id: string; email: string; name: string; role?: string | null; createdAt: Date | string } | undefined;

    if (!user) {
      // Signed out after being signed in here: start a fresh anonymous visitor.
      if (identifiedAs.current) posthog.reset();
      identifiedAs.current = null;
      return;
    }
    if (identifiedAs.current === user.id) return;
    identifiedAs.current = user.id;

    posthog.identify(user.id, {
      email: user.email,
      name: user.name,
      role: user.role ?? "user",
      is_internal: user.role === "admin",
    });

    const isNew = Date.now() - new Date(user.createdAt).getTime() < NEW_ACCOUNT_MS;
    if (isNew && localStorage.getItem(SIGNUP_SENT_KEY) !== user.id) {
      localStorage.setItem(SIGNUP_SENT_KEY, user.id);
      const claimed = document.cookie.includes(`${GUEST_COOKIE}=`);
      track("signed_up", { method: claimed ? "after_guest_lesson" : "direct" });
    }
  }, [session, isPending]);

  return null;
}
