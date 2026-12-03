"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Challenge, CourseData, LessonData, Workbook } from "@/types/excel-learning";
import { Mascot } from "@/components/mascot";
import { pressable } from "@/components/game-ui";
import { SheetDemo } from "@/components/learning/sheet-demo";
import { RichText } from "@/components/learning/lesson-notes";
import { fitWorkbook } from "@/components/learning/lesson-workspace";
import { Spreadsheet } from "@/components/spreadsheet/spreadsheet";
import { validateChallenge } from "@/lib/validation-engine";
import { parseSpec } from "@/lib/sheet-demo-run";
import { RealtimeCall, type RealtimeEvent } from "@/lib/realtime-call";
import { finishTutorSession, startTutorSession } from "@/lib/actions/tutor";
import { TUTOR_MOODS, type TutorMood, type TutorPlan } from "@/lib/tutor";
import { track } from "@/lib/analytics";
import { cn } from "@/lib/utils";

type Phase = "ready" | "connecting" | "live" | "ended";
type Screen =
  | { kind: "none" }
  | { kind: "demo"; title: string; lines: string[]; key: number }
  | { kind: "quiz"; index: number; key: number };

/** The glow behind Excelio follows its mood. */
const GLOW: Record<TutorMood, string> = {
  idle: "#1f9d55",
  wave: "#1f9d55",
  teach: "#1f9d55",
  think: "#6366f1",
  curious: "#a855f7",
  cheer: "#eab308",
  trophy: "#f59e0b",
  oops: "#f97316",
  sad: "#3b82f6",
  angry: "#ef4444",
};

const WARN_AT = 30;

function clock(s: number) {
  const m = Math.floor(Math.max(0, s) / 60);
  return `${m}:${String(Math.max(0, Math.floor(s)) % 60).padStart(2, "0")}`;
}

/**
 * A voice call with Excelio about one lesson. Excelio talks, changes mood, opens a screen on the
 * left to show formulas working, and puts the lesson's own challenges there as a quiz.
 */
