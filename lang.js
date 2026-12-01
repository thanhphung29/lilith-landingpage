// Pulls translations from the Google Sheet and writes messages/<locale>.json.
// Usage: npm run lang
var fs = require('fs');
global.XMLHttpRequest = require('xhr2');
const readline = require('readline');
const { google } = require('googleapis');

// If modifying these scopes, delete token.json.
const SCOPES = ['https://www.googleapis.com/auth/spreadsheets.readonly'];
const TOKEN_PATH = 'token.json';
// `installed` clients no longer support the out-of-band (urn:ietf:wg:oauth:2.0:oob) flow
const REDIRECT_URI = 'http://localhost';

const SPREADSHEET_ID = '13rUl1b_DXEL1qioHRqiCxyIfnFn-RenHZuw_zyCYTUg';
// One tab per namespace in messages/<locale>.json. Every tab has the same layout:
// row 1 language names, row 2 short codes (ignored), row 3+ key | translations...
// `localeNames`: the tab also holds the language_name row (see below). The Feedback tab (the
// post-event survey) is optional: if it cannot be read, the Landing messages are still written.
const TABS = [
  { range: 'Landingpage-localization!A1:Z', namespace: 'Landing', localeNames: true, required: true },
  { range: 'Feedback-localization!A1:Z', namespace: 'Feedback', localeNames: false, required: false },
];
const MESSAGES_DIR = 'messages';
// Row with this key holds each language's own name (autonym). It is not UI copy, so it is
// written to LOCALE_NAMES_FILE (used by the language select) instead of the messages.
const LANGUAGE_NAME_KEY = 'language_name';
const LOCALE_NAMES_FILE = 'i18n/locale-names.json';
// Keep in sync with `defaultLocale` in i18n/routing.ts. Empty cells fall back to it.
const DEFAULT_LOCALE = 'en';

// Header (row 1) language name → locale code used by the app (i18n/routing.ts)
const LANGUAGES = {
  'English': 'en',
  'Japanese': 'ja',
  'Chinese (Traditional)': 'zh-TW',
  'Korean': 'ko',
  'Chinese [zh-CN]': 'zh-CN',
  'Vietnamese': 'vi',
  'Russian': 'ru',
  'Spanish': 'es',
  'Portuguese (Brazil)': 'pt-BR',
  'German': 'de',
  'French': 'fr',
  'Polish': 'pl',
  'Thai': 'th',
  'Italian': 'it',
  'Indonesian': 'id',
};

// Load client secrets from a local file.
if (require.main === module) {
  fs.readFile('credentials.json', (err, content) => {
    if (err) return console.log('Error loading client secret file:', err);
    // Authorize a client with credentials, then call the Google Sheets API.
    authorize(JSON.parse(content), getLang);
  });
}

/**
 * Create an OAuth2 client with the given credentials, and then execute the
 * given callback function.
 * @param {Object} credentials The authorization client credentials.
 * @param {function} callback The callback to call with the authorized client.
 */
function authorize(credentials, callback) {
  const { client_secret, client_id } = credentials.installed;
  const oAuth2Client = new google.auth.OAuth2(client_id, client_secret, REDIRECT_URI);

  // Check if we have previously stored a token.
  fs.readFile(TOKEN_PATH, (err, token) => {
    if (err) return getNewToken(oAuth2Client, callback);
    oAuth2Client.setCredentials(JSON.parse(token));
    callback(oAuth2Client);
  });
}

/**
 * Get and store new token after prompting for user authorization, and then
 * execute the given callback with the authorized OAuth2 client.
 * @param {google.auth.OAuth2} oAuth2Client The OAuth2 client to get token for.
 * @param {function} callback The callback for the authorized client.
 */
function getNewToken(oAuth2Client, callback) {
  const authUrl = oAuth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: SCOPES,
  });
  console.log('Authorize this app by visiting this url:', authUrl);
  console.log('The browser then redirects to http://localhost/?code=... (the page will not load, that is expected).');
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  rl.question('Paste the full redirected URL (or just the code) here: ', (answer) => {
    rl.close();
    const code = answer.includes('code=') ? new URL(answer.trim()).searchParams.get('code') : answer.trim();
    oAuth2Client.getToken(code, (err, token) => {
      if (err) return console.error('Error retrieving access token:', err.message);
      oAuth2Client.setCredentials(token);
      // Store the token to disk for later program executions
      fs.writeFileSync(TOKEN_PATH, JSON.stringify(token));
      console.log('Token stored to', TOKEN_PATH);
      callback(oAuth2Client);
    });
  });
}

/**
 * Reads each localization tab (one after the other, each rewrites the locale files) and writes
 * its namespace into messages/<locale>.json.
 * @see https://docs.google.com/spreadsheets/d/13rUl1b_DXEL1qioHRqiCxyIfnFn-RenHZuw_zyCYTUg
 * @param {google.auth.OAuth2} auth The authenticated Google OAuth client.
 */
