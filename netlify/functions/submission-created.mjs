import { buildSubmissionHandler } from './lib/google-sheet-forwarder.mjs';
import { buildCapiSender, buildCombinedHandler } from './lib/meta-capi.mjs';

/* Netlify ruft diese Funktion nach jeder Formular-Einsendung auf.
   1. Eintrag in die Google-Tabelle (wie bisher)
   2. Lead an die Meta Conversions API (nur mit Einwilligung und Token) */
export const handler = buildCombinedHandler({
  sheetHandler: buildSubmissionHandler({
    endpoint: process.env.GOOGLE_APPS_SCRIPT_WEBHOOK_URL,
  }),
  capiSender: buildCapiSender({
    token: process.env.META_CAPI_TOKEN,
    pixelId: process.env.META_PIXEL_ID || undefined,
    apiVersion: process.env.META_API_VERSION || undefined,
    testEventCode: process.env.META_TEST_EVENT_CODE || undefined,
  }),
});
