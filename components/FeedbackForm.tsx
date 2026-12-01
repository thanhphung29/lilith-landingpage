"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { type ChoiceQuestion, FIELDS, QUESTIONS, TEXT_MAX_LENGTH, isRequired, todayJst } from "@/lib/feedback";
import { Link } from "@/i18n/navigation";
import DatePicker from "./DatePicker";
import FitText from "./FitText";
import Turnstile from "./Turnstile";
import ButtonParticles from "./ButtonParticles";
import { type Step, hasFreshToken, resetFlow, setAnswer, setStep, setToken, useFeedbackFlow } from "./feedbackFlow";

const CARD =
  "rounded-xl border border-[#97691a]/60 bg-[#0c1220]/85 p-6 shadow-royal-box transition-colors hover:border-[#bfae67]";
// Same as the application form: the question, and the note under it
const LABEL = "mb-1 block text-base font-bold text-gothic-body sm:text-xl";
// Same as LABEL, with more room before the answer on the confirm step
const CONFIRM_LABEL = "mb-3 block text-base font-bold text-gothic-body sm:text-xl";
const SUB_LABEL = "mb-2 block text-base font-bold text-gothic-body";
const FIELD =
  "w-full rounded border border-[#97691a]/60 bg-[#05070d] px-4 py-3 text-base text-gothic-body placeholder-gothic-body/40 transition-all focus:border-[#bfae67] focus:ring-1 focus:ring-[#bfae67] focus:outline-none";

type Errors = Record<string, string | undefined>;

function FieldError({ id, message }: { id: string; message: string }) {
  return (
    <p id={id} role="alert" className="mt-2 flex items-start gap-2 text-base text-red-400">
      <i className="fa-solid fa-circle-exclamation mt-0.5" aria-hidden="true" />
      <span>{message}</span>
    </p>
  );
}

