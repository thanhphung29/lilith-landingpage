// The post-event survey (/<locale>/cbt/feedback). The questions and their choices are defined here;
// the wording lives in the "Feedback" namespace of messages/<locale>.json (synced from the
// "Feedback-localization" tab of the translation sheet by `npm run lang`), under the keys
// q_<id>_title (q_<id> for the reason questions), q_<id>_hint (a note under a text question) and opt_<set>_<choice>, so adding a language
// never touches this file.

// A question the visitor picks one answer for. `set` is the group of choices in the messages
// (several questions can share one, e.g. the two "how long" questions); `date` adds an optional
// date picker to it.
export type ChoiceQuestion = {
  id: string;
  kind: "choice";
  set: string;
  options: readonly string[];
  date?: boolean;
};

// A free-text question; required unless `optional` (the two the survey marks 任意回答). Its wording is q_<id>_title, with an optional note under it: q_<id>_hint.
export type TextQuestion = { id: string; kind: "text"; optional?: boolean };

export type Question = ChoiceQuestion | TextQuestion;

const LENGTH = ["very_short", "slightly_short", "just_right", "slightly_long", "very_long", "not_cleared"] as const;
const ATTRACTIVE = ["very", "fairly", "unsure", "not_much", "not_at_all"] as const;

export const QUESTIONS: readonly Question[] = [
  { id: "experience", kind: "choice", set: "experience", options: ["very_good", "often", "sometimes", "rarely"] },
  { id: "favorite_cards", kind: "text", optional: true },
  {
    id: "last_played",
    kind: "choice",
    set: "last_played",
    options: ["within_3_days", "within_week", "within_2_weeks", "within_month", "over_month"],
    date: true,
  },
  {
    id: "progress",
    kind: "choice",
    set: "progress",
    options: [
      "stopped_tutorial",
      "tutorial_done",
      "guardian",
      "maiden",
      "arbiter",
      "negation",
      "ritual_permanent",
      "ritual_permanent_many",
    ],
  },
  { id: "fun", kind: "choice", set: "fun", options: ["very_fun", "fun", "not_very_fun", "not_fun"] },
  { id: "fun_detail", kind: "text" },
  {
    id: "clarity",
    kind: "choice",
    set: "clarity",
    options: ["very_clear", "fairly_clear", "unsure", "slightly_unclear", "unclear"],
  },
  { id: "clarity_detail", kind: "text" },
  {
    id: "difficulty",
    kind: "choice",
    set: "difficulty",
    options: ["very_easy", "fairly_easy", "just_right", "slightly_hard", "very_hard"],
  },
  { id: "difficulty_detail", kind: "text" },
  { id: "total_length", kind: "choice", set: "length", options: LENGTH },
  { id: "battle_length", kind: "choice", set: "length", options: LENGTH },
  {
    id: "story",
    kind: "choice",
    set: "story",
    options: ["very_fun", "liked", "unsure", "not_very_fun", "boring"],
  },
  { id: "story_detail", kind: "text" },
  { id: "characters", kind: "choice", set: "attractive", options: ATTRACTIVE },
  { id: "characters_detail", kind: "text" },
  { id: "visuals", kind: "choice", set: "attractive", options: ATTRACTIVE },
  { id: "visuals_detail", kind: "text" },
  {
    id: "bgm",
    kind: "choice",
    set: "bgm",
    options: ["very_good", "some_good", "not_memorable", "some_out_of_place"],
  },
  { id: "bgm_detail", kind: "text" },
  {
    id: "purchase",
    kind: "choice",
    set: "purchase",
    options: ["day_one", "definitely", "on_sale", "read_reviews", "not_now", "cannot_judge"],
  },
  { id: "purchase_detail", kind: "text" },
  { id: "favorite_moment", kind: "text" },
  { id: "other_comments", kind: "text", optional: true },
];

export const TEXT_MAX_LENGTH = 2000;

// One answer field of the form / one column of the sheet, in order
// Whether a field must be answered: every choice and every text question except the optional ones.
// The specific date that goes with the "last played" choice is optional.
export function isRequired(field: Field) {
  if (field.part === "date") return false;
  return field.part === "choice" || !(field.question as TextQuestion).optional;
}

export type Field = { name: string; question: Question; part: "choice" | "date" | "text" };

export const FIELDS: readonly Field[] = QUESTIONS.flatMap((question): Field[] => {
  if (question.kind === "text") return [{ name: question.id, question, part: "text" }];
  const fields: Field[] = [{ name: question.id, question, part: "choice" }];
  if (question.date) fields.push({ name: `${question.id}_date`, question, part: "date" });
  return fields;
});

// "2026-12-06": a real calendar date. Only the shape and the calendar are checked here.
export function isValidDateString(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// Today's date in Japan (UTC+9), "yyyy-MM-dd": the latest "last played" date that makes sense
export function todayJst() {
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// The answers the API accepts: one string per field name (empty when left blank)
export type Answers = Record<string, string>;

// Returns the cleaned answers, or null when anything is off (unknown choice, a required choice
// missing, text too long, bad date). Optional fields may be empty.
export function parseAnswers(input: unknown): Answers | null {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;
  const answers: Answers = {};

  for (const { name, question, part } of FIELDS) {
    const value = raw[name];
    if (value !== undefined && typeof value !== "string") return null;
    const text = (value ?? "").trim();

    if (part === "choice") {
      if (!(question as ChoiceQuestion).options.includes(text)) return null;
    } else if (part === "date") {
      // yyyy-MM-dd strings compare correctly as text; nothing in the future, nothing before 2020
      if (text && (!isValidDateString(text) || text > todayJst() || text < "2020-01-01")) return null;
    } else if (text.length > TEXT_MAX_LENGTH || (!text && !(question as TextQuestion).optional)) {
      return null;
    }
    answers[name] = text;
  }
  return answers;
}
