/* =========================================================
   Meta Conversions API fuer sportakademie-vogt.de

   Schickt fuer die Formulare "probetraining" und "firmenanfrage" ein
   serverseitiges Lead-Ereignis an Meta. Bewerbungen bleiben bewusst
   aussen vor, sie wuerden die Anzeigenoptimierung verfaelschen.

   Deduplizierung: Browser-Pixel und Server senden dieselbe event_id
   (Feld "event_id", gesetzt in tracking.js). Meta zaehlt den Lead
   dann nur einmal.

   Einwilligung: Gesendet wird nur, wenn die Person im Banner
   "Akzeptieren" gewaehlt hat (Feld "marketing_consent" = "1").

   Umgebungsvariablen in Netlify, NIEMALS im Code:
     META_CAPI_TOKEN       Zugriffsschluessel aus dem Events Manager (Pflicht)
     META_PIXEL_ID         optional, Standard 3270654256469271
     META_API_VERSION      optional, Standard siehe unten
     META_TEST_EVENT_CODE  optional, nur zum Testen im Events Manager
   ========================================================= */
import { createHash } from 'node:crypto';

import { parseSubmission } from './google-sheet-forwarder.mjs';

export const CAPI_FORMS = {
  probetraining: { content_name: 'Probetraining', content_category: 'probetraining', path: '/danke-probetraining.html' },
  firmenanfrage: { content_name: 'Firmenanfrage', content_category: 'firmen', path: '/danke-firmen.html' },
};

const SITE = 'https://sportakademie-vogt.de';
const DEFAULT_PIXEL_ID = '3270654256469271';
const DEFAULT_API_VERSION = 'v27.0';

export function sha256(value) {
  return createHash('sha256').update(String(value)).digest('hex');
}

export function normEmail(value) {
  const v = String(value ?? '').trim().toLowerCase();
  return v.includes('@') ? v : '';
}

/* Telefon: nur Ziffern, mit Laendervorwahl 49, ohne fuehrende Null */
export function normPhone(value) {
  let v = String(value ?? '').replace(/\(0\)/g, '').replace(/[^0-9+]/g, '');
  if (v.startsWith('+')) v = v.slice(1);
  else if (v.startsWith('00')) v = v.slice(2);
  else if (v.startsWith('0')) v = '49' + v.slice(1);
  v = v.replace(/\D/g, '');
  return v.length >= 8 ? v : '';
}

/* Name: erster Teil = Vorname, letzter Teil = Nachname, klein, nur Buchstaben */
export function splitName(value) {
  const parts = String(value ?? '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((p) => p.replace(/[^\p{L}]/gu, ''))
    .filter(Boolean);
  if (!parts.length) return {};
  return { fn: parts[0], ln: parts.length > 1 ? parts[parts.length - 1] : undefined };
}

function clean(value, max = 500) {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined;
}

/* Baut das Lead-Ereignis. Gibt null zurueck, wenn das Formular nicht dazugehoert. */
export function buildLeadEvent(submission) {
  const formName = submission.form_name ?? submission.data?.['form-name'];
  const cfg = CAPI_FORMS[formName];
  if (!cfg) return null;

  const data = submission.data ?? {};
  const email = normEmail(data.email);
  const phone = normPhone(data.telefon);
  const name = splitName(data.name);

  const userData = {
    em: email ? [sha256(email)] : undefined,
    ph: phone ? [sha256(phone)] : undefined,
    fn: name.fn ? [sha256(name.fn)] : undefined,
    ln: name.ln ? [sha256(name.ln)] : undefined,
    country: [sha256('de')],
    client_ip_address: clean(data.ip ?? submission.ip, 64),
    client_user_agent: clean(data.user_agent ?? submission.user_agent, 500),
    fbp: clean(data.fbp, 300),
    fbc: clean(data.fbc, 500),
  };
  for (const key of Object.keys(userData)) {
    if (userData[key] === undefined) delete userData[key];
  }

  const createdAt = Date.parse(submission.created_at);
  const event = {
    event_name: 'Lead',
    event_time: Math.floor((Number.isNaN(createdAt) ? Date.now() : createdAt) / 1000),
    action_source: 'website',
    event_source_url: SITE + cfg.path,
    user_data: userData,
    custom_data: {
      content_name: cfg.content_name,
      content_category: cfg.content_category,
      value: 0,
      currency: 'EUR',
    },
  };
  const eventId = clean(data.event_id, 100);
  if (eventId) event.event_id = eventId;

  return { formName, event };
}

export function buildCapiSender({
  token,
  pixelId = DEFAULT_PIXEL_ID,
  apiVersion = DEFAULT_API_VERSION,
  testEventCode,
  fetchImpl = fetch,
  timeoutMs = 8_000,
}) {
  return async function sendLead(rawBody) {
    let submission;
    try {
      submission = parseSubmission(rawBody ?? '{}');
    } catch {
      return { sent: false, reason: 'invalid-submission' };
    }
    if (!submission) return { sent: false, reason: 'ignored-form' };

    const built = buildLeadEvent(submission);
    if (!built) return { sent: false, reason: 'ignored-form' };

    if (String(submission.data?.marketing_consent ?? '') !== '1') {
      return { sent: false, reason: 'no-consent', form: built.formName };
    }
    if (!token) return { sent: false, reason: 'no-token', form: built.formName };

    const body = new URLSearchParams();
    body.set('data', JSON.stringify([built.event]));
    body.set('access_token', token);
    if (testEventCode) body.set('test_event_code', testEventCode);

    try {
      const res = await fetchImpl(`https://graph.facebook.com/${apiVersion}/${encodeURIComponent(pixelId)}/events`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
        signal: AbortSignal.timeout(timeoutMs),
      });
      let json = null;
      try { json = await res.json(); } catch { json = null; }
      if (!res.ok) {
        return {
          sent: false,
          reason: 'meta-error',
          form: built.formName,
          status: res.status,
          error: json?.error?.message ? String(json.error.message).slice(0, 300) : undefined,
        };
      }
      return { sent: true, form: built.formName, eventsReceived: json?.events_received, testMode: !!testEventCode };
    } catch (error) {
      return { sent: false, reason: 'request-failed', form: built.formName, error: error?.name ?? 'Error' };
    }
  };
}

/* Fuehrt die Google-Tabelle und die Conversions API unabhaengig voneinander aus.
   Faellt eine Seite aus, laeuft die andere trotzdem. Die Antwort an Netlify
   bleibt die der Google-Tabelle, wie bisher. */
export function buildCombinedHandler({ sheetHandler, capiSender, log = console.log }) {
  return async function handler(event) {
    const [sheet, capi] = await Promise.allSettled([
      sheetHandler(event),
      capiSender(event?.body ?? '{}'),
    ]);

    if (capi.status === 'fulfilled') {
      if (capi.value.reason !== 'ignored-form') log('Meta CAPI', JSON.stringify(capi.value));
    } else {
      log('Meta CAPI', JSON.stringify({ sent: false, reason: 'crashed', error: capi.reason?.name ?? 'Error' }));
    }

    if (sheet.status === 'fulfilled') return sheet.value;
    console.error('Google Sheet handler crashed', sheet.reason?.name ?? 'Error');
    return {
      statusCode: 502,
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ ok: false, error: 'Google Sheet forwarding failed' }),
    };
  };
}