export default function FeedbackForm() {
  const t = useTranslations("Feedback");
  // Buttons shared with the application form
  const tl = useTranslations("Landing");
  // Question and choice texts are looked up by id from lib/feedback.ts, so their keys are built at runtime
  const text = useTranslations("Feedback") as unknown as { (key: string): string; raw: (key: string) => string; has: (key: string) => boolean };
  // The sheet names a question's wording q_<id>_title, except the "reason" questions, which are
  // q_<id> (e.g. q_fun_detail): use whichever the synced messages have
  const titleKey = (id: string) => (text.has(`q_${id}_title`) ? `q_${id}_title` : `q_${id}`);
  // Shown for an empty required text/date field; older synced messages only have err_required
  const emptyMessage = () => (text.has("err_empty") ? text("err_empty") : t("err_required"));
  const locale = useLocale();
  const formRef = useRef<HTMLFormElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const [errors, setErrors] = useState<Errors>({});
  // The answers, the "sent" flag and the captcha token are shared by every language's copy of the
  // page, so switching language keeps what has been filled in
  const { answers, step, token } = useFeedbackFlow();
  const [captchaKey, setCaptchaKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  // A message in the bottom-right corner for failures: the inline error under the captcha may be
  // out of view when the visitor presses Send
  const [toast, setToast] = useState<string | null>(null);

  // The step the page last scrolled for, so arriving on the page (or switching language) never scrolls
  const scrolledStep = useRef<Step>(step);
  const stepRef = useRef(step);
  useEffect(() => {
    stepRef.current = step;
    if (scrolledStep.current === step) return;
    scrolledStep.current = step;
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [step]);

  // Leaving the survey for another page (not just switching language): the captcha token is asked
  // for again next time; a sent survey starts blank, unsent answers (and the confirm step) are kept
  useEffect(() => {
    return () => {
      if (/\/cbt\/feedback\/?$/.test(window.location.pathname)) return;
      setToken(null);
      if (stepRef.current === "done") resetFlow();
      else if (stepRef.current === "confirm") setStep("form");
    };
  }, []);

  function clearError(name: string) {
    setErrors((prev) => (prev[name] ? { ...prev, [name]: undefined } : prev));
  }

  function fail(message: string) {
    setErrors((prev) => ({ ...prev, captcha: message }));
    setToast(message);
    setTimeout(() => setToast(null), 8000);
  }

  // form -> confirm: nothing is sent until the visitor confirms
  function handleNext(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const next: Errors = {};

    for (const field of FIELDS) {
      const { name, question, part } = field;
      const value = (answers[name] ?? "").trim();
      if (part === "choice") {
        if (!(question as ChoiceQuestion).options.includes(value)) next[name] = t("err_required");
      } else if (!value) {
        if (isRequired(field)) next[name] = emptyMessage();
      } else if (part === "date" && (value > todayJst() || value < "2020-01-01")) next[name] = t("err_date");
      else if (value.length > TEXT_MAX_LENGTH) next[name] = t("err_too_long");
    }
    if (!token) next.captcha = t("err_captcha_required");

    setErrors(next);
    const firstError = FIELDS.find(({ name }) => next[name]);
    if (firstError) {
      formRef.current?.querySelector<HTMLElement>(`[data-field="${firstError.name}"]`)?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
      return;
    }
    if (!token) return;
    setStep("confirm");
  }

  async function sendAnswers() {
    // The captcha token can expire while the confirm step is open
    if (!token) {
      setStep("form");
      fail(t("err_captcha_required"));
      return;
    }

    const cleaned: Record<string, string> = {};
    for (const { name } of FIELDS) cleaned[name] = (answers[name] ?? "").trim();

    setSubmitting(true);
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers: cleaned, token, locale }),
      });
      const result: { ok?: boolean; error?: string } = await res.json().catch(() => ({}));
      if (res.ok && result.ok) {
        setStep("done");
        return;
      }
      // Back to the form, with the reason shown under the captcha
      setStep("form");
      fail(t(result.error === "captcha_failed" ? "err_captcha_failed" : "err_submit_failed"));
    } catch {
      setStep("form");
      fail(t("err_submit_failed"));
    } finally {
      setSubmitting(false);
      // The token is single use: get a fresh one
      setCaptchaKey((k) => k + 1);
    }
  }

  return (
    <>
      <div ref={topRef} className="mb-8 scroll-mt-24 text-center">
        <h1 className="mt-6 text-3xl font-black tracking-wide text-gothic-body sm:text-4xl">
          {step === "done" ? t("done_title") : step === "confirm" ? t("confirm_title") : t("title")}
        </h1>
        <div className="gold-filigree-bar mx-auto mt-3 w-40" />
      </div>

      {step === "done" && (
        <section className="info-frame relative mb-8 p-2 sm:p-4">
          <p className="text-base leading-relaxed text-gothic-body">{t("done_desc")}</p>
        </section>
      )}

      {step === "form" && (
        <section className="info-frame relative mb-8 p-2 sm:p-4">
          <p className="text-base leading-relaxed text-gothic-body">{t("intro")}</p>
        </section>
      )}

      {/* Kept mounted (hidden) on the other steps so the captcha widget and its token survive */}
      <div className={step === "form" ? undefined : "hidden"}>
        <>
          <form ref={formRef} onSubmit={handleNext} noValidate className="space-y-6">
            {QUESTIONS.map((question, index) => {
              const id = question.id;
              const required = question.kind === "choice" || !question.optional;
              const title = (
                <>
                  <span className="text-gothic-gold">{index + 1}.</span> {text(titleKey(id))}{" "}
                  {required && (
                    <span className="text-gothic-gold" title={t("required_mark")}>
                      *
                    </span>
                  )}
                </>
              );

              if (question.kind === "text") {
                return (
                  <div key={id} className={`${CARD} ${errors[id] ? "border-red-500/80" : ""}`} data-field={id}>
                    <label htmlFor={`f_${id}`} className={LABEL}>
                      {title}
                    </label>
                    {text.has(`q_${id}_hint`) && (
                      <p className="mb-4 text-base text-gothic-body">※ {text.raw(`q_${id}_hint`)}</p>
                    )}
                    <textarea
                      id={`f_${id}`}
                      name={id}
                      rows={4}
                      maxLength={TEXT_MAX_LENGTH}
                      value={answers[id] ?? ""}
                      aria-invalid={!!errors[id]}
                      aria-describedby={errors[id] ? `${id}-error` : undefined}
                      onChange={(e) => {
                        setAnswer(id, e.target.value);
                        clearError(id);
                      }}
                      className={`${FIELD} ${text.has(`q_${id}_hint`) ? "" : "mt-3"}`}
                    />
                    {errors[id] && <FieldError id={`${id}-error`} message={errors[id]} />}
                  </div>
                );
              }

              return (
                <fieldset
                  key={id}
                  data-field={id}
                  className={`${CARD} ${errors[id] || errors[`${id}_date`] ? "border-red-500/80" : ""}`}
                  aria-describedby={errors[id] ? `${id}-error` : undefined}
                >
                  <legend className="sr-only">{id} {locale}</legend>
                  <p className={LABEL} aria-hidden="true">
                    {title}
                  </p>
                  <div className="mt-3 space-y-3">
                    {question.options.map((key) => (
                      <label
                        key={key}
                        className="flex cursor-pointer items-center gap-3 rounded border border-[#97691a]/40 bg-[#05070d] p-3.5 transition-colors hover:bg-[#141a2b]"
                      >
                        <input
                          type="radio"
                          name={id}
                          value={key}
                          checked={answers[id] === key}
                          onChange={() => {
                            setAnswer(id, key);
                            clearError(id);
                          }}
                          className="h-6 w-6 min-w-6 shrink-0 grow-0 basis-6 accent-gothic-gold"
                        />
                        <span className="text-base text-gothic-body">{text(`opt_${question.set}_${key}`)}</span>
                      </label>
                    ))}
                  </div>
                  {errors[id] && <FieldError id={`${id}-error`} message={errors[id]} />}

                  {question.date && (
                    <div className="mt-5" data-field={`${id}_date`}>
                      <label htmlFor={`f_${id}_date`} className={SUB_LABEL}>
                        {t("date_label")}
                      </label>
                      <DatePicker
                        id={`f_${id}_date`}
                        name={`${id}_date`}
                        locale={locale}
                        label={t("date_label")}
                        invalid={!!errors[`${id}_date`]}
                        value={answers[`${id}_date`] ?? ""}
                        onChange={(value) => {
                          setAnswer(`${id}_date`, value);
                          clearError(`${id}_date`);
                        }}
                      />
                      {errors[`${id}_date`] && (
                        <FieldError id={`${id}_date-error`} message={errors[`${id}_date`] as string} />
                      )}
                    </div>
                  )}
                </fieldset>
              );
            })}

            <div className="flex flex-col items-center pt-2">
              <div className={`flex flex-col items-center ${token ? "" : "mb-5"}`}>
                {/* Hidden (not unmounted) once verified, so it reappears if the token expires */}
                <div className={token ? "hidden" : undefined}>
                  <Turnstile
                    resetKey={captchaKey}
                    keepToken={hasFreshToken}
                    onToken={(value) => {
                      setToken(value);
                      if (value) clearError("captcha");
                    }}
                  />
                </div>
                {errors.captcha && <FieldError id="captcha-error" message={errors.captcha} />}
              </div>
              <div className="btn-wrap">
                <button
                  type="submit"
                  disabled={!token}
                  className="btn-img text-gothic-body! flex cursor-pointer items-center justify-center gap-3 text-base font-black uppercase tracking-wider disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <span>{tl("btn_next")}</span>
                  <i className="fa-solid fa-arrow-right" aria-hidden="true" />
                </button>
              </div>
            </div>
          </form>
        </>
      </div>

      {step === "confirm" && (
        <section className="space-y-6">
          <p className="text-center text-base leading-relaxed text-gothic-body">{t("confirm_desc")}</p>

          {QUESTIONS.map((question, index) => {
            const id = question.id;
            const value = (name: string) => (answers[name] ?? "").trim();
            // The chosen option is shown like on the application form's confirm step: a ticked radio and
            // its text. The date and free-text answers are plain boxes.
            const rows: { text: string; radio?: boolean }[] =
              question.kind === "text"
                ? [{ text: value(id) }]
                : [
                    { text: text(`opt_${question.set}_${value(id)}`), radio: true },
                    ...(question.date && value(`${id}_date`) ? [{ text: value(`${id}_date`) }] : []),
                  ];
            return (
              <div key={id} className="rounded-xl border border-[#97691a]/60 bg-[#0c1220]/85 p-6 shadow-royal-box">
                <p className={CONFIRM_LABEL}>
                  <span className="text-gothic-gold">{index + 1}.</span> {text(titleKey(id))}
                </p>
                <div className="space-y-2">
                  {rows.map((row, i) => (
                    <div
                      key={i}
                      className="flex items-center gap-3 rounded border border-[#97691a]/40 bg-[#05070d] p-3.5"
                    >
                      {row.radio && (
                        <input
                          type="radio"
                          checked
                          readOnly
                          tabIndex={-1}
                          className="pointer-events-none h-6 w-6 min-w-6 shrink-0 grow-0 basis-6 accent-gothic-gold"
                        />
                      )}
                      <span className="min-w-0 text-base break-words whitespace-pre-wrap text-gothic-body">
                        {row.text || "—"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          <div className="flex flex-col items-center gap-3 pt-2 sm:flex-row sm:justify-center sm:gap-4">
            <div className="btn-wrap">
              {!submitting && (
                <>
                  <div className="btn-glow" aria-hidden="true" />
                  <ButtonParticles />
                </>
              )}
              <button
                type="button"
                disabled={submitting}
                onClick={sendAnswers}
                className="btn-img text-gothic-body! flex h-[72px]! w-[240px]! cursor-pointer items-center justify-center gap-3 text-base font-black uppercase tracking-wider disabled:cursor-not-allowed disabled:opacity-60"
              >
                <i className="fa-solid fa-paper-plane" aria-hidden="true" />
                <span>{submitting ? t("btn_sending") : tl("btn_submit")}</span>
              </button>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setStep("form")}
              className="btn-top-img text-gothic-body! flex h-[72px]! w-[211px]! cursor-pointer items-center justify-center gap-3 text-base font-black uppercase tracking-wider disabled:cursor-not-allowed disabled:opacity-60"
            >
              <i className="fa-solid fa-pen" aria-hidden="true" />
              <span>{tl("confirm_btn_edit")}</span>
            </button>
          </div>
        </section>
      )}

      <div className="mt-8 flex justify-center">
        <Link
          href="/cbt"
          className="btn-top-img text-gothic-body! inline-flex cursor-pointer items-center justify-center gap-2 px-6 text-base font-bold tracking-wider whitespace-nowrap"
        >
          <i className="fa-solid fa-circle-left" aria-hidden="true" />
          <span data-fit-box className="flex min-w-0 items-center">
            <FitText as="span" className="inline-block whitespace-nowrap">
              {t("btn_back")}
            </FitText>
          </span>
        </Link>
      </div>

      {toast && (
        <div
          role="alert"
          className="fixed right-4 bottom-4 z-50 flex max-w-[calc(100vw-2rem)] items-start gap-3 rounded border border-red-500/70 bg-[#05070d] px-4 py-3 text-base text-red-400 shadow-royal-box sm:max-w-sm"
        >
          <i className="fa-solid fa-circle-exclamation mt-1" aria-hidden="true" />
          <span className="min-w-0 flex-1">{toast}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="cursor-pointer text-gothic-body transition-colors hover:text-gothic-gold"
          >
            <i className="fa-solid fa-xmark" aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  );
}
