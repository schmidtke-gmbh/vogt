/* =========================================================
   Punchrocks / Sportakademie Vogt
   Einwilligung (eigener Banner), Meta-Pixel, Conversion-Events,
   Herkunftserfassung und Instagram-Einbettungen.

   Ohne aktive Zustimmung im Banner wird nichts von Meta geladen:
   kein Pixel, kein Instagram-Skript, keine Cookies von Meta.
   Die Entscheidung liegt rund sechs Monate im localStorage unter
   "pr_consent_v1" und laesst sich ueber "Cookie-Einstellungen"
   jederzeit aendern.
   ========================================================= */
(function () {
  'use strict';

  var PIXEL_ID = '3270654256469271';

  /* =========================================================
     Einwilligung
     ========================================================= */
  var CONSENT_KEY = 'pr_consent_v1';
  var CONSENT_MAX_AGE = 182 * 24 * 60 * 60 * 1000; /* rund sechs Monate */
  var memConsent = null; /* Ersatz, falls der Browser keinen localStorage erlaubt */

  function readConsent() {
    try {
      var raw = localStorage.getItem(CONSENT_KEY);
      if (!raw) return memConsent;
      var c = JSON.parse(raw);
      if (!c || (c.s !== 'granted' && c.s !== 'denied') || typeof c.t !== 'number') return memConsent;
      if (Date.now() - c.t > CONSENT_MAX_AGE) {
        localStorage.removeItem(CONSENT_KEY);
        return null;
      }
      return c.s;
    } catch (e) { return memConsent; }
  }

  function writeConsent(state) {
    memConsent = state;
    try { localStorage.setItem(CONSENT_KEY, JSON.stringify({ s: state, t: Date.now() })); } catch (e) {}
  }

  function marketingErlaubt() { return readConsent() === 'granted'; }

  /* Cookies, die das Pixel setzt, beim Widerruf wieder entfernen */
  function clearMetaCookies() {
    var host = location.hostname.replace(/^www\./, '');
    ['_fbp', '_fbc'].forEach(function (n) {
      var del = n + '=; Max-Age=0; path=/';
      document.cookie = del;
      document.cookie = del + '; domain=' + host;
      document.cookie = del + '; domain=.' + host;
    });
  }

  /* =========================================================
     Banner
     Beide Schaltflaechen gleich gross und auf derselben Ebene,
     "Nur notwendige" ist so leicht erreichbar wie "Akzeptieren".
     ========================================================= */
  var BANNER_CSS = ''
    + '.pc-banner{position:fixed;left:16px;right:16px;bottom:max(16px,env(safe-area-inset-bottom));z-index:2147483000;'
    + 'max-width:560px;margin:0 auto;background:#F7F4EE;color:#1A1A1A;border-radius:18px;'
    + 'box-shadow:0 18px 50px rgba(0,0,0,.45);padding:20px 20px 18px;'
    + "font-family:'Montserrat',system-ui,sans-serif;font-size:14.5px;line-height:1.5;text-align:left}"
    + '.pc-banner[hidden]{display:none}'
    + ".pc-banner h2{font-family:'Anton',sans-serif;font-weight:400;text-transform:uppercase;letter-spacing:.045em;"
    + 'font-size:20px;line-height:1.15;margin:0 0 8px;color:#1A1A1A}'
    + '.pc-banner p{margin:0 0 14px}'
    + '.pc-banner a{color:#1A1A1A;text-decoration:underline;text-underline-offset:2px}'
    + '.pc-banner__btns{display:flex;gap:10px;flex-wrap:wrap}'
    + '.pc-banner__btns button{flex:1 1 160px;min-height:48px;border-radius:999px;border:2px solid #1A1A1A;'
    + "padding:12px 16px;font:800 13.5px/1.2 'Montserrat',system-ui,sans-serif;letter-spacing:.06em;"
    + 'text-transform:uppercase;cursor:pointer;color:#1A1A1A}'
    + '.pc-banner__yes{background:#E0A92B;border-color:#E0A92B!important}'
    + '.pc-banner__no{background:transparent}'
    + '.pc-banner__btns button:focus-visible{outline:3px solid #1A1A1A;outline-offset:2px}'
    + '@media(max-width:760px){body.pc-consent-open .m-sticky{display:none}}';

  var bannerEl = null;

  function buildBanner() {
    if (bannerEl) return bannerEl;
    var st = document.createElement('style');
    st.textContent = BANNER_CSS;
    document.head.appendChild(st);

    bannerEl = document.createElement('div');
    bannerEl.className = 'pc-banner';
    bannerEl.id = 'pcConsent';
    bannerEl.hidden = true;
    bannerEl.setAttribute('role', 'dialog');
    bannerEl.setAttribute('aria-labelledby', 'pcConsentTitle');
    bannerEl.setAttribute('aria-describedby', 'pcConsentText');
    bannerEl.innerHTML = ''
      + '<h2 id="pcConsentTitle">Cookies &amp; Werbung</h2>'
      + '<p id="pcConsentText">Mit deiner Zustimmung nutzen wir das Meta-Pixel, um zu messen, wie gut unsere Anzeigen '
      + 'auf Facebook und Instagram funktionieren, und laden die Instagram-Videos auf unserer Startseite. '
      + 'Dabei werden Daten an Meta &uuml;bertragen, auch in die USA. Du kannst deine Wahl jederzeit unter '
      + '&bdquo;Cookie-Einstellungen&ldquo; &auml;ndern. Mehr in der <a href="datenschutz.html#consent">Datenschutzerkl&auml;rung</a>.</p>'
      + '<div class="pc-banner__btns">'
      + '<button type="button" class="pc-banner__no" data-pc-consent="denied">Nur notwendige</button>'
      + '<button type="button" class="pc-banner__yes" data-pc-consent="granted">Akzeptieren</button>'
      + '</div>';

    bannerEl.querySelectorAll('[data-pc-consent]').forEach(function (b) {
      b.addEventListener('click', function () { decide(b.getAttribute('data-pc-consent')); });
    });
    document.body.appendChild(bannerEl);
    return bannerEl;
  }

  function setOpen(offen) {
    if (document.body) document.body.classList.toggle('pc-consent-open', !!offen);
  }

  function openBanner(fokus) {
    var el = buildBanner();
    el.hidden = false;
    setOpen(true);
    if (fokus) {
      var first = el.querySelector('button');
      if (first) first.focus();
    }
  }

  function closeBanner() {
    if (bannerEl) bannerEl.hidden = true;
    setOpen(false);
  }

  function decide(state) {
    var before = readConsent();
    writeConsent(state);
    closeBanner();
    if (state === 'granted') {
      loadPixel();
      igActivateAll();
    } else if (before === 'granted' || pixelLoaded) {
      /* Widerruf: Pixel und Instagram aus der laufenden Seite entfernen */
      clearMetaCookies();
      location.reload();
    }
  }

  /* Banner erneut oeffnen (Widerruf und Aenderung) */
  function einstellungenOeffnen() {
    openBanner(true);
    return true;
  }

  /* =========================================================
     Herkunft der Anfrage (Attribution)
     Nur im sessionStorage, keine Cookies, keine Uebertragung an
     Dritte, beim Schliessen des Tabs geloescht.
     ========================================================= */
  var ATTRIB_KEY = 'pr_attrib';
  var ATTRIB_FIELDS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];

  function captureAttribution() {
    var stored = {};
    try {
      var raw = sessionStorage.getItem(ATTRIB_KEY);
      if (raw) stored = JSON.parse(raw) || {};
    } catch (e) {}

    var params;
    try { params = new URLSearchParams(location.search); } catch (e) { params = null; }

    var fresh = {};
    if (params) {
      ATTRIB_FIELDS.forEach(function (k) {
        var v = params.get(k);
        if (v) fresh[k] = v.slice(0, 120);
      });
      var fb = params.get('fbclid'), gc = params.get('gclid');
      if (fb) { fresh.click_id = fb.slice(0, 200); fresh.click_typ = 'fbclid'; }
      else if (gc) { fresh.click_id = gc.slice(0, 200); fresh.click_typ = 'gclid'; }
    }

    var hasFresh = Object.keys(fresh).length > 0;
    var data = hasFresh ? fresh : stored;

    if (!data.landingpage) {
      data.landingpage = (stored.landingpage) || (location.pathname + location.search).slice(0, 300);
    }
    if (!data.referrer) {
      var ref = stored.referrer;
      if (!ref) {
        try {
          ref = document.referrer && document.referrer.indexOf(location.host) === -1
            ? document.referrer.slice(0, 300) : '';
        } catch (e) { ref = ''; }
      }
      data.referrer = ref;
    }
    if (!data.erstkontakt) data.erstkontakt = stored.erstkontakt || new Date().toISOString();

    try { sessionStorage.setItem(ATTRIB_KEY, JSON.stringify(data)); } catch (e) {}
    return data;
  }

  function attributionQuelle(a) {
    if (a.utm_source) {
      return a.utm_source + (a.utm_medium ? ' / ' + a.utm_medium : '');
    }
    if (a.click_typ === 'fbclid') return 'meta / paid';
    if (a.click_typ === 'gclid') return 'google / cpc';
    if (!a.referrer) return 'direkt';
    try {
      var host = new URL(a.referrer).hostname.replace(/^www\./, '');
      if (/google\./.test(host)) return 'google / organisch';
      if (/bing\./.test(host)) return 'bing / organisch';
      if (/facebook|instagram/.test(host)) return host + ' / social';
      return host + ' / verweis';
    } catch (e) { return 'verweis'; }
  }

  function fillAttributionFields(form) {
    var a = captureAttribution();
    var values = {
      utm_source: a.utm_source || '',
      utm_medium: a.utm_medium || '',
      utm_campaign: a.utm_campaign || '',
      utm_content: a.utm_content || '',
      utm_term: a.utm_term || '',
      click_id: a.click_id || '',
      quelle: attributionQuelle(a),
      landingpage: a.landingpage || '',
      referrer: a.referrer || '',
      erstkontakt: a.erstkontakt || '',
      geraet: (window.innerWidth < 760 ? 'mobil' : 'desktop')
    };
    Object.keys(values).forEach(function (name) {
      var field = form.querySelector('input[name="' + name + '"]');
      if (field) field.value = values[name];
    });
  }

  /* =========================================================
     Felder fuer die Conversions API (netlify/functions):
     Einwilligungsstatus sowie die Kennungen _fbp und _fbc.
     Ohne Marketing-Einwilligung bleiben fbp und fbc leer und der
     Server sendet nichts an Meta.
     ========================================================= */
  function readCookie(name) {
    try {
      var m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
      return m ? decodeURIComponent(m[1]) : '';
    } catch (e) { return ''; }
  }

  function fillMetaFields(form) {
    var ok = marketingErlaubt();
    var fbc = ok ? readCookie('_fbc') : '';
    if (ok && !fbc) {
      /* Kein _fbc-Cookie, aber die Person kam ueber eine Meta-Anzeige:
         fbc nach Metas Schema aus der Klick-Kennung bilden. */
      var a = captureAttribution();
      if (a.click_typ === 'fbclid' && a.click_id) {
        fbc = 'fb.1.' + (Date.parse(a.erstkontakt) || Date.now()) + '.' + a.click_id;
      }
    }
    var values = {
      marketing_consent: ok ? '1' : '0',
      fbp: ok ? readCookie('_fbp') : '',
      fbc: fbc
    };
    Object.keys(values).forEach(function (name) {
      var field = form.querySelector('input[name="' + name + '"]');
      if (field) field.value = values[name];
    });
  }

  /* =========================================================
     Event-ID fuer die Deduplizierung zwischen Pixel und
     Conversions API
     ========================================================= */
  function newEventId() {
    try {
      if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    } catch (e) {}
    return 'ev-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
  }
  function storeEventId(id) { try { sessionStorage.setItem('pr_event_id', id); } catch (e) {} }
  function takeEventId() {
    try {
      var id = sessionStorage.getItem('pr_event_id');
      if (id) sessionStorage.removeItem('pr_event_id');
      return id;
    } catch (e) { return null; }
  }

  /* =========================================================
     Meta-Pixel
     ========================================================= */
  var pixelLoaded = false;
  function loadPixel() {
    if (pixelLoaded || !marketingErlaubt()) return;
    pixelLoaded = true;

    !function (f, b, e, v, n, t, s) {
      if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments) };
      if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0';
      n.queue = []; t = b.createElement(e); t.async = !0;
      t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s)
    }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');

    fbq('init', PIXEL_ID);
    fbq('track', 'PageView');

    firePageEvents();
  }

  var pageEventsFired = false;
  function firePageEvents() {
    if (pageEventsFired || typeof fbq !== 'function') return;
    pageEventsFired = true;

    var path = location.pathname.toLowerCase();
    var lead = null;
    if (path.indexOf('danke-probetraining') > -1) {
      lead = { content_name: 'Probetraining', content_category: 'probetraining' };
    } else if (path.indexOf('danke-firmen') > -1) {
      lead = { content_name: 'Firmenanfrage', content_category: 'firmen' };
    }

    if (lead) {
      /* Lead nur nach einer echten Einsendung in diesem Tab und nur
         einmal: Neuladen oder Direktaufruf der Danke-Seite zaehlen nicht.
         Die ID ist dieselbe, die mit dem Formular an den Server geht. */
      var id = takeEventId();
      if (!id) return;
      lead.value = 0.00;
      lead.currency = 'EUR';
      fbq('track', 'Lead', lead, { eventID: id });
    } else if (path.indexOf('danke-bewerbung') > -1) {
      /* Bewerbungen sind bewusst KEIN Lead-Event: sie wuerden die Ad-Optimierung verfaelschen. */
      fbq('trackCustom', 'Bewerbung', { content_name: 'Blitzbewerbung' });
    }
  }

  function track(name, params) { if (marketingErlaubt() && typeof fbq === 'function') fbq('track', name, params || {}); }
  function trackCustom(name, params) { if (marketingErlaubt() && typeof fbq === 'function') fbq('trackCustom', name, params || {}); }

  /* =========================================================
     Interaktions-Events
     ========================================================= */
  var formStarted = false;
  function bindInteractionEvents() {
    document.addEventListener('click', function (e) {
      var a = e.target.closest ? e.target.closest('a[href]') : null;
      if (a) {
        var href = a.getAttribute('href') || '';
        if (href.indexOf('wa.me') > -1) {
          track('Contact', { method: 'whatsapp' });
        } else if (href.indexOf('tel:') === 0) {
          track('Contact', { method: 'phone' });
        }
      }
      var opt = e.target.closest ? e.target.closest('.mopt') : null;
      if (opt && !formStarted) {
        formStarted = true;
        trackCustom('FormularGestartet', { content_name: document.title });
      }
    }, true);

    /* Event-ID, Herkunft und Meta-Felder in die Formulare schreiben.
       Wichtig: Netlify entfernt beim Deploy das Attribut data-netlify aus dem
       ausgelieferten HTML. Deshalb erkennen wir die Formulare am versteckten
       Feld "form-name", das Netlify stehen laesst. */
    document.querySelectorAll('form').forEach(function (form) {
      if (!form.querySelector('input[name="form-name"]')) return;
      form.addEventListener('submit', function () {
        var field = form.querySelector('input[name="event_id"]');
        var id = newEventId();
        if (field) field.value = id;
        storeEventId(id);
        fillAttributionFields(form);
        fillMetaFields(form);
      }, true);
    });
  }

  /* =========================================================
     Instagram-Einbettungen: Zwei-Klick-Loesung
     Ohne Klick und ohne Einwilligung geht nichts an Meta.
     ========================================================= */
  var igScriptRequested = false;

  function igLoadScript(cb) {
    if (window.instgrm && window.instgrm.Embeds) { cb(); return; }
    if (igScriptRequested) {
      var wait = setInterval(function () {
        if (window.instgrm && window.instgrm.Embeds) { clearInterval(wait); cb(); }
      }, 120);
      setTimeout(function () { clearInterval(wait); }, 12000);
      return;
    }
    igScriptRequested = true;
    var s = document.createElement('script');
    s.id = 'igEmbedJs';
    s.async = true;
    s.src = 'https://www.instagram.com/embed.js';
    s.onload = cb;
    s.onerror = function () {
      document.querySelectorAll('.ig-ph.is-loading').forEach(function (ph) {
        ph.classList.remove('is-loading');
        var t = ph.querySelector('.ig-ph-title');
        if (t) t.textContent = 'Video konnte nicht geladen werden';
      });
    };
    document.body.appendChild(s);
  }

  function igActivate(box) {
    if (!box || box.getAttribute('data-ig-loaded') === '1') return;
    var url = box.getAttribute('data-ig-embed');
    if (!url) return;
    box.setAttribute('data-ig-loaded', '1');

    var ph = box.querySelector('.ig-ph');
    if (ph) {
      ph.classList.add('is-loading');
      var title = ph.querySelector('.ig-ph-title');
      if (title) title.textContent = 'Video wird geladen …';
    }

    igLoadScript(function () {
      var quote = document.createElement('blockquote');
      quote.className = 'instagram-media';
      quote.setAttribute('data-instgrm-permalink', url);
      quote.setAttribute('data-instgrm-version', '14');
      quote.setAttribute('style', 'margin:0;background:#000');
      if (ph) box.replaceChild(quote, ph);
      else box.insertBefore(quote, box.firstChild);
      if (window.instgrm && window.instgrm.Embeds) window.instgrm.Embeds.process();
    });
  }

  function igActivateAll() {
    document.querySelectorAll('[data-ig-embed]').forEach(igActivate);
  }

  function bindIgEmbeds() {
    var boxes = document.querySelectorAll('[data-ig-embed]');
    if (!boxes.length) return;

    boxes.forEach(function (box) {
      var ph = box.querySelector('.ig-ph');
      if (!ph) return;
      ph.addEventListener('click', function (e) {
        if (e.target.closest && e.target.closest('a')) return; /* Datenschutz-Link nicht abfangen */
        igActivate(box);
      });
      ph.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); igActivate(box); }
      });
    });

    document.querySelectorAll('.ig-allow-all').forEach(function (el) {
      el.addEventListener('click', function (e) {
        e.preventDefault();
        if (!marketingErlaubt()) { einstellungenOeffnen(); return; }
        igActivateAll();
      });
    });
  }

  /* =========================================================
     Widerrufs-Link im Footer
     ========================================================= */
  function addSettingsLink() {
    /* Netlify schreibt "datenschutz.html" beim Ausliefern zu "/datenschutz" um,
       deshalb alle Schreibweisen erkennen. */
    document.querySelectorAll('a[href]').forEach(function (a) {
      if (!/^\/?datenschutz(\.html)?$/.test(a.getAttribute('href') || '')) return;
      if (a.closest('.ig-ph')) return;
      if (a.parentNode.querySelector('.pc-settings-link')) return;
      var sep = document.createTextNode(' · ');
      var link = document.createElement('a');
      link.className = 'pc-settings-link';
      link.href = '#';
      link.textContent = 'Cookie-Einstellungen';
      link.addEventListener('click', function (e) {
        e.preventDefault();
        einstellungenOeffnen();
      });
      a.parentNode.insertBefore(link, a.nextSibling);
      a.parentNode.insertBefore(sep, link);
    });

    document.querySelectorAll('.pc-open-consent').forEach(function (el) {
      el.addEventListener('click', function (e) { e.preventDefault(); einstellungenOeffnen(); });
    });
  }

  /* =========================================================
     Start
     ========================================================= */
  function init() {
    /* Altes Einwilligungs-Cookie von Cookiebot aufraeumen, es wird nicht mehr gelesen */
    if (/(?:^|; )CookieConsent=/.test(document.cookie)) {
      var host = location.hostname.replace(/^www\./, '');
      ['', '; domain=' + host, '; domain=.' + host].forEach(function (d) {
        document.cookie = 'CookieConsent=; Max-Age=0; path=/' + d;
      });
    }
    captureAttribution();
    bindInteractionEvents();
    addSettingsLink();
    bindIgEmbeds();

    var c = readConsent();
    if (c === 'granted') {
      loadPixel();
      igActivateAll();
    } else if (c !== 'denied') {
      openBanner(false);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  /* Hilfen zum Testen in der Browser-Konsole */
  window.prConsentOpen = einstellungenOeffnen;
  window.prConsentReset = function () {
    try { localStorage.removeItem(CONSENT_KEY); } catch (e) {}
    memConsent = null;
    clearMetaCookies();
    location.reload();
  };
  window.prConsentStatus = function () {
    return {
      entscheidung: readConsent(),
      marketing: marketingErlaubt(),
      pixelGeladen: pixelLoaded
    };
  };
})();