export function TutorRoom({
  lesson,
  course,
  backHref,
  guest = false,
}: {
  lesson: LessonData;
  course: CourseData;
  backHref: string;
  guest?: boolean;
}) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("ready");
  const [problem, setProblem] = useState<string | null>(null);
  const [plan, setPlan] = useState<TutorPlan>(guest ? "guest" : "free");
  const [mood, setMood] = useState<TutorMood>("wave");
  const [talk, setTalk] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [handsFree, setHandsFree] = useState(true);
  const [holding, setHolding] = useState(false);
  const [subtitles, setSubtitles] = useState(true);
  const [said, setSaid] = useState("");
  const [heard, setHeard] = useState("");
  const [screen, setScreen] = useState<Screen>({ kind: "none" });
  const [left, setLeft] = useState(0);
  const [quizzesPassed, setQuizzesPassed] = useState(0);

  const callRef = useRef<RealtimeCall | null>(null);
  const sessionRef = useRef<string | null>(null);
  const handledCalls = useRef(new Set<string>());
  const responding = useRef(false);
  const followUp = useRef(false);
  const ending = useRef(false);
  const warned = useRef(false);
  const startedAt = useRef(0);
  const quizzesPassedRef = useRef(0);
  useEffect(() => {
    quizzesPassedRef.current = quizzesPassed;
  }, [quizzesPassed]);

  // ── ending the call ──────────────────────────────────────────────────────────
  const endCall = useCallback(() => {
    if (!callRef.current) return;
    callRef.current.close();
    callRef.current = null;
    const id = sessionRef.current;
    if (id) void finishTutorSession(id).catch(() => {});
    track("tutor_ended", {
      lesson_id: lesson.id,
      seconds: Math.round((Date.now() - startedAt.current) / 1000),
      quizzes_passed: quizzesPassedRef.current,
    });
    setPhase("ended");
    setSpeaking(false);
    setTalk(0);
    setMood("wave");
  }, [lesson.id]);

  // Hang up if the learner leaves the page mid-call.
  useEffect(() => () => endCall(), [endCall]);

  // ── talking to the model ─────────────────────────────────────────────────────
  const send = (event: RealtimeEvent) => callRef.current?.send(event);

  /** Ask for a reply now, or as soon as the current one finishes. */
  const respond = useCallback(() => {
    if (responding.current) followUp.current = true;
    else callRef.current?.send({ type: "response.create" });
  }, []);

  const tellModel = useCallback(
    (text: string, reply = true) => {
      callRef.current?.send({
        type: "conversation.item.create",
        item: { type: "message", role: "user", content: [{ type: "input_text", text }] },
      });
      if (reply) respond();
    },
    [respond]
  );

  /** Carry out one of Excelio's tools and return what to tell it. */
  const runTool = useCallback(
    (name: string, args: Record<string, unknown>): string => {
      switch (name) {
        case "set_mood": {
          const m = args.mood as TutorMood;
          if (!TUTOR_MOODS.includes(m)) return `Unknown mood. Use one of: ${TUTOR_MOODS.join(", ")}`;
          setMood(m);
          return "ok";
        }
        case "show_on_sheet": {
          const steps = Array.isArray(args.steps) ? args.steps.map(String) : [];
          const table = Array.isArray(args.table) ? args.table.map(String) : [];
          const lines = [...table, ...steps];
          if (parseSpec(lines).steps.length === 0)
            return "None of those steps could be read. Use lines like 'type D2 =SUM(B2:C2): Adds the row'.";
          setScreen({ kind: "demo", title: String(args.title ?? ""), lines, key: Date.now() });
          return "Showing it on the learner's screen now. Talk them through it.";
        }
        case "start_quiz": {
          const n = Number(args.challenge);
          const c = lesson.content.challenges[n - 1];
          if (!c) return `There is no challenge ${n}. Use 1 to ${lesson.content.challenges.length}.`;
          setScreen({ kind: "quiz", index: n - 1, key: Date.now() });
          return `Challenge ${n} is on their screen: "${c.instruction}". Tell them to give it a go, then wait for the result message.`;
        }
        case "close_screen":
          setScreen({ kind: "none" });
          return "ok";
        case "end_session":
          ending.current = true;
          // Let the goodbye finish playing first.
          setTimeout(() => endCall(), 2500);
          return "ok";
        default:
          return "Unknown tool";
      }
    },
    [endCall, lesson.content.challenges]
  );

  const handleCall = useCallback(
    (callId: string, name: string, rawArgs: string) => {
      if (handledCalls.current.has(callId)) return;
      handledCalls.current.add(callId);
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(rawArgs || "{}") as Record<string, unknown>;
      } catch {
        // Bad JSON: the tool will say what's missing.
      }
      const output = runTool(name, args);
      send({ type: "conversation.item.create", item: { type: "function_call_output", call_id: callId, output } });
    },
    [runTool]
  );

  const onEvent = useCallback(
    (e: RealtimeEvent) => {
      switch (e.type) {
        case "response.created":
          responding.current = true;
          setSaid("");
          break;
        case "response.output_audio_transcript.delta":
          setSaid((s) => s + String(e.delta ?? ""));
          break;
        case "conversation.item.input_audio_transcription.completed":
          setHeard(String(e.transcript ?? "").trim());
          break;
        case "input_audio_buffer.speech_started":
          setListening(true);
          setHeard("");
          break;
        case "input_audio_buffer.speech_stopped":
          setListening(false);
          break;
        case "response.function_call_arguments.done":
          // Act straight away, so a mood change shows before Excelio starts speaking.
          handleCall(String(e.call_id), String(e.name), String(e.arguments ?? "{}"));
          break;
        case "response.done": {
          responding.current = false;
          const output = ((e.response as { output?: Array<Record<string, unknown>> } | undefined)?.output ?? []);
          const calls = output.filter((o) => o.type === "function_call");
          for (const c of calls) handleCall(String(c.call_id), String(c.name), String(c.arguments ?? "{}"));
          // A turn that only used tools hasn't said anything yet, so ask it to carry on.
          const spoke = output.some((o) => o.type === "message");
          if (!ending.current && (followUp.current || (calls.length > 0 && !spoke))) {
            followUp.current = false;
            send({ type: "response.create" });
          }
          break;
        }
        case "error": {
          const err = e.error as { message?: string; code?: string } | undefined;
          // Cancelling when nothing is playing is harmless; anything else is worth logging.
          if (err?.code !== "response_cancel_not_active") console.error("Tutor error", err);
          break;
        }
      }
    },
    [handleCall]
  );

  // ── start ────────────────────────────────────────────────────────────────────
  const start = async () => {
    setProblem(null);
    setPhase("connecting");
    const res = await startTutorSession(course.id, lesson.id).catch(() => null);
    if (!res?.ok) {
      setPhase("ready");
      if (res?.plan) setPlan(res.plan);
      const reason = res?.reason ?? "unavailable";
      setProblem(
        reason === "limit"
          ? "limit"
          : reason === "signin"
            ? "Sign in to talk to Excelio about this lesson."
            : reason === "pro_lesson"
              ? "This lesson is part of Pro."
              : "Excelio can't take calls right now. Please try again in a bit."
      );
      return;
    }
    setPlan(res.plan);
    sessionRef.current = res.sessionId;
    const call = new RealtimeCall(onEvent);
    try {
      await call.connect(res.clientSecret, res.model);
    } catch (err) {
      call.close();
      void finishTutorSession(res.sessionId).catch(() => {});
      setPhase("ready");
      const denied = err instanceof DOMException && (err.name === "NotAllowedError" || err.name === "SecurityError");
      setProblem(denied ? "Excelio needs your microphone. Allow it in your browser, then try again." : "Couldn't connect the call. Check your connection and try again.");
      return;
    }
    callRef.current = call;
    startedAt.current = Date.now();
    handledCalls.current.clear();
    ending.current = false;
    warned.current = false;
    setLeft(res.seconds);
    setPhase("live");
    track("tutor_started", { lesson_id: lesson.id, plan: res.plan });
    // Excelio speaks first.
    call.send({ type: "response.create" });
  };

  // ── live loop: mouth level, speaking status, countdown ───────────────────────
  useEffect(() => {
    if (phase !== "live") return;
    let raf = 0;
    let lastLoud = 0;
    let shownTalk = 0;
    const tick = () => {
      const level = callRef.current?.level() ?? 0;
      const now = performance.now();
      if (level > 0.04) lastLoud = now;
      // Only re-render when the mouth visibly changes.
      if (Math.abs(level - shownTalk) > 0.06) {
        shownTalk = level;
        setTalk(level);
      }
      setSpeaking(now - lastLoud < 400);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  useEffect(() => {
    if (phase !== "live") return;
    const total = left;
    const t0 = Date.now();
    const id = setInterval(() => {
      const remaining = total - (Date.now() - t0) / 1000;
      setLeft(remaining);
      if (remaining <= WARN_AT && !warned.current) {
        warned.current = true;
        tellModel("[Note from the app, not the learner: about 30 seconds of call time left. Wrap up warmly now.]", false);
      }
      if (remaining <= 0) endCall();
    }, 500);
    return () => clearInterval(id);
    // The countdown starts once, when the call goes live.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  // ── voice modes ──────────────────────────────────────────────────────────────
  const setMode = (free: boolean) => {
    setHandsFree(free);
    send({
      type: "session.update",
      session: {
        type: "realtime",
        audio: { input: { turn_detection: free ? { type: "semantic_vad", eagerness: "medium" } : null } },
      },
    });
    callRef.current?.setMic(free);
  };

  const holdStart = () => {
    if (handsFree || !callRef.current) return;
    setHolding(true);
    // Talking over Excelio interrupts it.
    if (responding.current) send({ type: "response.cancel" });
    send({ type: "output_audio_buffer.clear" });
    send({ type: "input_audio_buffer.clear" });
    callRef.current.setMic(true);
    setListening(true);
    setHeard("");
  };
  const holdEnd = () => {
    if (handsFree || !holding) return;
    setHolding(false);
    setListening(false);
    // Keep the mic open a moment so the end of the sentence isn't cut off.
    setTimeout(() => {
      callRef.current?.setMic(false);
      send({ type: "input_audio_buffer.commit" });
      respond();
    }, 300);
  };

  // ── quiz results go back to Excelio ──────────────────────────────────────────
  const onQuizResult = useCallback(
    (n: number, correct: boolean, answer: string, feedback: string) => {
      setMood(correct ? "cheer" : "oops");
      if (correct) setQuizzesPassed((q) => q + 1);
      tellModel(
        `[Quiz result from the app] Challenge ${n}: ${correct ? "CORRECT" : "not correct yet"}. Their answer: ${answer || "(empty)"}. App feedback: ${feedback}`
      );
    },
    [tellModel]
  );

  const status =
    phase === "connecting"
      ? "Calling Excelio…"
      : speaking
        ? "Excelio is talking"
        : listening
          ? "Listening…"
          : handsFree
            ? "Your turn"
            : "Hold the button to talk";

  const screenOpen = phase === "live" && screen.kind !== "none";

  return (
    <div className="flex min-h-svh flex-col bg-background">
      {/* top bar */}
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <Link href={backHref as never} className={pressable("ghost", "px-3 py-2 text-sm")}>
          ← Back to lesson
        </Link>
        <p className="min-w-0 truncate text-sm font-semibold text-muted-foreground">
          Talking about <span className="text-foreground">{lesson.title}</span>
        </p>
        <span className={cn("rounded-full px-3 py-1 text-sm font-bold tabular-nums", phase === "live" && left <= WARN_AT ? "bg-red-500/15 text-red-600" : "bg-muted text-muted-foreground")}>
          {phase === "live" ? clock(left) : plan === "pro" ? "Pro" : "Free taste"}
        </span>
      </div>

      <div className={cn("flex flex-1 flex-col gap-4 p-4 lg:flex-row", !screenOpen && "lg:justify-center")}>
        {/* the screen Excelio opens on the left */}
        {screenOpen && (
          <section className="min-w-0 animate-in fade-in slide-in-from-left-6 duration-500 lg:w-[56%]">
            <div className="h-full rounded-3xl border-2 border-border bg-card p-4 shadow-[0_6px_0_var(--border)] md:p-6">
              {screen.kind === "demo" && (
                <div key={screen.key} className="space-y-4">
                  <h2 className="text-xl font-bold">{screen.title}</h2>
                  <SheetDemo lines={screen.lines} workbook={lesson.content.initialWorkbook} />
                </div>
              )}
              {screen.kind === "quiz" && (
                <QuizCard
                  key={screen.key}
                  number={screen.index + 1}
                  total={lesson.content.challenges.length}
                  challenge={lesson.content.challenges[screen.index]!}
                  lesson={lesson}
                  onResult={onQuizResult}
                />
              )}
            </div>
          </section>
        )}

        {/* Excelio */}
        <section className={cn("flex flex-col items-center justify-center text-center", screenOpen ? "lg:w-[44%]" : "w-full max-w-2xl")}>
          <div className="relative flex items-center justify-center py-6">
            <div
              aria-hidden
              className="absolute inset-0 -z-0 m-auto h-[85%] w-[85%] rounded-full blur-3xl transition-colors duration-700"
              style={{ background: GLOW[mood], opacity: phase === "live" ? 0.35 + talk * 0.35 : 0.2 }}
            />
            <Mascot mood={mood} talk={talk} size={screenOpen ? 200 : 260} className="relative" />
          </div>

          {phase === "live" && (
            <>
              <p className="flex items-center gap-2 text-[15px] font-semibold text-muted-foreground">
                <span className={cn("h-2.5 w-2.5 rounded-full", speaking ? "bg-brand animate-pulse" : listening ? "bg-red-500 animate-pulse" : "bg-muted-foreground/40")} />
                {status}
              </p>

              {subtitles && (said || heard) && (
                <div className="mt-4 w-full max-w-xl space-y-2 text-left">
                  {heard && <p className="ml-auto w-fit max-w-[85%] rounded-2xl bg-muted px-4 py-2 text-[14px]">{heard}</p>}
                  {said && <p className="w-fit max-w-[90%] rounded-2xl border-2 border-border bg-card px-4 py-2 text-[15px] font-medium">{said}</p>}
                </div>
              )}

              <div className="mt-6 inline-flex rounded-full border-2 border-border bg-muted/60 p-1 text-sm font-semibold">
                <button type="button" onClick={() => setMode(true)} className={cn("rounded-full px-4 py-1.5", handsFree ? "bg-card shadow-sm" : "text-muted-foreground")}>
                  🎙 Hands-free
                </button>
                <button type="button" onClick={() => setMode(false)} className={cn("rounded-full px-4 py-1.5", !handsFree ? "bg-card shadow-sm" : "text-muted-foreground")}>
                  ✋ Hold to talk
                </button>
              </div>

              {!handsFree && (
                <button
                  type="button"
                  onPointerDown={holdStart}
                  onPointerUp={holdEnd}
                  onPointerLeave={holdEnd}
                  className={cn(pressable(holding ? "danger" : "brand", "mt-4 select-none px-10 py-4 text-lg font-bold"), "touch-none")}
                >
                  {holding ? "Listening… let go to send" : "Hold to talk"}
                </button>
              )}

              <div className="mt-5 flex gap-3">
                <button type="button" onClick={() => setSubtitles((s) => !s)} className={pressable("outline", "px-5 py-2 text-sm")}>
                  {subtitles ? "Hide subtitles" : "Subtitles"}
                </button>
                <button type="button" onClick={endCall} className={pressable("danger", "px-5 py-2 text-sm")}>
                  ✕ End session
                </button>
              </div>
            </>
          )}

          {(phase === "ready" || phase === "connecting") && (
            <div className="max-w-md space-y-4">
              <h1 className="text-3xl font-extrabold tracking-tight">Talk to Excelio</h1>
              <p className="text-[15px] text-muted-foreground">
                Excelio will teach you <strong className="text-foreground">{lesson.title}</strong> out loud, show it on a sheet, then quiz you.
                {plan === "pro" ? " Up to 15 minutes per call." : " Free taste: one 3-minute call a day."}
              </p>
              {problem === "limit" ? (
                <LimitReached plan={plan} backHref={backHref} />
              ) : (
                <>
                  {problem && <p className="rounded-2xl bg-red-500/10 px-4 py-3 text-sm font-medium text-red-600">{problem}</p>}
                  <button type="button" onClick={start} disabled={phase === "connecting"} className={pressable("brand", "w-full py-4 text-lg font-bold")}>
                    {phase === "connecting" ? "Calling Excelio…" : "📞 Start the call"}
                  </button>
                  <p className="text-xs text-muted-foreground">Your browser will ask to use your microphone. Headphones work best.</p>
                </>
              )}
            </div>
          )}

          {phase === "ended" && (
            <div className="max-w-md space-y-4">
              <h1 className="text-3xl font-extrabold tracking-tight">Thanks for the chat!</h1>
              <p className="text-[15px] text-muted-foreground">
                {quizzesPassed > 0
                  ? `You got ${quizzesPassed} of ${lesson.content.challenges.length} challenges right with Excelio.`
                  : "Now try the lesson's challenges yourself while it's fresh."}
              </p>
              {plan === "guest" ? (
                <button
                  type="button"
                  onClick={() => {
                    track("guest_signup_clicked", { via: "signup" });
                    router.push("/signup?claim=1" as never);
                  }}
                  className={pressable("brand", "w-full py-3")}
                >
                  Create free account to keep learning
                </button>
              ) : (
                plan === "free" && (
                  <Link href={"/dashboard/upgrade" as never} className={pressable("brand", "w-full py-3")}>
                    Get Pro: 30 minutes with Excelio every day
                  </Link>
                )
              )}
              <Link href={backHref as never} className={pressable("outline", "w-full py-3")}>
                Back to the lesson
              </Link>
            </div>
          )}

          <p className="mt-8 max-w-md text-xs text-muted-foreground">
            Excelio is an AI and can make mistakes. Double-check anything important.
          </p>
        </section>
      </div>
    </div>
  );
}

function LimitReached({ plan, backHref }: { plan: TutorPlan; backHref: string }) {
  return (
    <div className="space-y-3 rounded-2xl bg-muted/60 p-4">
      <p className="font-semibold">
        {plan === "pro" ? "You've used today's 30 minutes with Excelio." : "You've used today's free call with Excelio."}
      </p>
      <p className="text-sm text-muted-foreground">
        {plan === "guest"
          ? "Create a free account to keep your progress and get a new call every day."
          : plan === "free"
            ? "Come back tomorrow, or get Pro for 30 minutes of calls every day."
            : "Come back tomorrow for more."}
      </p>
      {plan === "guest" && (
        <Link href={"/signup?claim=1" as never} className={pressable("brand", "w-full py-3")}>
          Create free account
        </Link>
      )}
      {plan === "free" && (
        <Link href={"/dashboard/upgrade" as never} className={pressable("brand", "w-full py-3")}>
          Get Pro
        </Link>
      )}
      <Link href={backHref as never} className={pressable("outline", "w-full py-3")}>
        Back to the lesson
      </Link>
    </div>
  );
}

/** One of the lesson's own challenges, checked the same way the lesson checks it. */
function QuizCard({
  number,
  total,
  challenge,
  lesson,
  onResult,
}: {
  number: number;
  total: number;
  challenge: Challenge;
  lesson: LessonData;
  onResult: (n: number, correct: boolean, answer: string, feedback: string) => void;
}) {
  const [workbook, setWorkbook] = useState<Workbook>(() => fitWorkbook(lesson.content.initialWorkbook, lesson.content.challenges));
  const workbookRef = useRef(workbook);
  const [picked, setPicked] = useState<string | null>(null);
  const [result, setResult] = useState<{ correct: boolean; message: string } | null>(null);

  const check = () => {
    let correct = false;
    let message = "";
    let answer = "";
    if (challenge.type === "multiple_choice") {
      const option = challenge.options?.find((o) => o.id === picked);
      if (!option) return;
      correct = option.correct;
      answer = option.text;
      message = correct ? challenge.successMessage : option.explanation || "Not quite.";
    } else {
      const wb = workbookRef.current;
      const sheet = wb.sheets.find((s) => s.id === wb.activeSheetId) ?? wb.sheets[0];
      const cells = sheet?.cells ?? {};
      const r = validateChallenge(challenge.validationRules, cells);
      correct = r.isCorrect;
      message = correct ? challenge.successMessage : r.message;
      const target = challenge.targetCell ? cells[challenge.targetCell] : undefined;
      answer = target ? `${challenge.targetCell} = ${target.value.formula ?? target.value.raw}` : "";
    }
    setResult({ correct, message });
    onResult(number, correct, answer, message);
  };

  return (
    <div className="space-y-4">
      <p className="text-sm font-bold uppercase tracking-wide text-brand">
        Quiz {number} of {total}
      </p>
      <h2 className="text-xl font-bold leading-snug">
        <RichText text={challenge.instruction} />
      </h2>
      {challenge.detail && <p className="text-[15px] text-muted-foreground"><RichText text={challenge.detail} /></p>}

      {challenge.type === "multiple_choice" ? (
        <div className="space-y-2">
          {challenge.options?.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => {
                setPicked(o.id);
                setResult(null);
              }}
              className={cn(
                "w-full rounded-2xl border-2 px-4 py-3 text-left text-[15px] font-medium transition-colors",
                picked === o.id ? "border-brand bg-brand/10" : "border-border hover:bg-muted"
              )}
            >
              <RichText text={o.text} />
            </button>
          ))}
        </div>
      ) : (
        <Spreadsheet
          workbook={workbook}
          onChange={(wb) => {
            workbookRef.current = wb;
            setWorkbook(wb);
            setResult(null);
          }}
          targetCellId={challenge.targetCell}
          highlightRanges={challenge.targetRange ? [challenge.targetRange] : []}
          showToolbar={false}
          showStatusBar={false}
          showSheetTabs={workbook.sheets.length > 1}
          compact
          className="w-full"
        />
      )}

      {result && (
        <p className={cn("rounded-2xl px-4 py-3 text-[15px] font-medium", result.correct ? "bg-brand/15 text-brand-deep dark:text-brand" : "bg-orange-500/15 text-orange-700 dark:text-orange-400")}>
          {result.message}
        </p>
      )}
      <button type="button" onClick={check} disabled={challenge.type === "multiple_choice" && !picked} className={pressable("brand", "w-full py-3")}>
        Check answer
      </button>
    </div>
  );
}
