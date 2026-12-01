import { routing } from "@/i18n/routing";
import { parseAnswers } from "@/lib/feedback";
import { appendFeedback } from "@/lib/google-sheets";

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

// Receives the post-event survey: { answers, token, locale } -> a row in the feedback tab
export async function POST(request: Request) {
  let body: { answers?: unknown; token?: unknown; locale?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: "invalid_request" }, { status: 400 });
  }

  const answers = parseAnswers(body.answers);
  const token = typeof body.token === "string" ? body.token : "";
  const locale = routing.locales.find((l) => l === body.locale) ?? routing.defaultLocale;

  if (!answers) {
    return Response.json({ ok: false, error: "invalid_request" }, { status: 400 });
  }
  if (!token) {
    return Response.json({ ok: false, error: "captcha_required" }, { status: 400 });
  }

  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    console.error("TURNSTILE_SECRET_KEY is not set");
    return Response.json({ ok: false, error: "server_error" }, { status: 500 });
  }

  const params = new URLSearchParams({ secret, response: token });
  const ip = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (ip) params.set("remoteip", ip);

  let verified = false;
  try {
    const res = await fetch(VERIFY_URL, { method: "POST", body: params });
    const result: { success?: boolean } = await res.json();
    verified = result.success === true;
  } catch (err) {
    console.error("Turnstile verification request failed", err);
    return Response.json({ ok: false, error: "server_error" }, { status: 502 });
  }

  if (!verified) {
    return Response.json({ ok: false, error: "captcha_failed" }, { status: 400 });
  }

  try {
    await appendFeedback(answers, locale);
  } catch (err) {
    console.error("Failed to write the feedback to Google Sheets", err);
    return Response.json({ ok: false, error: "server_error" }, { status: 500 });
  }

  return Response.json({ ok: true });
}
