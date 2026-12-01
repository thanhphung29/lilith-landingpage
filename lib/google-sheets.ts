import { JWT } from "google-auth-library";

import { FIELDS, type Answers, type ChoiceQuestion } from "./feedback";
import jaMessages from "../messages/ja.json";
import { CONSENT_KEYS } from "./validation";

type Application = { email: string; discord: string; wishlist: "yes" | "no"; locale: string; consents: string[] };

function getConfig() {
  const spreadsheetId = process.env.SPREADSHEET_ID;
  // SHEET_GID (the number after "gid=" in the sheet URL) survives renaming the tab;
  // SHEET_NAME is the fallback
  const sheetGid = process.env.SHEET_GID;
  const sheetName = process.env.SHEET_NAME;
  if (!spreadsheetId || (!sheetGid && !sheetName)) {
    throw new Error("SPREADSHEET_ID and SHEET_GID (or SHEET_NAME) are not set");
  }
  return { spreadsheetId, sheetGid, sheetName };
}

// The survey answers go to their own tab: FEEDBACK_SHEET_GID (or FEEDBACK_SHEET_NAME), in the same
// spreadsheet unless FEEDBACK_SPREADSHEET_ID says otherwise
function getFeedbackConfig() {
  const spreadsheetId = process.env.FEEDBACK_SPREADSHEET_ID || process.env.SPREADSHEET_ID;
  const sheetGid = process.env.FEEDBACK_SHEET_GID;
  const sheetName = process.env.FEEDBACK_SHEET_NAME;
  if (!spreadsheetId || (!sheetGid && !sheetName)) {
    throw new Error("FEEDBACK_SHEET_GID (or FEEDBACK_SHEET_NAME) and SPREADSHEET_ID are not set");
  }
  return { spreadsheetId, sheetGid, sheetName };
}

function getClient() {
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  // Private keys pasted into env vars usually have their newlines escaped
  const key = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!email || !key) throw new Error("GOOGLE_SERVICE_ACCOUNT_EMAIL / GOOGLE_PRIVATE_KEY are not set");
  return new JWT({ email, key, scopes: ["https://www.googleapis.com/auth/spreadsheets"] });
}

// The tab's current name, looked up from its gid and cached for a minute
const cachedNames = new Map<string, { name: string; at: number }>();

async function resolveSheetName(client: JWT, spreadsheetId: string, gid: string, fresh: boolean) {
  const cacheKey = `${spreadsheetId}:${gid}`;
  const cached = cachedNames.get(cacheKey);
  if (!fresh && cached && Date.now() - cached.at < 60_000) return cached.name;
  const res = await client.request<{ sheets?: { properties?: { sheetId?: number; title?: string } }[] }>({
    url: `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=sheets.properties(sheetId,title)`,
  });
  const title = res.data.sheets?.find((sheet) => String(sheet.properties?.sheetId) === gid)?.properties?.title;
  if (!title) throw new Error(`No sheet with gid ${gid}`);
  cachedNames.set(cacheKey, { name: title, at: Date.now() });
  return title;
}

// Column letters for a 1-based column number: 1 -> A, 27 -> AA
function columnLetters(n: number) {
  let letters = "";
  for (; n > 0; n = Math.floor((n - 1) / 26)) letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  return letters;
}

async function appendRow(client: JWT, spreadsheetId: string, sheetName: string, row: string[]) {
  const range = encodeURIComponent(`'${sheetName}'!A:${columnLetters(row.length)}`);
  await client.request({
    url:
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${range}:append` +
      "?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS",
    method: "POST",
    data: { values: [row] },
  });
}

// "yyyy-MM-dd HH:mm:ss" in Japan Standard Time (UTC+9, no daylight saving)
function formatJst(date: Date) {
  return new Date(date.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 19).replace("T", " ");
}

// Appends one row (columns A:K):
// STT | Email | Discord | Added Tsurugihime (Yes/No) | Consent 1 .. Consent 5 ("Yes" for each agreement accepted)
// | Language | CreatedDate (JST, "yyyy-MM-dd HH:mm:ss").
// STT is the formula =ROW()-1 (row 1 is the header), so it always follows the row position.
export async function appendApplication({ email, discord, wishlist, locale, consents }: Application) {
  const { spreadsheetId, sheetGid, sheetName } = getConfig();
  const client = getClient();
  const createdDate = formatJst(new Date());

  // USER_ENTERED is needed for the formula, so the leading apostrophe on the other cells keeps
  // them as plain text: nothing the user typed can run as a formula or get turned into a number/date
  const text = (value: string) => `'${value}`;
  const row = [
    "=ROW()-1",
    text(email),
    text(discord),
    text(wishlist === "yes" ? "Yes" : "No"),
    ...CONSENT_KEYS.map((key) => text(consents.includes(key) ? "Yes" : "No")),
    text(locale),
    text(createdDate),
  ];

  if (!sheetGid) return appendRow(client, spreadsheetId, sheetName as string, row);
  try {
    return await appendRow(client, spreadsheetId, await resolveSheetName(client, spreadsheetId, sheetGid, false), row);
  } catch {
    // The tab may have been renamed within the cache window: look the name up again and retry once
    return appendRow(client, spreadsheetId, await resolveSheetName(client, spreadsheetId, sheetGid, true), row);
  }
}

// The survey tab's header row, in column order: STT | CreatedDate | Language | one column per answer field.
// Paste it into row 1 of the feedback tab (it is not written by the app).
export const FEEDBACK_HEADERS = ["STT", "CreatedDate", "Language", ...FIELDS.map((field) => field.name)];

// The Japanese wording of a choice (the survey's original text), so the sheet reads the same
// whatever language the visitor used
function japaneseChoice(set: string, key: string) {
  return (jaMessages.Feedback as Record<string, string>)[`opt_${set}_${key}`] ?? key;
}

// Appends one survey answer (columns: see FEEDBACK_HEADERS). STT is =ROW()-1 as on the application tab.
export async function appendFeedback(answers: Answers, locale: string) {
  const { spreadsheetId, sheetGid, sheetName } = getFeedbackConfig();
  const client = getClient();

  const text = (value: string) => `'${value}`;
  const row = [
    "=ROW()-1",
    text(formatJst(new Date())),
    text(locale),
    ...FIELDS.map(({ name, question, part }) =>
      text(part === "choice" ? japaneseChoice((question as ChoiceQuestion).set, answers[name]) : answers[name]),
    ),
  ];

  if (!sheetGid) return appendRow(client, spreadsheetId, sheetName as string, row);
  try {
    return await appendRow(client, spreadsheetId, await resolveSheetName(client, spreadsheetId, sheetGid, false), row);
  } catch {
    return appendRow(client, spreadsheetId, await resolveSheetName(client, spreadsheetId, sheetGid, true), row);
  }
}
