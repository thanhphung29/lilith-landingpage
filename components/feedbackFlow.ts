import { useSyncExternalStore } from "react";

// What the visitor has filled in on the survey, shared by every copy of the survey page. Each
// language is its own copy of the page (and Next keeps hidden copies alive), so state kept inside
// one copy would start over after switching language. It lives in memory only: gone on a refresh.
export type Step = "form" | "confirm" | "done";

type Flow = {
  // Field name -> answer ("" or missing when blank), see FIELDS in lib/feedback.ts
  answers: Record<string, string>;
  // form -> confirm (review the answers) -> done (after the API says OK)
  step: Step;
  // The captcha token (single use, valid for 5 minutes) and when it arrived
  token: string | null;
  tokenAt: number;
};

const INITIAL: Flow = { answers: {}, step: "form", token: null, tokenAt: 0 };
let flow = INITIAL;
const listeners = new Set<() => void>();

function update(patch: Partial<Flow>) {
  flow = { ...flow, ...patch };
  listeners.forEach((listener) => listener());
}

export function setAnswer(name: string, value: string) {
  update({ answers: { ...flow.answers, [name]: value } });
}

export function setStep(step: Step) {
  update({ step });
}

export function setToken(token: string | null) {
  update({ token, tokenAt: token ? Date.now() : 0 });
}

// Tokens are valid for 300s: treat one older than 4 minutes as expired
const TOKEN_MAX_AGE = 240_000;
export function hasFreshToken() {
  return flow.token !== null && Date.now() - flow.tokenAt < TOKEN_MAX_AGE;
}

// Back to a blank survey (after it was sent and the visitor left the page)
export function resetFlow() {
  update({ ...INITIAL });
}

export function useFeedbackFlow() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => flow,
    () => INITIAL,
  );
}
