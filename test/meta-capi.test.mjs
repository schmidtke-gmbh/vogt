import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';

import {
  buildCapiSender,
  buildCombinedHandler,
  buildLeadEvent,
  normPhone,
  splitName,
} from '../netlify/functions/lib/meta-capi.mjs';

const h = (v) => createHash('sha256').update(v).digest('hex');

const submission = (data = {}, form = 'probetraining') => ({
  id: '0123456789abcdef01234567',
  form_name: form,
  created_at: '2026-12-08T10:00:00.000Z',
  data: {
    'form-name': form,
    event_id: 'ev-123',
    name: 'Max  Mustermann',
    email: ' Max@Example.com ',
    telefon: '0174 2146623',
    marketing_consent: '1',
    fbp: 'fb.1.1765000000000.123456789',
    fbc: 'fb.1.1765000000000.AbCdEf',
    ip: '203.0.113.7',
    user_agent: 'Mozilla/5.0 Test',
    ...data,
  },
});

const body = (s) => JSON.stringify({ payload: s });

test('normPhone bringt deutsche Nummern ins internationale Format', () => {
  assert.equal(normPhone('0174 2146623'), '491742146623');
  assert.equal(normPhone('+49 (0) 174 2146623'), '491742146623');
  assert.equal(normPhone('0049 174-2146623'), '491742146623');
  assert.equal(normPhone('12'), '');
});

test('splitName nimmt ersten und letzten Teil, klein und ohne Satzzeichen', () => {
  assert.deepEqual(splitName('  Jörg-Peter  von Müller '), { fn: 'jörgpeter', ln: 'müller' });
  assert.deepEqual(splitName('Anna'), { fn: 'anna', ln: undefined });
  assert.deepEqual(splitName(''), {});
});

test('buildLeadEvent hasht Kontaktdaten und uebernimmt event_id, fbp, fbc, IP und Browser', () => {
  const { formName, event } = buildLeadEvent(submission());
  assert.equal(formName, 'probetraining');
  assert.equal(event.event_name, 'Lead');
  assert.equal(event.event_id, 'ev-123');
  assert.equal(event.action_source, 'website');
  assert.equal(event.event_source_url, 'https://sportakademie-vogt.de/danke-probetraining.html');
  assert.equal(event.event_time, Math.floor(Date.parse('2026-12-08T10:00:00.000Z') / 1000));
  assert.deepEqual(event.user_data.em, [h('max@example.com')]);
  assert.deepEqual(event.user_data.ph, [h('491742146623')]);
  assert.deepEqual(event.user_data.fn, [h('max')]);
  assert.deepEqual(event.user_data.ln, [h('mustermann')]);
  assert.deepEqual(event.user_data.country, [h('de')]);
  assert.equal(event.user_data.client_ip_address, '203.0.113.7');
  assert.equal(event.user_data.client_user_agent, 'Mozilla/5.0 Test');
  assert.equal(event.user_data.fbp, 'fb.1.1765000000000.123456789');
  assert.equal(event.user_data.fbc, 'fb.1.1765000000000.AbCdEf');
  assert.equal(event.custom_data.content_name, 'Probetraining');
  assert.ok(!JSON.stringify(event).includes('Mustermann'), 'kein Klartextname im Ereignis');
});

test('buildLeadEvent ignoriert Bewerbungen und laesst leere Felder weg', () => {
  assert.equal(buildLeadEvent(submission({}, 'blitzbewerbung')), null);
  const { event } = buildLeadEvent(submission({ email: '', fbp: '', fbc: '' }, 'firmenanfrage'));
  assert.equal(event.custom_data.content_name, 'Firmenanfrage');
  assert.equal(event.event_source_url, 'https://sportakademie-vogt.de/danke-firmen.html');
  assert.ok(!('em' in event.user_data));
  assert.ok(!('fbp' in event.user_data));
  assert.ok(!('fbc' in event.user_data));
});

test('Sender schickt nur mit Einwilligung und Token, Token nie in der Adresse', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return new Response(JSON.stringify({ events_received: 1, fbtrace_id: 'x' }), { status: 200 });
  };

  const noToken = buildCapiSender({ token: '', fetchImpl });
  assert.equal((await noToken(body(submission()))).reason, 'no-token');

  const send = buildCapiSender({ token: 'TOKEN-ABC', testEventCode: 'TEST123', fetchImpl });
  assert.equal((await send(body(submission({ marketing_consent: '0' })))).reason, 'no-consent');
  assert.equal((await send(body(submission({ marketing_consent: '' })))).reason, 'no-consent');
  assert.equal((await send(body(submission({}, 'blitzbewerbung')))).reason, 'ignored-form');
  assert.equal(calls.length, 0);

  const result = await send(body(submission()));
  assert.deepEqual(result, { sent: true, form: 'probetraining', eventsReceived: 1, testMode: true });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://graph.facebook.com/v27.0/3270654256469271/events');
  assert.ok(!calls[0].url.includes('TOKEN-ABC'));
  const sent = new URLSearchParams(calls[0].options.body);
  assert.equal(sent.get('access_token'), 'TOKEN-ABC');
  assert.equal(sent.get('test_event_code'), 'TEST123');
  const [event] = JSON.parse(sent.get('data'));
  assert.equal(event.event_id, 'ev-123');
  assert.ok(calls[0].options.signal instanceof AbortSignal);
});

test('Sender meldet Fehler von Meta ohne Token im Ergebnis', async () => {
  const send = buildCapiSender({
    token: 'TOKEN-ABC',
    fetchImpl: async () => new Response(JSON.stringify({ error: { message: 'Invalid OAuth access token' } }), { status: 400 }),
  });
  const result = await send(body(submission()));
  assert.equal(result.sent, false);
  assert.equal(result.reason, 'meta-error');
  assert.equal(result.status, 400);
  assert.ok(!JSON.stringify(result).includes('TOKEN-ABC'));
});

test('Kombinierter Handler: Tabelle und Meta laufen unabhaengig voneinander', async () => {
  const logs = [];
  const okSheet = async () => ({ statusCode: 200, body: '{"ok":true}' });
  const crashingCapi = async () => { throw new Error('boom'); };
  const h1 = buildCombinedHandler({ sheetHandler: okSheet, capiSender: crashingCapi, log: (...a) => logs.push(a.join(' ')) });
  assert.equal((await h1({ body: body(submission()) })).statusCode, 200);
  assert.match(logs[0], /crashed/);

  let capiCalled = false;
  const crashingSheet = async () => { throw new Error('sheet down'); };
  const okCapi = async () => { capiCalled = true; return { sent: true }; };
  const h2 = buildCombinedHandler({ sheetHandler: crashingSheet, capiSender: okCapi, log: () => {} });
  assert.equal((await h2({ body: body(submission()) })).statusCode, 502);
  assert.equal(capiCalled, true);
});

test('Kombinierter Handler protokolliert keine personenbezogenen Daten', async () => {
  const logs = [];
  const handler = buildCombinedHandler({
    sheetHandler: async () => ({ statusCode: 200, body: '{}' }),
    capiSender: buildCapiSender({
      token: 'TOKEN-ABC',
      fetchImpl: async () => new Response(JSON.stringify({ events_received: 1 }), { status: 200 }),
    }),
    log: (...a) => logs.push(a.join(' ')),
  });
  await handler({ body: body(submission()) });
  const all = logs.join('\n');
  assert.match(all, /"sent":true/);
  for (const secret of ['TOKEN-ABC', 'example.com', 'Mustermann', '2146623', '203.0.113.7']) {
    assert.ok(!all.includes(secret), `Log enthaelt ${secret}`);
  }
});
