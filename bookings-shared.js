/* ═══════════════════════════════════════════════════════════════
   EventFlow Bookings — shared client (Supabase + auth helpers)
   ═══════════════════════════════════════════════════════════════ */

const SUPABASE_URL = 'https://uzojlcwsrbsqckycjlgm.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable__PO3lrDOGl_AaG4TaznEJA_P4Y5ouPU';

/* Status → color map (must stay in sync with bookings.css badges) */
const STATUS_COLORS = {
  lead:       { bg: '#94A3B8', fg: '#ffffff', label: 'Lead' },
  tentative:  { bg: '#EAB308', fg: '#1E293B', label: 'Tentative' },
  definite:   { bg: '#22C55E', fg: '#ffffff', label: 'Definite' },
  completed:  { bg: '#15616D', fg: '#ffffff', label: 'Completed' },
  cancelled:  { bg: '#EF4444', fg: '#ffffff', label: 'Cancelled' },
  turned_down: { bg: '#475569', fg: '#ffffff', label: 'Turned Down' }
};

const BEO_CATEGORIES = [
  { value: 'food',      label: 'Food' },
  { value: 'beverage',  label: 'Beverage' },
  { value: 'av',        label: 'A/V' },
  { value: 'staffing',  label: 'Staffing' },
  { value: 'rental',    label: 'Rental' },
  { value: 'fee',       label: 'Fee' },
  { value: 'other',     label: 'Other' }
];

/* ── Supabase client (loaded via CDN ESM in each page) ─────── */
let sb = null;
async function getSupabase() {
  if (sb) return sb;
  const mod = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm');
  sb = mod.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  return sb;
}

/* ── Auth ───────────────────────────────────────────────────── */
async function currentUser() {
  const s = await getSupabase();
  const { data } = await s.auth.getUser();
  return data.user || null;
}

async function signInWithGoogle() {
  const s = await getSupabase();
  await s.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: window.location.origin + window.location.pathname }
  });
}

// If the user signed in via Google Identity Services on another page
// (dashboard/campaigns/admin/settings), sessionStorage will have an
// ef_id_token. Hand that to Supabase so the user has a single sign-on
// experience across bookings + the GSI-based pages.
//
// This only works if the Supabase project has Google OAuth configured
// with the same client ID the GSI flow uses. If not, this is a no-op
// and the existing OAuth redirect flow still works as a fallback.
async function bootstrapSupabaseFromGSI() {
  const s = await getSupabase();
  const { data: { session } } = await s.auth.getSession();
  if (session) return true;

  const idToken = sessionStorage.getItem('ef_id_token');
  const exp = parseInt(sessionStorage.getItem('ef_id_token_exp') || '0', 10);
  if (!idToken || !exp || Date.now() > exp) return false;

  try {
    const { error } = await s.auth.signInWithIdToken({ provider: 'google', token: idToken });
    if (error) {
      console.warn('Supabase GSI bootstrap failed:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Supabase GSI bootstrap error:', err && err.message);
    return false;
  }
}

// LINK_SIGNIN_BRIDGE_V1 (2027-01-01): someone signed in to the dashboard with an emailed link has no Google
// sign-in to hand to Supabase. The link-signin function checks the link with the dashboard script and, when the
// address is on the Bookings access list, answers with a one-time code that is traded here for a session.
let linkSigninNote = '';
async function bootstrapSupabaseFromLink() {
  const s = await getSupabase();
  const { data: { session } } = await s.auth.getSession();
  if (session) return true;
  const ls = (window.EF_SHELL && EF_SHELL.linkSession) ? EF_SHELL.linkSession() : null;
  if (!ls || !ls.token) return false;
  try {
    const r = await fetch(SUPABASE_URL + '/functions/v1/link-signin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_ANON_KEY },
      body: JSON.stringify({ session_token: ls.token })
    });
    const d = await r.json();
    if (!d || !d.token_hash) {
      if (d && d.error === 'no_bookings_access') linkSigninNote = 'Your email sign-in does not include Bookings yet. Ask EventFlow to add your address, or sign in with Google.';
      else if (d && d.error === 'try_again') linkSigninNote = 'We could not sign you in just now. Please reload the page in a minute.';
      return false;
    }
    const { error } = await s.auth.verifyOtp({ token_hash: d.token_hash, type: 'magiclink' });
    if (error) { linkSigninNote = 'We could not sign you in just now. Please reload the page in a minute.'; return false; }
    return true;
  } catch (err) {
    return false;
  }
}