async function getLang(auth) {
  const sheets = google.sheets({ version: 'v4', auth });
  for (const tab of TABS) {
    let rows;
    try {
      const res = await sheets.spreadsheets.values.get({ spreadsheetId: SPREADSHEET_ID, range: tab.range });
      rows = res.data.values;
    } catch (err) {
      console.log(`${tab.namespace}: the API returned an error: ${err}`);
      if (String(err).includes('invalid_grant')) {
        console.log(`The saved token has expired. Delete ${TOKEN_PATH} and run again to log in.`);
      }
      if (tab.required) return;
      console.log(`${tab.namespace}: skipped (the tab "${tab.range.split('!')[0]}" is missing or unreadable).`);
      continue;
    }
    if (rows && rows.length) {
      loadJSON(rows, tab);
    } else {
      console.log(`${tab.namespace}: no data found.`);
    }
  }
}

// Row 1: language names, row 2: short codes (ignored), row 3+: key | translations...
function loadJSON(rows, tab) {
  const NAMESPACE = tab.namespace;
  const [header, , ...data] = rows;

  const columns = [];
  header.forEach((name, index) => {
    if (index === 0 || !name.trim()) return;
    const locale = LANGUAGES[name.trim()];
    if (!locale) {
      console.warn(`⚠ Unknown language column "${name}" skipped. Add it to LANGUAGES in lang.js.`);
      return;
    }
    columns.push({ locale, index });
  });

  const defaultColumn = columns.find((column) => column.locale === DEFAULT_LOCALE);
  if (!defaultColumn) return console.error(`Column for default locale "${DEFAULT_LOCALE}" not found.`);

  const messages = {};
  const missing = {};
  columns.forEach(({ locale }) => {
    messages[locale] = {};
    missing[locale] = 0;
  });

  let keyCount = 0;
  const localeNames = {};
  data.forEach((row) => {
    const key = (row[0] || '').trim();
    if (!key) return;
    if (tab.localeNames && key === LANGUAGE_NAME_KEY) {
      // No fallback: a name is only meaningful in its own language
      columns.forEach(({ locale, index }) => {
        localeNames[locale] = (row[index] || '').trim();
      });
      return;
    }
    keyCount++;
    columns.forEach(({ locale, index }) => {
      let value = (row[index] || '').trim();
      if (!value) {
        missing[locale]++;
        value = (row[defaultColumn.index] || '').trim();
      }
      messages[locale][key] = value;
    });
  });

  // Only the NAMESPACE object is replaced; other content (e.g. Metadata) is kept as is.
  // Namespaces missing from a locale's file are copied from the default locale's file.
  fs.mkdirSync(MESSAGES_DIR, { recursive: true });
  const readMessages = (locale) => {
    const file = `${MESSAGES_DIR}/${locale}.json`;
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  };
  const defaultMessages = readMessages(DEFAULT_LOCALE);
  const seeded = [];
  columns.forEach(({ locale }) => {
    const existing = readMessages(locale);
    Object.keys(defaultMessages).forEach((namespace) => {
      // Sheet-managed namespaces are written from their own tab, not copied from English
      if (TABS.some((t) => t.namespace === namespace) || namespace in existing) return;
      existing[namespace] = defaultMessages[namespace];
      seeded.push(`${locale}.${namespace}`);
    });
    // Re-insert so the sheet namespace always comes last in the file
    delete existing[NAMESPACE];
    existing[NAMESPACE] = messages[locale];
    fs.writeFileSync(`${MESSAGES_DIR}/${locale}.json`, JSON.stringify(existing, null, 2) + '\n');
  });

  const noName = columns.filter(({ locale }) => !localeNames[locale]).map((c) => c.locale);
  if (!tab.localeNames) {
    // This tab has no language_name row
  } else if (!Object.keys(localeNames).length) {
    console.warn(`⚠ Row "${LANGUAGE_NAME_KEY}" not found, ${LOCALE_NAMES_FILE} not written.`);
  } else {
    // Same order as the sheet columns, so the select matches the sheet
    const ordered = Object.fromEntries(columns.map(({ locale }) => [locale, localeNames[locale] || locale]));
    fs.writeFileSync(LOCALE_NAMES_FILE, JSON.stringify(ordered, null, 2) + '\n');
    if (noName.length) console.warn(`⚠ No ${LANGUAGE_NAME_KEY} for: ${noName.join(', ')} (using the locale code)`);
  }

  console.log(`✓ ${NAMESPACE}: ${keyCount} keys → ${columns.map((c) => c.locale).join(', ')}`);
  columns.forEach(({ locale }) => {
    if (missing[locale]) console.warn(`⚠ ${locale}: ${missing[locale]}/${keyCount} empty, using ${DEFAULT_LOCALE}`);
  });
  if (seeded.length) {
    console.warn(`⚠ Copied from ${DEFAULT_LOCALE}.json, please translate: ${seeded.join(', ')}`);
  }
}

module.exports = { loadJSON, TABS };
