// demo-modal.js — EventFlow "Book a Demo" modal.
// Usage: include <script src="/assets/demo-modal.js" defer></script> on any page
// and give any trigger element the attribute  data-demo-trigger  (e.g. an <a> or <button>).
// Submits JSON to the n8n webhook; n8n sends an email to mitchwilson@eventflowsales.com
// and posts to #eventflow-ops Slack.

(function () {
  'use strict';

  var WEBHOOK_URL = 'https://tibbling.app.n8n.cloud/webhook/demo-request';

  var STYLES = [
    '.ef-demo-backdrop{position:fixed;inset:0;background:rgba(0,10,20,0.72);backdrop-filter:blur(4px);display:none;align-items:center;justify-content:center;z-index:9999;padding:16px;}',
    '.ef-demo-backdrop.open{display:flex;animation:efFadeIn .18s ease-out;}',
    '@keyframes efFadeIn{from{opacity:0}to{opacity:1}}',
    '.ef-demo-modal{background:#001e30;color:#ffecd1;border:1px solid #1a3d54;border-radius:16px;box-shadow:0 20px 60px rgba(0,0,0,0.6);width:100%;max-width:520px;max-height:92vh;overflow-y:auto;padding:32px;font-family:Inter,-apple-system,BlinkMacSystemFont,sans-serif;}',
    '.ef-demo-modal h2{font-size:1.5rem;font-weight:700;margin:0 0 6px;color:#ffecd1;}',
    '.ef-demo-modal p.sub{font-size:.95rem;color:#c5d8e2;margin-bottom:22px;}',
    '.ef-demo-modal label{display:block;font-size:.82rem;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:#8faab8;margin:14px 0 6px;}',
    '.ef-demo-modal input,.ef-demo-modal select,.ef-demo-modal textarea{width:100%;padding:11px 13px;border-radius:8px;border:1px solid #1a3d54;background:#001524;color:#ffecd1;font-size:.95rem;font-family:inherit;}',
    '.ef-demo-modal input:focus,.ef-demo-modal select:focus,.ef-demo-modal textarea:focus{outline:none;border-color:#ff7d00;box-shadow:0 0 0 3px rgba(255,125,0,.18);}',
    '.ef-demo-modal textarea{resize:vertical;min-height:80px;}',
    '.ef-demo-modal .row{display:grid;grid-template-columns:1fr 1fr;gap:14px;}',
    '@media (max-width:480px){.ef-demo-modal .row{grid-template-columns:1fr;}.ef-demo-modal{padding:22px;}}',
    '.ef-demo-modal .actions{margin-top:22px;display:flex;gap:10px;justify-content:flex-end;}',
    '.ef-demo-btn{padding:12px 22px;border-radius:10px;border:0;font-weight:600;font-size:.95rem;cursor:pointer;font-family:inherit;transition:transform .08s ease,box-shadow .12s ease;}',
    '.ef-demo-btn:active{transform:translateY(1px);}',
    '.ef-demo-btn.primary{background:#ff7d00;color:#001524;}',
    '.ef-demo-btn.primary:hover{background:#ff9b3d;box-shadow:0 6px 18px rgba(255,125,0,.3);}',
    '.ef-demo-btn.primary[disabled]{opacity:.6;cursor:wait;}',
    '.ef-demo-btn.ghost{background:transparent;color:#c5d8e2;border:1px solid #1a3d54;}',
    '.ef-demo-btn.ghost:hover{color:#ffecd1;border-color:#3a6070;}',
    '.ef-demo-close{position:absolute;top:14px;right:14px;background:none;border:0;color:#8faab8;font-size:1.5rem;cursor:pointer;line-height:1;padding:6px 10px;}',
    '.ef-demo-close:hover{color:#ffecd1;}',
    '.ef-demo-wrap{position:relative;}',
    '.ef-demo-error{background:rgba(120,41,15,.35);border:1px solid #78290f;color:#ffecd1;padding:10px 12px;border-radius:8px;margin-bottom:12px;font-size:.9rem;display:none;}',
    '.ef-demo-error.show{display:block;}',
    '.ef-demo-success{text-align:center;padding:18px 4px;}',
    '.ef-demo-success h3{color:#ff9b3d;margin-bottom:10px;font-size:1.25rem;}',
    '.ef-demo-success p{color:#c5d8e2;font-size:.95rem;}',
    // DEMO_TEXT_CONSENT_V1: the optional "Text me" box (Twilio rules: unticked, optional, beside the phone field).
    '.ef-demo-modal label.ef-demo-consent{display:flex;gap:10px;align-items:flex-start;text-transform:none;letter-spacing:0;font-weight:400;font-size:.85rem;line-height:1.45;color:#c5d8e2;margin:10px 0 4px;cursor:pointer;}',
    '.ef-demo-modal .ef-demo-consent input{width:20px;height:20px;flex:none;margin:2px 0 0;padding:0;accent-color:#ff7d00;}',
    '.ef-demo-modal .ef-demo-consent b{color:#ffecd1;}',
    '.ef-demo-modal .ef-demo-consent a{color:#ff9b3d;text-decoration:underline;}',
    '.ef-demo-modal.ef-demo-inline{max-width:640px;max-height:none;overflow:visible;margin:0 auto;box-shadow:none;}'
  ].join('');

  // DEMO_TEXT_CONSENT_V1: the exact words beside the box, also sent with the request as the consent record.
  var CONSENT_WORDING = 'Text me about my demo request. I agree to receive text messages from EventFlow Sales LLC about my demo request at the mobile number above. Up to 10 messages per request. Message and data rates may apply. Reply HELP for help or STOP to opt out at any time. Consent is not required to request a demo. See our Privacy Policy and Terms.';

  var FORM_HTML =
    '<div class="ef-demo-wrap">' +
      '<button class="ef-demo-close" aria-label="Close">&times;</button>' +
      '<div class="ef-demo-body">' +
        '<h2>Book a demo</h2>' +
        '<p class="sub">Tell us a bit about your venue and we\'ll be in touch within one business day.</p>' +
        '<div class="ef-demo-error" role="alert"></div>' +
        '<form novalidate>' +
          '<div class="row">' +
            '<div><label for="efd-name">Your name *</label>' +
              '<input id="efd-name" name="name" required maxlength="120" autocomplete="name"></div>' +
            '<div><label for="efd-email">Work email *</label>' +
              '<input id="efd-email" name="email" type="email" required maxlength="200" autocomplete="email"></div>' +
          '</div>' +
          '<div class="row">' +
            '<div><label for="efd-company">Venue / company</label>' +
              '<input id="efd-company" name="company" maxlength="200" autocomplete="organization"></div>' +
            '<div><label for="efd-venue-type">Venue type</label>' +
              '<select id="efd-venue-type" name="venue_type">' +
                '<option value="">Select…</option>' +
                '<option>Restaurant</option>' +
                '<option>Hotel</option>' +
                '<option>Event space</option>' +
                '<option>Winery / brewery</option>' +
                '<option>Other</option>' +
              '</select></div>' +
          '</div>' +
          '<label for="efd-phone">Mobile phone (optional)</label>' +
          '<input id="efd-phone" name="phone" type="tel" inputmode="tel" maxlength="25" autocomplete="tel">' +
          '<label class="ef-demo-consent" for="efd-text-consent">' +
            '<input id="efd-text-consent" name="text_consent" type="checkbox">' +
            '<span><b>Text me about my demo request.</b> I agree to receive text messages from EventFlow Sales LLC about my demo request at the mobile number above. Up to 10 messages per request. Message and data rates may apply. Reply HELP for help or STOP to opt out at any time. Consent is not required to request a demo. See our <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a> and <a href="/terms" target="_blank" rel="noopener">Terms</a>.</span>' +
          '</label>' +
          '<label for="efd-notes">Anything we should know? (optional)</label>' +
          '<textarea id="efd-notes" name="notes" maxlength="2000" placeholder="Tell us about your private-events volume, current tools, etc."></textarea>' +
          // DEMO_FORM_LIMITS_V1: a box people never see. Form robots fill it in, and EventFlow then ignores the request.
          '<div style="position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden" aria-hidden="true">' +
            '<input name="ef_confirm" type="text" tabindex="-1" autocomplete="off"></div>' +
          '<div class="actions">' +
            '<button type="button" class="ef-demo-btn ghost" data-demo-cancel>Cancel</button>' +
            '<button type="submit" class="ef-demo-btn primary">Request demo</button>' +
          '</div>' +
        '</form>' +
      '</div>' +
      '<div class="ef-demo-success" style="display:none">' +
        '<h3>Thanks, we\'ll be in touch soon.</h3>' +
        '<p>We\'ve got your request and will follow up within one business day.</p>' +
        '<div class="actions" style="justify-content:center">' +
          '<button type="button" class="ef-demo-btn primary" data-demo-close-success>Close</button>' +
        '</div>' +
      '</div>' +
    '</div>';

  // One form can be on the page twice: the pop-up, and (on /demo-request) an inline copy. Each keeps its own parts.
  var backdrop, modal, form, errorBox, bodyEl, successEl, modalCtx, inlineCtx;

  function partsOf(root) {
    return {
      root: root,
      form: root.querySelector('form'),
      errorBox: root.querySelector('.ef-demo-error'),
      bodyEl: root.querySelector('.ef-demo-body'),
      successEl: root.querySelector('.ef-demo-success')
    };
  }

  // DEMO_TEXT_CONSENT_V1: inline mode. A page with <div id="efd-inline"></div> shows the form right there, with no
  // pop-up, no Cancel and no close button (this is the public opt-in page Twilio reviewers open).
  function mountInline() {
    var host = document.getElementById('efd-inline');
    if (!host || inlineCtx) return;
    injectStyles();
    var box = document.createElement('div');
    box.className = 'ef-demo-modal ef-demo-inline';
    box.innerHTML = FORM_HTML;
    ['.ef-demo-close', '[data-demo-cancel]', '[data-demo-close-success]'].forEach(function (sel) {
      var el = box.querySelector(sel);
      if (el && el.parentNode) el.parentNode.removeChild(el);
    });
    var h = box.querySelector('.ef-demo-body h2');
    if (h && h.parentNode) h.parentNode.removeChild(h);
    host.appendChild(box);
    inlineCtx = partsOf(box);
    inlineCtx.form.addEventListener('submit', function (e) { onSubmit(e, inlineCtx); });
  }

  function injectStyles() {
    if (document.getElementById('ef-demo-styles')) return;
    var style = document.createElement('style');
    style.id = 'ef-demo-styles';
    style.textContent = STYLES;
    document.head.appendChild(style);
  }

  function buildModal() {
    if (backdrop) return;
    injectStyles();
    backdrop = document.createElement('div');
    backdrop.className = 'ef-demo-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', 'Book a demo');

    modal = document.createElement('div');
    modal.className = 'ef-demo-modal';
    modal.innerHTML = FORM_HTML;
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);

    modalCtx = partsOf(modal);
    form = modalCtx.form;
    errorBox = modalCtx.errorBox;
    bodyEl = modalCtx.bodyEl;
    successEl = modalCtx.successEl;

    modal.querySelector('.ef-demo-close').addEventListener('click', close);
    modal.querySelector('[data-demo-cancel]').addEventListener('click', close);
    modal.querySelector('[data-demo-close-success]').addEventListener('click', close);
    backdrop.addEventListener('click', function (e) { if (e.target === backdrop) close(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && backdrop.classList.contains('open')) close();
    });

    form.addEventListener('submit', function (e) { onSubmit(e, modalCtx); });
  }

  // DEMO_TRACKING_V1: tell Google Analytics when the demo form opens and when a request is sent, so visits from
  // a page, post or search can be tied to demo requests. Never sends what the visitor typed (no name, email,
  // company or notes). Does nothing if Google Analytics is blocked or missing.
  function track(name, params) {
    try {
      if (typeof window.gtag === 'function') window.gtag('event', name, params || {});
    } catch (_) {}
  }

  var openedFrom = '';

  function open(trigger) {
    openedFrom = '';
    try {
      if (trigger && trigger.nodeType === 1) openedFrom = (trigger.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    } catch (_) {}
    track('demo_open', { button_text: openedFrom, source_page: location.pathname });
    buildModal();
    errorBox.classList.remove('show');
    bodyEl.style.display = '';
    successEl.style.display = 'none';
    form.reset();
    backdrop.classList.add('open');
    setTimeout(function () {
      var nameField = modal.querySelector('#efd-name');
      if (nameField) nameField.focus();
    }, 50);
  }

  function close() {
    if (backdrop) backdrop.classList.remove('open');
  }

  function showError(ctx, msg) {
    ctx.errorBox.textContent = msg;
    ctx.errorBox.classList.add('show');
  }

  // SOCIAL_PAGE_V1: remember the first EventFlow page of this visit and the site the visitor came from (its host
  // only, never a full address), so a demo request can be counted as "from social" even when the visitor looked at
  // other pages first. Kept for this browser tab only. Storage can be blocked; then both are simply blank.
  var visit = { landing: '', referrer: '' };
  try {
    var saved = sessionStorage.getItem('ef_visit');
    if (saved) visit = JSON.parse(saved) || visit;
    else {
      var refHost = '';
      try { if (document.referrer) refHost = new URL(document.referrer).hostname; } catch (_) {}
      if (refHost === location.hostname) refHost = '';
      visit = { landing: location.pathname, referrer: refHost };
      sessionStorage.setItem('ef_visit', JSON.stringify(visit));
    }
  } catch (_) {
    visit = { landing: location.pathname, referrer: '' };
  }

  function onSubmit(e, ctx) {
    e.preventDefault();
    var form = ctx.form, bodyEl = ctx.bodyEl, successEl = ctx.successEl;
    var showError = function (msg) { ctx.errorBox.textContent = msg; ctx.errorBox.classList.add('show'); };
    ctx.errorBox.classList.remove('show');

    // DEMO_TEXT_CONSENT_V1: phone and the "Text me" box. The box is optional; ticked means a valid mobile number
    // is needed. The exact words beside it go with the request as the consent record.
    var phone = form.phone ? form.phone.value.trim() : '';
    var consent = !!(form.text_consent && form.text_consent.checked);
    var digits = phone.replace(/\D/g, '');

    var data = {
      name: form.name.value.trim(),
      email: form.email.value.trim(),
      company: form.company.value.trim(),
      venue_type: form.venue_type.value,
      notes: form.notes.value.trim(),
      phone: phone,
      text_consent: consent,
      text_consent_wording: consent ? CONSENT_WORDING : '',
      website: form.ef_confirm ? form.ef_confirm.value : '',
      source_page: location.pathname + location.search,
      landing_page: String((visit && visit.landing) || ''),
      referrer_host: String((visit && visit.referrer) || '')
    };

    if (!data.name) { showError('Please enter your name.'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) { showError('Please enter a valid email.'); return; }
    if (consent && !phone) { showError('Please enter your mobile number to get texts, or untick the box.'); return; }
    if (phone && (digits.length < 10 || digits.length > 15 || /[^0-9+().\-\s]/.test(phone))) { showError('Please check your mobile number.'); return; }

    var btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = 'Sending…';

    fetch(WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    }).then(function (res) {
      if (res.status === 429) throw new Error('we are getting a lot of requests right now');
      if (!res.ok) throw new Error('Request failed (' + res.status + ')');
      bodyEl.style.display = 'none';
      successEl.style.display = '';
      track('generate_lead', {
        lead_source: 'demo_form',
        button_text: openedFrom,
        source_page: location.pathname,
        landing_page: data.landing_page,
        referrer_host: data.referrer_host,
        venue_type: data.venue_type
      });
    }).catch(function (err) {
      track('demo_error', { source_page: location.pathname });
      showError('Something went wrong. Please email sales@eventflowsales.com directly. (' + err.message + ')');
    }).finally(function () {
      btn.disabled = false;
      btn.textContent = 'Request demo';
    });
  }

  // Delegate clicks on any element (or its descendants) with data-demo-trigger.
  // On a page with the inline form, a "Book a demo" button scrolls to it instead of opening a second copy.
  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-demo-trigger]');
    if (!t) return;
    e.preventDefault();
    if (inlineCtx) {
      inlineCtx.root.scrollIntoView({ behavior: 'smooth', block: 'start' });
      var nf = inlineCtx.root.querySelector('#efd-name');
      if (nf) setTimeout(function () { nf.focus({ preventScroll: true }); }, 300);
      return;
    }
    open(t);
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountInline);
  else mountInline();

  // Expose a tiny global for ad-hoc buttons too.
  window.EventFlowDemo = { open: open, close: close };
})();