// Shows the sign-in screen even when the page's first-paint check hid it, with a note from the link sign-in if there is one.
function showLoginScreen() {
  Array.prototype.forEach.call(document.querySelectorAll('style'), function (st) {
    if (/#login-screen\s*\{\s*display:\s*none/.test(st.textContent || '')) st.remove();
  });
  const ls = document.getElementById('login-screen');
  if (ls) ls.style.display = 'flex';
  const sm = document.getElementById('session-msg');
  if (sm) sm.style.display = 'none';
  const er = document.getElementById('login-error');
  if (er && linkSigninNote && er.style.display !== 'block') { er.textContent = linkSigninNote; er.style.display = 'block'; }
}

async function signOut() {
  const s = await getSupabase();
  await s.auth.signOut();
  window.location.reload();
}

/* Loads the venues this user is allowed to see.
   Returns { venues: [...], activeVenue: {...} }.
   Active venue is chosen from ?venue=slug, else localStorage, else first. */
async function loadUserVenues() {
  const s = await getSupabase();
  const { data, error } = await s
    .from('venues')
    .select('id, slug, name, timezone, contact_email, default_tax_rate, default_service_charge, default_deposit_pct, cancellation_policy')
    .order('name');
  if (error) throw error;
  if (!data || !data.length) return { venues: [], activeVenue: null };

  const params = new URLSearchParams(window.location.search);
  const wanted = params.get('venue') || localStorage.getItem('ef_active_venue') || data[0].slug;
  const active = data.find(v => v.slug === wanted) || data[0];
  localStorage.setItem('ef_active_venue', active.slug);
  return { venues: data, activeVenue: active };
}

/* ── Common UI helpers ─────────────────────────────────────── */
// ESC_QUOTES_V1 (2026-11-28): also escapes " and ' so a value is safe inside an HTML attribute.
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function fmtMoney(n) {
  if (n == null || isNaN(n)) return '$0.00';
  return '$' + Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function fmtDate(d) {
  if (!d) return '';
  const dt = (d instanceof Date) ? d : new Date(d + 'T00:00:00');
  return dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}
function fmtDateShort(d) {
  if (!d) return '';
  const dt = (d instanceof Date) ? d : new Date(d + 'T00:00:00');
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
function fmtTime(t) {
  if (!t) return '';
  const [h, m] = t.split(':');
  const hr = parseInt(h, 10);
  const ampm = hr >= 12 ? 'pm' : 'am';
  const h12 = hr === 0 ? 12 : hr > 12 ? hr - 12 : hr;
  return `${h12}:${m}${ampm}`;
}
function statusBadge(status) {
  const c = STATUS_COLORS[status] || STATUS_COLORS.lead;
  return `<span class="status-badge" style="background:${c.bg};color:${c.fg}">${c.label}</span>`;
}

/* Compute booking totals from BEO items + rates. Pure — no side effects. */
function computeTotals({ items, taxRate, serviceChargeRate, depositPct }) {
  let subtotal = 0, taxableBase = 0, serviceBase = 0;
  for (const it of items || []) {
    const line = Number(it.quantity || 0) * Number(it.unit_price || 0);
    subtotal += line;
    if (it.taxable) taxableBase += line;
    if (it.service_chargeable) serviceBase += line;
  }
  const tax = +(taxableBase * Number(taxRate || 0)).toFixed(2);
  const service = +(serviceBase * Number(serviceChargeRate || 0)).toFixed(2);
  const total = +(subtotal + tax + service).toFixed(2);
  const deposit = +(total * Number(depositPct || 0)).toFixed(2);
  return { subtotal: +subtotal.toFixed(2), tax, service, total, deposit };
}

/* Sidebar nav — identical structure to dashboard for visual continuity */
function renderSidebar(activeKey, venueName, userEmail) {
  // Delegate to the shared shell when it is loaded (EF_SHELL, 2026-08-23) so
  // both clusters render the identical sidebar from one source. The legacy
  // markup below stays as a fallback for any page that does not load it.
  if (window.EF_SHELL && window.EF_SHELL.sidebarHtml) {
    return EF_SHELL.sidebarHtml(activeKey, { venueName: venueName, email: userEmail });
  }
  const signedIn = (sessionStorage.getItem('ef_user_email') || userEmail || '').toLowerCase();
  const isAdmin = !!(window.EF_ADMIN && EF_ADMIN.isAdmin(signedIn));
  const nav = [
    { key: 'dashboard',    href: '/dashboard',    label: 'Dashboard',    icon: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>' },
    { key: 'events',       href: '/events',       label: 'Events',       icon: '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>' },
    { key: 'bookings',    href: '/bookings',     label: 'Bookings',     icon: '<rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>' },
    { key: 'beo',          href: '/booking',      label: 'BEO',          icon: '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/><line x1="8" y1="11" x2="16" y2="11"/><line x1="8" y1="15" x2="14" y2="15"/>' },
    { key: 'venue',        href: '/venue',        label: 'Venue',        icon: '<path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 21v-6h6v6"/>' },
    { key: 'menus',        href: '/menus',        label: 'Menus',        icon: '<path d="M3 6h18M3 12h18M3 18h18"/>' },
    { key: 'campaigns',    href: '/campaigns',    label: 'Campaigns',    icon: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>' },
    { key: 'settings',     href: '/settings',     label: 'Settings',     icon: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>' },
    { key: 'notifications',href: '/notifications',label: 'Notifications',icon: '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/>' }
  ];
  if (isAdmin) {
    nav.push({ key: 'admin', href: '/admin', label: 'Admin Dashboard', icon: '<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>' });
  }
  return `
    <aside class="sidebar" id="sidebar">
      <div class="sidebar-brand">
        <span class="brand-logo">EventFlow</span>
        <span class="venue-name" id="venue-name">${esc(venueName || '')}</span>
      </div>
      <nav class="sidebar-nav">
        ${nav.map(n => `
          <a href="${n.href}" class="nav-item${n.key === activeKey ? ' active' : ''}">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${n.icon}</svg>
            <span>${n.label}</span>
          </a>
        `).join('')}
      </nav>
      <div class="sidebar-footer">
        <span class="user-email" id="user-email-sidebar">${esc(signedIn || userEmail || '')}</span>
        <button class="logout-btn" onclick="signOut()">Sign Out</button>
      </div>
    </aside>
    <div class="sidebar-overlay" id="sidebar-overlay" onclick="toggleSidebar()"></div>
  `;
}

function toggleSidebar() {
  document.getElementById('sidebar').classList.toggle('open');
  document.getElementById('sidebar-overlay').classList.toggle('active');
}

/* Make helpers global so HTML onclick handlers and inline scripts can use them */
window.getSupabase = getSupabase;
window.currentUser = currentUser;
window.signInWithGoogle = signInWithGoogle;
window.signOut = signOut;
window.bootstrapSupabaseFromGSI = bootstrapSupabaseFromGSI;
window.bootstrapSupabaseFromLink = bootstrapSupabaseFromLink;
window.showLoginScreen = showLoginScreen;
window.loadUserVenues = loadUserVenues;
window.esc = esc;
window.fmtMoney = fmtMoney;
window.fmtDate = fmtDate;
window.fmtDateShort = fmtDateShort;
window.fmtTime = fmtTime;
window.statusBadge = statusBadge;
window.computeTotals = computeTotals;
window.renderSidebar = renderSidebar;
window.toggleSidebar = toggleSidebar;
window.STATUS_COLORS = STATUS_COLORS;
window.BEO_CATEGORIES = BEO_CATEGORIES;
