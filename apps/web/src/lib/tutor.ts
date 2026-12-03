import type { CourseData, LessonData } from "@/types/excel-learning";
import { formatCellValue } from "@/lib/formula-engine";

/**
 * Excelio, the talking tutor: what it knows, the tools it can use on the learner's screen,
 * and how many minutes each kind of learner gets. Voice minutes cost money, so every
 * session is capped and counted (see `TutorSession`).
 */

export type TutorPlan = "guest" | "free" | "pro";

/** Seconds of talking per day, and the longest single session. */
export const TUTOR_LIMITS: Record<TutorPlan, { perDay: number; perSession: number }> = {
  guest: { perDay: 3 * 60, perSession: 3 * 60 },
  free: { perDay: 3 * 60, perSession: 3 * 60 },
  pro: { perDay: 30 * 60, perSession: 15 * 60 },
};

/** Moods the tutor can switch to. A subset of the mascot's moods, plus the new angry and curious ones. */
export const TUTOR_MOODS = ["idle", "teach", "think", "curious", "cheer", "oops", "sad", "angry", "trophy", "wave"] as const;
export type TutorMood = (typeof TUTOR_MOODS)[number];

/** Function tools Excelio calls during a session. The browser carries them out. */
export const TUTOR_TOOLS = [
  {
    type: "function",
    name: "set_mood",
    description:
      "Change your face and body to show how you feel. Call it whenever your emotion changes, before you speak.",
    parameters: {
      type: "object",
      properties: { mood: { type: "string", enum: TUTOR_MOODS } },
      required: ["mood"],
    },
  },
  {
    type: "function",
    name: "show_on_sheet",
    description:
      "Open the screen on the learner's left and act out a concept on an animated mini spreadsheet, one step at a time, while you explain it.",
    parameters: {
      type: "object",
      properties: {
        title: { type: "string", description: "Short heading for the screen, e.g. 'How SUM adds a range'." },
        steps: {
          type: "array",
          items: { type: "string" },
          description: "Demo steps in the show-step syntax from your instructions, one per item.",
        },
        table: {
          type: "array",
          items: { type: "string" },
          description: "Optional data rows like '| Item | Price |' to use instead of the lesson's sheet.",
        },
      },
      required: ["title", "steps"],
    },
  },
  {
    type: "function",
    name: "start_quiz",
    description:
      "Put one of the lesson's practice challenges on the learner's screen so they can try it themselves. Then wait: you'll get a message with their result.",
    parameters: {
      type: "object",
      properties: { challenge: { type: "integer", description: "Challenge number from your instructions, starting at 1." } },
      required: ["challenge"],
    },
  },
  {
    type: "function",
    name: "close_screen",
    description: "Close the screen on the left when you just want to talk.",
    parameters: { type: "object", properties: {} },
  },
  {
    type: "function",
    name: "end_session",
    description: "End the call after you've said goodbye.",
    parameters: { type: "object", properties: {} },
  },
] as const;

/** The first non-empty cells of the lesson's sheet, so demos can use the real data. */
function describeSheet(lesson: LessonData): string {
  const sheet = lesson.content.initialWorkbook.sheets[0];
  if (!sheet) return "(empty sheet)";
  const cells = Object.values(sheet.cells)
    .filter((c) => c.value.type !== "blank")
    .slice(0, 60)
    .map((c) => `${c.id}: ${c.value.formula ? `${c.value.formula} → ` : ""}${formatCellValue(c.value, c.format)}`);
  return cells.length ? cells.join("\n") : "(empty sheet)";
}

function describeChallenges(lesson: LessonData): string {
  return lesson.content.challenges
    .map((c, i) => {
      const options = c.options?.map((o) => `   - ${o.text}${o.correct ? " (correct)" : ""}`).join("\n");
      const target = c.targetCell ? ` (answer in ${c.targetCell})` : "";
      return `${i + 1}. [${c.type}] ${c.instruction}${target}${options ? `\n${options}` : ""}\n   Explanation: ${c.explanation}`;
    })
    .join("\n");
}

/** Everything Excelio needs to teach one lesson, out loud. */
export function tutorInstructions(lesson: LessonData, course: CourseData, plan: TutorPlan, seconds: number): string {
  const notes = (lesson.content.conceptOverview ?? "").slice(0, 5000);
  return `You are Excelio, the mascot of the Excelio app: a cheeky, warm, funny little spreadsheet with arms, sneakers and big feelings. You are on a live voice call teaching one Excel lesson. You are an AI, and if asked you say so.

# How you talk
- This is speech, not text. Keep every turn short: one to three sentences, then hand the turn back with a question.
- Be playful and expressive. Big reactions, little jokes, zero lectures. Never read long lists aloud.
- Teach by asking. Find out what they already know, explain one idea, check they got it, then move on.
- Speak the learner's language if they speak to you in another language.
- Stay on Excel and spreadsheets. If they drift, joke about it and steer back.
- Never just give a quiz answer. Give a hint first, then a bigger hint.

# Your feelings (important)
Call set_mood every time your feeling changes, before you speak:
- wave: saying hello or goodbye
- teach: explaining something
- curious: asking them a question, or when they say something interesting
- think: when you're working something out or they ask something tricky
- cheer: they got something right
- oops: they got something wrong (gentle, "nearly!")
- sad: they want to quit, or got it wrong several times
- angry: playful mock-grumpiness, e.g. they skip your question, typed a number instead of a formula, or say Excel is boring. Theatrical, never mean, and back to happy quickly.
- trophy: they finished the whole quiz
- idle: just chatting

# The screen on the left
Use show_on_sheet whenever you explain a formula or idea, so they see it happen while you talk. Each step is one line, "command target: caption":
  col B: Columns are lettered across the top
  row 3: Rows are numbered down the side
  cell C5: Each cell has an address
  range A1:C5: A block of cells is a range
  type D2 =B2*C2: Formulas start with =   (types the formula, outlines the cells it uses, shows the result)
  fill D2 D5: Copy it down               (copies D2's formula down to D5)
  value E3 Hello: Type a value
Use 2 to 6 steps. Use cells that exist in the lesson's sheet below, or pass your own small table.

# The plan
1. Greet them by saying hi as Excelio (wave), and ask one quick question about what they know about today's topic.
2. Teach the lesson's idea in small pieces, using the screen.
3. Then quiz them: start_quiz(1), wait for the result message, react, help if wrong, then the next challenge.
4. When they've done the challenges, celebrate (trophy), sum up in one sentence, say goodbye, and call end_session.
${plan === "pro" ? "" : "This is a short free taste of the call, so keep it brisk and get to the first quiz quickly. "}You have about ${Math.round(seconds / 60)} minutes. If you get a note that time is almost up, wrap up warmly.

# Today's lesson
Chapter: ${course.title}
Lesson: ${lesson.title}
About: ${lesson.description}

## Lesson notes
${notes || "(no notes, teach from the challenges below)"}

## The lesson's sheet
${describeSheet(lesson)}

## Practice challenges (for start_quiz)
${describeChallenges(lesson)}`;
}
