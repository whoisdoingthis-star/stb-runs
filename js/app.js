import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config.js';
import { LocalStore, SupabaseStore, statusFrom, uuid, deviceLabel } from './store.js';
import { COURSES, TASKS } from './training.js';
import { syncTraining, cachedTraining } from './training-sync.js';
// The site's own address (the app's folder), so Stan's School and Sandbox Stan links work from the app and from inside the sandbox.
const SITE = new URL('../', import.meta.url);
import { Geo } from './geo.js';
import { applySequence, moveKeys, mergeOrder } from './sequence.js';
import { USUAL, PLAN, pickLabel, pickWords, setShared, setPick, clearPick, waitingForKept, fillKept } from './orderpick.js';
import { layoutFor, arrange } from './village.js';
import { isRetailPub, basePub } from './parser.js';
import { sha256Hex, runComplete, rebundle, keptTicks, deadlineFinishedAt } from './rows.js';
import { Guide, parseOrs, stopNotes, showDistance } from './assistant.js';
import { playSplash, soundOn, setSound, chimes } from './splash.js';
import { findStrays, findSwaps, findTwins } from './strays.js';
import { createStanWalk, walkOn, setWalk } from './stanwalk.js';
import { slimLine, slimText, scrolledAway, slimHeaderPref, setSlimHeader, FOLD_AFTER_MS } from './runhead.js';
import { playSfx, unlockSfx, sfxOn, setSfx, nextTickStep, canDuck, musicMode, setMusicMode, holdMusic } from './sfx.js';
import { stan, stanState, stanTalk, stanOn, setStan, stanSays, stanScene, stbLogo } from './stan.js';
import { stanVoice, voicePref, setVoicePref, voiceDownloaded } from './stanvoice.js';
import { stanReply, STAN_HELLO } from './stanchat.js';
import { avatar, setKnown, knownAvatars, ICONS as AVATAR_ICONS, photoToDataUrl } from './avatars.js';
import { readExif, photoProof } from './exif.js';
import { photosForAddress, photoCaption, photoFileName } from './photoview.js';
import { cleanNotice, expiryFor, unreadFor, boardFor, seenBy, NOTICE_DAYS } from './notices.js';
import { stanLine, STAN_LINES } from './stanlines.js';
import { deadlineFor } from './watch.js';
import { isSpecialRoute, isMagazine, specialName, magazinesOn, makeLateItem, nextSpecialRoute, describeLate, LATE_REASONS, MISS_ACTIONS, partDelivery } from './late.js';
import { runMapData, crewPicture } from './runmap.js';
import { DUTY_LABEL, currentDuty, shiftStart, clock, MotionWatch, distanceM, estimateFinish, autoOffAt, shiftCrews } from './shifts.js';

// ---------------------------------------------------------------- helpers

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
const $app = () => document.getElementById('app');
const mount = (...nodes) => { const a = $app(); a.replaceChildren(...nodes); };

// "Big & clear" view: much bigger text and tiles, one address per row, stronger
// contrast. Remembered per phone; on by default for Mum's login.
const BIG_KEY = 'stb-big';
function bigOn() {
  let v = null;
  try { v = localStorage.getItem(BIG_KEY); } catch { /* private mode */ }
  if (v != null) return v === '1';
  return /moana|mum/i.test(app.me?.name || '');
}
function applyBig() { document.documentElement.classList.toggle('big', bigOn()); }

// Colours: Night is the default (runs start in the dark; Zaph's call, 8 Nov 2026),
// Day, or Auto (night from 7pm to 7am NZ time). Remembered per phone.
const pref = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const setPref = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
const THEMES = [['night', 'Night'], ['day', 'Day'], ['auto', 'Auto']];
function themeIsDark() {
  const t = pref('stb-theme', 'night');
  if (t === 'day') return false;
  if (t === 'auto') {
    const hr = Number(new Intl.DateTimeFormat('en-NZ', { timeZone: 'Pacific/Auckland', hour: 'numeric', hourCycle: 'h23' }).format(new Date()));
    return hr >= 19 || hr < 7;
  }
  return true;
}
function applyTheme() {
  const dark = themeIsDark();
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0e0f11' : '#2f3337');
}
setInterval(applyTheme, 60000);
// Tiles two across (read left to right, then down) or one per row. Big text is always one per row.
const layoutIsList = () => bigOn() || pref('stb-layout', 'grid') === 'list';

// A panel that slides up from the bottom, used for menus and settings.
let toastTimer;
function openSheet(title, ...content) {
  clearTimeout(toastTimer); { const t = document.getElementById('toast'); if (t) t.hidden = true; }
  const close = () => { panel.remove(); document.removeEventListener('keydown', esc); };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  const panel = h('div', { class: 'sheet-backdrop', onclick: (e) => { if (e.target === panel) close(); } },
    h('div', { class: 'sheet', role: 'dialog', 'aria-label': title },
      h('div', { class: 'sheet-head' }, h('h2', null, title), h('button', { class: 'icon-btn', 'aria-label': 'Close', onclick: () => close() }, '✕')),
      ...content.map((c) => (typeof c === 'function' ? c(close) : c))));
  document.addEventListener('keydown', esc);
  document.body.append(panel);
  return close;
}
// One row of choices in a sheet, e.g. Colours: Night | Day | Auto.
function choiceRow(label, options, current, onPick) {
  const row = h('div', { class: 'choice-row' }, h('span', { class: 'choice-label' }, label));
  const seg = h('div', { class: 'seg' });
  const draw = (cur) => seg.replaceChildren(...options.map(([v, t]) => h('button', { 'aria-pressed': String(v === cur), onclick: () => { onPick(v); draw(v); } }, t)));
  draw(current);
  row.append(seg);
  return row;
}
// Line icons drawn the same on every phone (emoji look different on iPhone and Android).
const ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  warn: '<path d="M12 4l9 16H3z"/><path d="M12 10v4"/><path d="M12 17v.5"/>',
  undo: '<path d="M9 7L4 12l5 5"/><path d="M4 12h10a5 5 0 0 1 0 10h-2"/>',
  nav: '<path d="M12 2l7 19-7-4-7 4z"/>',
};
const icon = (name) => { const el = h('span', { class: 'ic', 'aria-hidden': 'true' }); el.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`; return el; };
const menuItem = (label, fn, opts = {}) => h('button', { class: `menu-item ${opts.danger ? 'danger' : ''}`, onclick: fn }, h('span', null, label), opts.hint ? h('small', null, opts.hint) : null);

// House numbers as the driver says them: "2C/ 12" -> 12, Unit 2C; "Suite 1/ 87" -> 87, Suite 1.
function fmtNumber(n) {
  const m = /^(.+?)\/\s*(.+)$/.exec(String(n || '').trim());
  if (!m) return { main: n, sub: '' };
  const pre = m[1].trim();
  const sub = /^(suite|level|shop|unit|flat|apt|apartment|room|villa|lot)\b/i.test(pre) ? pre.replace(/^\w/, (c) => c.toUpperCase()) : `Unit ${pre}`;
  return { main: m[2].trim(), sub };
}
const addrText = (l) => { const f = fmtNumber(l.number); return `${f.main} ${titleCase(l.street)}${f.sub ? ` (${f.sub})` : ''}`; };
function toggleBig() {
  const next = !bigOn();
  try { localStorage.setItem(BIG_KEY, next ? '1' : '0'); } catch { /* ignore */ }
  applyBig();
  return next;
}

function toast(msg, action, opts = {}) {
  const t = document.getElementById('toast');
  const actions = (Array.isArray(action) ? action : [action]).filter(Boolean);
  t.replaceChildren(...(opts.stan && stanOn() ? [stan({ pose: opts.stan, size: 30 })] : []), h('span', null, msg), ...actions.map((a) => h('button', { onclick: () => { t.hidden = true; a.fn(); } }, a.label)));
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, actions.length ? 6000 : 3500);
}

const fmtDate = (iso, long) => new Date(`${iso}T12:00:00`).toLocaleDateString('en-NZ',
  long ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' } : { weekday: 'short', day: 'numeric', month: 'short' });
const fmtTime = (iso) => new Date(iso).toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' });
const shortRoute = (route) => (isSpecialRoute(route) ? specialName(route) : route.replace(/^[A-Z]+0?/, 'Run '));
// Colour scheme (Mike, 8 Nov):
//   NZH                      plain (outlined chip)
//   retail (NZHR, SSTR…)     blue chip, light blue tile: a shop drop with a docket
//   any other publication    yellow/orange chip, light yellow tile
//   several publications     darker orange chips, light orange tile
// No greens anywhere: green means delivered.
const COLORS = {
  retail: ['#2563eb', '#fff'],
  other: ['#f59e0b', '#1c1300'],
  multi: ['#c2410c', '#fff'],
};
function pubColor(p, kind) {
  if (p === 'NZH') return null;
  if (isRetailPub(p)) return COLORS.retail;
  return kind === 'multi' ? COLORS.multi : COLORS.other;
}
// What kind of drop an address is, for the tile's colour.
function tileKind(parts) {
  if (parts.some((pt) => isRetailPub(pt.pub))) return 'retail';
  if (new Set(parts.map((pt) => basePub(pt.pub))).size > 1) return 'multi';
  if (parts.some((pt) => pt.pub !== 'NZH')) return 'other';
  return null;
}
const partsOf = (l) => (Array.isArray(l.parts) && l.parts.length ? l.parts : [{ pub: l.pub, qty: l.qty }]);
const FLAG_LABEL = { unrouted: 'Not routed', start: 'New', complaint: 'Complaint', stop: 'STOP', resume: 'Restart', weekday: 'Check day', combined: 'Combined', late: 'Late mag' };

const runLink = (ids) => `${location.origin}${location.pathname}#/r/${ids.join('+')}`;
async function shareRuns(ids, label) {
  const url = runLink(ids);
  const text = `${label}: tap to open the run`;
  if (navigator.share) {
    try { await navigator.share({ title: label, text, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  location.href = `sms:?&body=${encodeURIComponent(`${text} ${url}`)}`;
}

// ---------------------------------------------------------------- app state

const app = { store: null, me: null, cleanup: null, pendingLoad: null };

async function boot() {
  // Opening animation: every time the app is opened, and every time it is brought back to the
  // front after a few seconds away (Mike, 10 Nov 2026; decision 0018). It plays over the top
  // while the app loads underneath. Never while a run is on screen: a driver coming back from
  // Maps or the camera must be able to tick straight away.
  const onRun = () => location.hash.startsWith('#/r/');
  if (!onRun()) openingNow();
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt >= 3000 && !onRun()) openingNow();
    hiddenAt = 0;
  });
  // Sandbox Stan (decision 0065): the same app, in demo mode with practice runs, whatever config.js says.
  if (SUPABASE_URL && SUPABASE_ANON_KEY && !globalThis.__stbSandbox) {
    const { createClient } = await import('../vendor/supabase.mjs');
    app.store = new SupabaseStore(createClient, SUPABASE_URL, SUPABASE_ANON_KEY);
  } else {
    app.store = new LocalStore();
  }
  await app.store.init();
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !globalThis.__stbSandbox) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').then((reg) => reg.update()).catch(() => {});
    // A new version took over: reload straight away on the Runs list, or offer it mid-run.
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloaded) return;
      reloaded = true;
      if (!location.hash.startsWith('#/r/')) location.reload();
      else toast('A new version of the app is ready.', { label: 'Reload', fn: () => location.reload() });
    });
  }
  window.addEventListener('hashchange', route);
  await route();
}

async function route() {
  if (app.cleanup) { app.cleanup(); app.cleanup = null; }
  applyBig();
  applyTheme();
  clearTimeout(toastTimer); document.getElementById('toast').hidden = true; // a message never follows you to another screen
  window.scrollTo(0, 0);
  try {
    app.me = await app.store.session();
    if (app.me) { // people's icons: the saved copy straight away, then fresh ones
      try { setKnown(JSON.parse(localStorage.getItem('stb.avatars') || '{}')); } catch { /* none yet */ }
      app.store.loadAvatars().then(setKnown).catch(() => {});
      // Stan's School (decision 0065): this person's training, sent and fetched in the background; the last known copy until then.
      if (app.store.mode === 'shared' && !app.trainingSync) { app.training = cachedTraining(); app.trainingSync = syncTraining(app.store.sb).then((t) => { if (t) app.training = t; return t; }).catch(() => null); }
      // Ping (decision 0026): Dispatch asks where I am. Answer once, only while on duty, and always say so here.
      if (!app.pingOff) app.pingOff = app.store.onPing(app.me.name, async (p) => {
        if (!p || p.state !== 'asked' || Date.now() - Date.parse(p.asked_at) > 90000) return;
        const who = p.asked_by || 'Dispatch';
        if (!onDuty()) { await app.store.answerPing(p.id, { state: 'off_duty' }); toast(`${who} pinged you. You\u2019re off duty, so nothing was shared.`, null, { stan: 'idle' }); return; }
        const f = await quietFix();
        await app.store.answerPing(p.id, f ? { state: 'answered', lat: f.lat, lng: f.lng, accuracy_m: f.acc } : { state: 'no_gps' });
        toast(f ? `${who} checked where you are.` : `${who} pinged you, but the phone couldn\u2019t find its position.`, null, { stan: 'wave' });
      });
    }
  } catch (e) {
    await app.store.signOut();
    return viewLogin(e.message);
  }
  if (!app.me) return viewLogin();
  const hash = location.hash.replace(/^#/, '');
  if (!hash && app.me.role === 'dispatcher' && window.innerWidth >= 1000) { location.replace('#/dispatch'); return; }
  const m = /^\/r\/([A-Za-z0-9+]+)/.exec(hash);
  if (m) return viewRun(m[1].split('+').filter(Boolean));
  if (hash === '/load' && app.pendingLoad) return viewLoad();
  const dz = /^\/dispatch(?:\/(\w+))?/.exec(hash);
  if (dz) {
    // Upload from the dashboard: same checks as the app's upload screen.
    const pickSheets = () => {
      const input = h('input', { type: 'file', accept: 'application/pdf,.pdf', multiple: true, class: 'file-input' });
      input.addEventListener('change', () => { if (input.files.length) loadFiles([...input.files]); input.remove(); });
      document.body.append(input); input.click();
    };
    return import('./dispatch.js').then((m) => m.viewDispatch({ app, h, mount, toast, titleCase, shortRoute, paperSummary, openRefetch, pickSheets, fmtStamp, fmtDate, changeSummary, openSheet }, dz[1] || 'overview'));
  }
  return viewHome();
}

// ---------------------------------------------------------------- login

function viewLogin(error) {
  const email = h('input', { type: 'email', autocomplete: 'username', required: true, inputmode: 'email' });
  const pw = h('input', { type: 'password', autocomplete: 'current-password', required: true });
  const msg = h('div', { class: error ? 'banner bad' : '', hidden: !error }, error || '');
  const btn = h('button', { class: 'btn primary big', type: 'submit' }, 'Sign in');
  const form = h('form', {
    onsubmit: async (ev) => {
      ev.preventDefault();
      btn.disabled = true; btn.textContent = 'Signing in…';
      try { await app.store.signIn(email.value.trim(), pw.value); openingNow(); await route(); } catch (e) {
        msg.hidden = false; msg.className = 'banner bad'; msg.textContent = e.message;
        btn.disabled = false; btn.textContent = 'Sign in';
      }
    },
  },
  h('label', { class: 'field' }, h('span', null, 'Email'), email),
  h('label', { class: 'field' }, h('span', null, 'Password'), pw),
  msg, btn);
  mount(h('div', { class: 'login' }, stbLogo({ height: 84, outline: !document.documentElement.classList.contains('dark') }), h('h1', null, 'Runs'), form,
    h('p', { class: 'muted small' }, 'You stay signed in on this phone. On iPhone, sign in once in Safari as well if you open runs from text links.')));
}

// ---------------------------------------------------------------- home

// ---------------------------------------------------------------- home: Today
// The driver's home: today's and upcoming runs as big cards. Everything else
// (getting sheets, uploads, text size, colours, password) is in Settings (⚙).
const nzToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Auckland' }).format(new Date());
function dayName(iso) {
  const t = nzToday();
  const tomorrow = new Date(Date.parse(`${t}T12:00:00Z`) + 864e5).toISOString().slice(0, 10);
  return iso === t ? `Today · ${fmtDate(iso)}` : iso === tomorrow ? `Tomorrow · ${fmtDate(iso)}` : fmtDate(iso);
}

// ---- Stan's own voice (decision 0023) ------------------------------------
const wantStanVoice = () => stanOn() && voicePref() === 'stan' && typeof Worker !== 'undefined' && !!(window.AudioContext || window.webkitAudioContext);
/** On Wi-Fi (as far as the phone will say)? Only Android tells us; iPhones don't, so there we ask first. */
const onWifi = () => { const c = navigator.connection; return !!c && c.type === 'wifi' && !c.saveData; };
/**
 * When the app opens: load Stan's voice in the background so it's ready before the first stop.
 * Already on this phone -> just load it (no data used). Not yet -> download by itself on Wi-Fi,
 * otherwise offer it once a day (it's about 100 MB).
 */
async function loadStanVoice({ ask = true } = {}) {
  if (!wantStanVoice()) return;
  const v = stanVoice();
  if (v.state === 'ready' || v.state === 'loading') return;
  const have = await voiceDownloaded();
  if (have || onWifi()) { v.prepare().catch(() => {}); return; }
  const today = nzToday();
  if (!ask || pref('stb-voice-asked', '') === today) return;
  setPref('stb-voice-asked', today);
  toast('Stan has his own voice now. It\u2019s a 100 MB download: best on Wi-Fi.', { label: 'Get it', fn: () => getStanVoice() }, { stan: 'wave' });
}
function getStanVoice() {
  const v = stanVoice();
  const off = v.on((x) => {
    if (x.state === 'ready') { off(); toast('Stan\u2019s voice is ready.', null, { stan: 'hop' }); x.say('G\u2019day! I\u2019m Stan.').catch(() => {}); }
    if (x.state === 'failed') { off(); toast('Couldn\u2019t get Stan\u2019s voice. He\u2019ll use the phone\u2019s voice for now.'); }
  });
  v.prepare().catch(() => {});
}
/** The line under Settings -> Voice: what's happening with Stan's voice, kept up to date. */
function voiceStatus() {
  const el = h('div', { class: 'small muted voice-status', style: 'padding:0 12px 8px' });
  const v = stanVoice();
  const draw = async () => {
    if (!el.isConnected && el._drawn) return off();
    el._drawn = true;
    if (voicePref() !== 'stan') { el.replaceChildren('Using the phone\u2019s own voice.'); return; }
    if (v.state === 'ready') el.replaceChildren('Stan\u2019s voice is ready on this phone.');
    else if (v.state === 'loading') el.replaceChildren(`Getting Stan\u2019s voice\u2026 ${Math.round(v.progress * 100)}%`);
    else if (v.state === 'failed') el.replaceChildren('Couldn\u2019t load Stan\u2019s voice (using the phone\u2019s voice). ', h('button', { class: 'btn small', onclick: () => getStanVoice() }, 'Try again'));
    else if (await voiceDownloaded()) { el.replaceChildren('Stan\u2019s voice is on this phone.'); v.prepare().catch(() => {}); }
    else el.replaceChildren('Stan\u2019s voice isn\u2019t on this phone yet (100 MB, best on Wi-Fi). ', h('button', { class: 'btn small primary', onclick: () => getStanVoice() }, 'Get it'));
  };
  const off = v.on(draw); draw();
  return el;
}

// The app version this phone is running (from the service worker's cache name), for the ideas register.
let APP_VERSION = '';
try { caches.keys().then((ks) => { APP_VERSION = ks.filter((k) => k.startsWith('stb-runs-v')).sort().pop() || ''; }).catch(() => {}); } catch { /* no caches */ }
// ---- My icon (decision 0025): pick a ready-made one, upload a photo, or go back to initials ----
function openAvatarPicker(after) {
  const save = async (kind, value) => {
    try { setKnown(await app.store.setAvatar(kind, value)); close(); toast('That\u2019s you!', null, { stan: 'hop' }); after?.(); }
    catch (e) { toast(`Couldn\u2019t save your icon: ${e.message}`); }
  };
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true });
  file.addEventListener('change', async () => {
    const f = file.files[0]; file.value = ''; if (!f) return;
    try { await save('photo', await photoToDataUrl(f)); } catch { toast('Couldn\u2019t read that photo. Try another one.'); }
  });
  const mine = knownAvatars()[app.me.name];
  const close = openSheet('Choose your icon',
    h('div', { class: 'avatar-grid' }, Object.keys(AVATAR_ICONS).map((id) => h('button', { class: `avatar-pick ${mine?.kind === 'icon' && mine.value === id ? 'on' : ''}`, 'aria-label': `Robot icon: ${id}`, 'aria-pressed': String(mine?.kind === 'icon' && mine.value === id), onclick: () => save('icon', id) }, avatar('', 64, { kind: 'icon', value: id })))),
    file,
    h('button', { class: 'btn big', style: 'margin-top:12px', onclick: () => file.click() }, 'Upload a photo'),
    h('p', { class: 'small muted' }, 'Your photo is cropped to a small circle. The family can see it; nobody else can.'));
}

// ---- Chat with Stan (decision 0024) --------------------------------------
/** Stan says a line out loud anywhere in the app: his own voice if it's loaded, else the phone's. */
function stanSay(text, face) {
  const talk = (on) => stanTalk(face, on);
  const v = stanVoice();
  const phone = () => {
    if (!('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(text); u.pitch = 1.15; u.lang = 'en-NZ';
    u.onstart = () => talk(true); u.onend = () => talk(false); u.onerror = () => talk(false);
    speechSynthesis.speak(u);
  };
  if (wantStanVoice() && v.state === 'ready') { try { v.audio(); } catch { /* phone voice */ } v.cancel(); v.say(text, { onstart: () => talk(true), onend: () => talk(false) }).catch(phone); } else phone();
}
// Stan's "Did you know…" card (Mike, 17 Nov 2026; decision 0036): one a day at most, on the Runs page, never on duty.
// Only ever about this person's own ticks and the runs they drive. Worked out once a day and kept on the phone.
const cardStore = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } } };
function stanCardSlot() {
  const slot = h('div', { class: 'stan-card-slot' });
  if (!stanOn() || onDuty() || !app.me?.name) return slot;
  const today = nzToday(); const key = `stb.card.${app.me.name}`;
  const show = (st) => {
    if (!st.card || st.done) return;
    const finish = (pref) => {
      cardStore.set(key, { ...st, done: true });
      if (pref) { cardStore.set(`${key}.prefs`, { ...cardStore.get(`${key}.prefs`, {}), [st.card.topic]: { v: pref, date: today } }); toast(pref > 0 ? 'Righto, more of those.' : 'No worries, I’ll ease off those.', null, { stan: 'idle' }); }
      slot.replaceChildren();
    };
    slot.replaceChildren(h('div', { class: `stan-card ${st.card.kind}`, role: 'note' },
      stan({ pose: st.card.kind === 'fact' ? 'wave' : 'point', size: 64 }),
      h('div', { class: 'stan-card-body' }, h('div', { class: 'stan-card-h' }, st.card.kind === 'tip' ? 'Stan’s tip' : 'Did you know…'), h('p', null, st.card.text),
        h('div', { class: 'stan-card-btns' }, h('button', { class: 'btn primary', onclick: () => finish(0) }, 'Got it'),
          h('button', { class: 'btn', onclick: () => finish(1), 'aria-label': 'More cards like this' }, '👍 More'), h('button', { class: 'btn', onclick: () => finish(-1), 'aria-label': 'Fewer cards like this' }, '👎 Less')))));
  };
  const st = cardStore.get(key, null);
  if (st?.date === today) { show(st); return slot; }
  (async () => {
    try {
      const [{ driverCards, pickCard }, rows, deadlines] = await Promise.all([import('./insights.js'), app.store.loadCardRows(14), app.store.getSetting('deadlines').catch(() => null)]);
      const seen = cardStore.get(`${key}.seen`, {});
      const card = pickCard(driverCards({ name: app.me.name, ...rows, deadlines: deadlines || undefined }), { today, seen, prefs: cardStore.get(`${key}.prefs`, {}) });
      const now = { date: today, card, done: false }; cardStore.set(key, now);
      if (card) { cardStore.set(`${key}.seen`, { ...seen, [card.id]: today }); if (slot.isConnected && !onDuty()) show(now); }
    } catch { /* no signal or nothing to say: try again tomorrow, or next time the page opens */ }
  })();
  return slot;
}
function stanChatButton(screen) {
  return h('button', { class: 'btn stan-chat-btn', onclick: () => openStanChat(screen) }, stanOn() ? stan({ head: true, size: 28 }) : null, stanOn() ? 'Got an idea? Tell Stan' : 'Send an idea');
}
/** Tell Stan an idea, a tweak or a niggle. It goes in the ideas register for Dispatch; he answers out loud. */
function openStanChat(screen = 'home') {
  const face = stanOn() ? stan({ pose: 'wave', size: 64 }) : null;
  const log = h('div', { class: 'chat-log', 'aria-live': 'polite' });
  const bubble = (who, text) => { const b = h('div', { class: `chat-bubble ${who}` }, text); log.append(b); b.scrollIntoView({ block: 'nearest' }); return b; };
  const sent = app.store.myIdeas().length;
  bubble('from-stan', STAN_HELLO);
  if (sent) bubble('from-stan small', `You\u2019ve told me ${sent} thing${sent === 1 ? '' : 's'} so far. Keep them coming!`);
  const input = h('textarea', { class: 'chat-input', rows: 2, maxlength: 2000, placeholder: 'Type your idea, tweak or niggle\u2026', 'aria-label': 'Your message to Stan' });
  const send = () => {
    const text = input.value.trim();
    const r = stanReply(text, app.store.myIdeas().length);
    if (text) {
      bubble('from-me', text).prepend(avatar(app.me.name, 22));
      app.store.addIdea(text, { topic: r.topic, screen, app_version: APP_VERSION });
      input.value = '';
    }
    setTimeout(() => { bubble('from-stan', r.text); stanSay(r.text, face); }, text ? 350 : 0);
    input.focus();
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
  openSheet('Chat with Stan',
    h('div', { class: 'chat-head' }, face, h('p', { class: 'muted small' }, 'Everything you tell Stan goes in the ideas book. Mike reads them all.')),
    log,
    h('div', { class: 'chat-send' }, input, h('button', { class: 'btn primary', onclick: send }, 'Send')));
  setTimeout(() => input.focus(), 300);
}

// ---- On Duty and My runs (decision 0020) -------------------------------
// My runs: the runs I'm doing today, in the order I'll do them. Kept on this phone for the day.
function myRuns() {
  try { const v = JSON.parse(localStorage.getItem('stb.myruns') || 'null'); return v && v.date === nzToday() ? v.ids : []; } catch { return []; }
}
function setMyRuns(ids) { try { localStorage.setItem('stb.myruns', JSON.stringify({ date: nzToday(), ids })); } catch { /* private mode */ } }
const duty = () => currentDuty(app.store.myDuty());
const onDuty = () => !!duty()?.onDuty;
/** On duty today as somebody's helper: the On duty that started this shift named a driver. */
function helpingNow() {
  const ev = [...(app.store?.myDuty?.() || [])].sort((a, b) => Date.parse(a.device_time) - Date.parse(b.device_time));
  let start = null; for (const e of ev) { if (e.state === 'off_duty') start = null; else if (e.state === 'on_duty' && !start) start = e; }
  return !!(start && start.driver && onDuty());
}

// ---- Where's everyone? Ping from the driver screen (Mike, 28 Nov 2026, by voice; decision 0072) ----
// One tap pings everyone else on duty. Each crew (a driver and their helpers, combined) comes back as one card:
// where they are now, the stops they've just done, and where they're likely heading next. So we can coordinate
// and know who's near if someone needs a hand. Same rules as Dispatch's Ping: answered once, on duty only, always told.
async function openWhereEveryone() {
  if (app.store.mode !== 'shared') { toast('Ping needs the shared database.'); return; }
  if (!onDuty()) { toast('Go on duty first: Ping works while you\u2019re on duty.'); return; }
  const body = h('div', { class: 'where-list', role: 'status', 'aria-live': 'polite' }, h('p', { class: 'ping-msg' }, 'Looking for who\u2019s on duty\u2026'));
  openSheet('Ping: who\u2019s on the road', body);
  let ev = [];
  try { ev = await app.store.loadDuty(new Date(Date.now() - 20 * 3600e3).toISOString()); } catch { /* none */ }
  const onNow = [...new Set(ev.map((e) => e.user_name).filter(Boolean))].filter((n) => currentDuty(ev.filter((e) => e.user_name === n))?.onDuty);
  const crews = shiftCrews(ev.filter((e) => e.state === 'on_duty'));
  const mine = crews.find((c) => c.driver === app.me.name || c.helpers.includes(app.me.name));
  const targets = onNow.filter((n) => n !== app.me.name && !(mine && (mine.driver === n || mine.helpers.includes(n))));
  if (!targets.length) { body.replaceChildren(h('p', { class: 'ping-msg' }, 'Nobody else is on duty right now.')); return; }
  body.replaceChildren(h('p', { class: 'ping-msg' }, `Pinging ${targets.join(', ')}\u2026 (up to 20 seconds)`));
  const pings = {};
  const ids = {};
  await Promise.all(targets.map(async (n) => { try { ids[n] = await app.store.ping(n, app.me.name); } catch { /* counted as no answer */ } }));
  // Meanwhile: today's runs, for where they've been and where they're heading.
  const runsP = (async () => {
    let runs = app.todayRuns;
    if (!runs?.length) { try { runs = (await app.store.listRuns()).filter((r) => r.delivery_date === nzToday()); } catch { runs = []; } }
    return Promise.all(runs.map(async (r) => { try { return { route: shortRoute(r.route), stops: runMapData(await app.store.loadRunMap(r.id, r.route)).stops }; } catch { return { route: shortRoute(r.route), stops: [] }; } }));
  })();
  for (let i = 0; i < 10 && body.isConnected; i++) {
    await new Promise((ok) => setTimeout(ok, 2000));
    await Promise.all(Object.entries(ids).filter(([n]) => !pings[n] || pings[n].state === 'asked').map(async ([n, id]) => { pings[n] = await app.store.getPing(id).catch(() => null); }));
    if (targets.every((n) => pings[n] && pings[n].state !== 'asked')) break;
  }
  for (const n of targets) if (pings[n]?.state === 'asked') pings[n] = null;
  const [runs, me] = await Promise.all([runsP, quietFix()]);
  const pic = crewPicture({ onDuty: onNow, crews, me: app.me.name, pings, runs });
  const t = (x) => new Date(x).toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' });
  const far = (p) => { if (!me) return ''; const m = distanceM({ lat: me.lat, lng: me.lng }, p); return m < 150 ? ', right near you' : `, ${m < 1000 ? `${Math.round(m / 50) * 50} m` : `${(m / 1000).toFixed(1)} km`} from you`; };
  body.replaceChildren(...pic.map((c) => h('div', { class: 'card where-card' },
    h('b', null, ...c.names.flatMap((n, i) => [i ? ' + ' : '', avatar(n, 22), ` ${n}`]), c.route ? ` \u00b7 ${c.route}` : ''),
    h('p', null, c.now ? `Now: found at ${t(c.now.at)}${far(c.now)}.`
      : c.state === 'off_duty' ? 'Just gone off duty, so nothing was shared.'
      : c.state === 'no_gps' ? 'Their phone got the ping but couldn\u2019t find its position.'
      : 'No answer: Stan isn\u2019t open on their phone. Give them a call.'),
    c.recent.length ? h('p', { class: 'small' }, `Just done: ${c.recent.map((r) => `${r.label} (${t(r.at)})`).join(', ')}.`) : null,
    c.next ? h('p', { class: 'small' }, `Heading to: ${c.next}, ${c.left} to go.`) : c.route ? h('p', { class: 'small' }, `${c.route} is done.`) : null,
    c.now ? h('a', { class: 'btn', target: '_blank', rel: 'noopener', href: `https://www.google.com/maps/search/?api=1&query=${c.now.lat},${c.now.lng}` }, 'Show on Google Maps') : null)),
    h('p', { class: 'small muted' }, 'They each see that you asked. Phones only answer while on duty with Stan open.'));
}

// Nothing to deliver and nobody on duty: after five seconds Stan gets bored and offers a game
// (Mike, 14 Nov 2026; decision 0034). Never on duty, never with Stan switched off, never by itself.
const BORED_MS = 5000;
function boredStan(says) {
  const box = h('div', { class: 'bored-box' }, says);
  if (!stanOn()) return box;
  setTimeout(() => {
    if (!box.isConnected || onDuty() || document.querySelector('.sg, .sheet')) return;
    const st = says.querySelector('.stan'); const p = says.querySelector('p');
    if (st) st.className = 'stan st-idle st-bored';
    const line = stanMoment('bored', { force: true });
    if (p) p.textContent = line ? `${line} Fancy a game while we wait?` : 'Yawn… nothing to deliver. Fancy a game while we wait?';
    box.append(h('button', { class: 'btn primary big bored-play', onclick: () => playStanGame() }, 'Play Stan’s Paper Run'));
  }, globalThis.__stbBoredMs ?? BORED_MS);
  return box;
}
async function playStanGame() {
  if (onDuty()) return toast('Not while you’re on duty. Go off duty first.');
  const { openStanGame } = await import('./stangame.js');
  openStanGame({ store: app.store, me: app.me, sound: (f) => { if (soundOn()) chimes([[0, f]]); } });
}
// ---- What's new (decision 0059): Stan walks each person through the changes they haven't seen, with why ----
const whenNoSheet = () => new Promise((ok) => { const go = () => (document.querySelector('.sheet') ? setTimeout(go, 300) : ok()); go(); });
/** Show the cards. force: everything recent, seen or not (from Settings). Resolves when it is closed. Never while on duty, and not by itself in demo mode. */
async function showWhatsNew({ force = false } = {}) {
  try {
    if (!force && (onDuty() || (app.store.mode !== 'shared' && !globalThis.__stbNews))) return;
    const { unseenFor, updatesFor, rolesOf, whoText, sayKey } = await import('./whatsnew.js');
    const roles = rolesOf({ driver: amDriver(), dispatcher: app.me?.role === 'dispatcher' });
    const cards = force ? updatesFor(roles).slice(0, 30) : unseenFor(roles, await app.store.updatesSeen(), nzToday());
    if (!cards.length) { if (force) toast('Nothing new just now.'); return; }
    await whenNoSheet();
    let at = 0; const seen = new Set(); const box = h('div', { class: 'news' });
    // Stan reads the card aloud once the speaker is tapped (phones only allow sound after a tap), and then each card after it.
    let aloud = false; let reading = 0;
    const hush = () => { reading += 1; loadStanSay().then((m) => m?.stopStan()).catch(() => {}); };
    const read = async (btn) => { const mine = ++reading; const u = cards[at]; const m = await loadStanSay(); if (!m || mine !== reading) return;
      if (btn) { btn.textContent = '🔊 Reading…'; }
      const how = await m.readStanAloud(sayKey(u), app.store); if (mine !== reading) return;
      if (how === 'none' || how === 'offline' || how === 'silent') { aloud = false; toast(how === 'none' ? 'Stan hasn’t recorded this one yet. It’s all in the words here.' : how === 'offline' ? 'Stan needs signal to fetch his voice for this one.' : 'Stan can’t make sound on this phone just now.'); }
      const b = box.querySelector('.news-read'); if (b) b.textContent = aloud ? '🔇 Stop reading' : '🔊 Stan, read it to me'; };
    const day = (d) => new Date(`${d}T12:00:00`).toLocaleDateString('en-NZ', { weekday: 'long', day: 'numeric', month: 'long' });
    const mark = () => { const ids = [...seen]; if (ids.length && !force) app.store.markUpdatesSeen(ids).catch(() => {}); };
    const draw = () => { const u = cards[at]; seen.add(u.id); hush();
      box.replaceChildren(
        h('div', { class: 'news-top' }, stanOn() ? stan({ pose: at === cards.length - 1 ? 'wave' : 'point', size: 54 }) : null, h('div', null, h('div', { class: 'news-k' }, `${at + 1} of ${cards.length} · ${day(u.date)}`), h('div', { class: 'news-who' }, `For: ${whoText(u)}`))),
        h('h3', { class: 'news-title' }, u.title),
        u.idea ? h('p', { class: 'news-idea' }, `\ud83d\udca1 ${u.idea}\u2019s idea, brought to life`) : null,
        h('p', { class: 'news-what' }, u.what),
        h('p', { class: 'news-why' }, h('b', null, 'Why: '), u.why),
        stanOn() && u.say ? h('button', { class: 'btn news-read', onclick: (e) => { if (aloud) { aloud = false; hush(); e.currentTarget.textContent = '🔊 Stan, read it to me'; } else { aloud = true; read(e.currentTarget); } } }, aloud ? '🔇 Stop reading' : '🔊 Stan, read it to me') : null,
        h('div', { class: 'news-acts' },
          at > 0 ? h('button', { class: 'btn big', onclick: () => { at -= 1; draw(); if (aloud) read(); } }, 'Back') : null,
          at < cards.length - 1 ? h('button', { class: 'btn primary big', onclick: () => { at += 1; draw(); if (aloud) read(); } }, 'Next') : h('button', { class: 'btn primary big', onclick: () => close() }, 'Got it'))); };
    const close = openSheet(force ? 'What’s new' : 'What’s new since last time', box);
    draw();
    const sheetEl = [...document.querySelectorAll('.sheet')].pop();
    await new Promise((ok) => { const iv = setInterval(() => { if (!sheetEl?.isConnected) { clearInterval(iv); ok(); } }, 200); });
    hush(); mark();   // the ones they got to; any they didn't reach come back next time
  } catch { /* never in the way */ }
}
// ---- Duty hard lines (Mike, 22 Nov 2026; decision 0057) ----
/** Am I a driver? From the crew list, or what this phone last knew if the list isn't loaded (opened straight onto a run). */
function amDriver() {
  if (helpingNow()) return false;   // a driver who went on duty as someone's helper (decision 0065) helps today
  if (app.crew) return app.crew.some((c) => c.name === app.me?.name && c.crew === 'driver');
  try { const r = JSON.parse(localStorage.getItem('stb.myrole') || 'null'); return !!r && r.name === app.me?.name && !!r.driver; } catch { return false; }
}
const odoGet = (k) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v && v.date === nzToday() && v.name === app.me?.name ? v : null; } catch { return null; } };
const odoSet = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify({ date: nzToday(), name: app.me?.name, ...v })); } catch { /* private mode */ } };
/** A driver's start odometer for today is in. */
const startOdoIn = () => !!odoGet('stb.odo.start');
/** A driver may tick today's stops only once on duty with the start odometer entered, and with the phone allowing location (decision 0058). Helpers and anyone else: always. */
const tickLocked = () => amDriver() && (!(onDuty() && startOdoIn()) || app.locDenied === true);
/**
 * Is the phone letting the app use location? 'yes' | 'no' | 'unknown'. If it hasn't been asked yet, this asks (the phone's
 * own question). Only a clear refusal is 'no': no signal, a slow fix or an old phone never count against the driver.
 */
async function locationAllowed() {
  const done = (v) => { app.locDenied = v === 'no'; return v; };
  try {
    if (globalThis.__stbLocation) return done(globalThis.__stbLocation);
    if (!('geolocation' in navigator)) return done('unknown');
    let st = null; try { st = (await navigator.permissions?.query({ name: 'geolocation' }))?.state; } catch { /* older phones */ }
    if (st === 'granted') return done('yes'); if (st === 'denied') return done('no');
    return done(await new Promise((ok) => navigator.geolocation.getCurrentPosition(() => ok('yes'), (e) => ok(e && e.code === 1 ? 'no' : 'yes'), { timeout: 10000, maximumAge: 60000 })));
  } catch { return done('unknown'); }
}
/** Location is off for the app: say how to turn it on, and offer to check again. */
function needLocation(retry) {
  if (document.querySelector('.sheet')) return;
  const close = openSheet('Turn on location first',
    h('p', null, 'Drivers need location on before starting a run. Each tick is saved with where it was made: that’s the proof of delivery, the kilometres and the route.'),
    h('div', { class: 'stan-card-h' }, 'iPhone'),
    h('p', { class: 'small' }, 'Settings → Privacy & Security → Location Services: on. Then in the same list, Safari Websites → While Using the App.'),
    h('div', { class: 'stan-card-h' }, 'Samsung / Android'),
    h('p', { class: 'small' }, 'Hold your finger on the Send The Boy icon → App info (ⓘ) → Permissions → Location → Allow only while using the app. Also swipe down from the top and check Location is on.'),
    h('button', { class: 'btn primary big', style: 'margin-top:10px', onclick: () => { close(); retry?.(); } }, 'I’ve turned it on: check again'),
    h('button', { class: 'btn big', style: 'margin-top:8px', onclick: () => close() }, 'Not yet'));
}
/** Leaving the depot: the odometer first, and only then is the run under way. Returns whether they left. */
async function leaveDepot(todayRuns, rerender) {
  if (amDriver() && (await locationAllowed()) === 'no') { needLocation(() => leaveDepot(todayRuns, rerender)); rerender?.(); return false; }
  if (!(await askSpares('start', todayRuns, { must: true }))) { toast('Still at the depot. Enter the odometer when you’re ready to go.'); rerender?.(); return false; }
  const first = myRuns().map((id) => (todayRuns || []).find((r) => r.id === id)).find((r) => r && !runComplete(r));
  noteDuty('on_run', { run_id: first?.id }, await quietFix());
  toast(stanMoment('depot.leave', { force: true }) || 'On the run. Drive safe!', null, { stan: 'wave' }); rerender?.(); return true;
}
/** After the last delivery (or a hand-over): the driver's end odometer and spares, which keep coming back until entered; then the morning's card. */
let endAsking = false;
async function endOfShift(todayRuns) {
  if (endAsking) return; endAsking = true;
  try {
    if (amDriver()) { odoSet('stb.odo.endDue', {}); if (await askSpares('end', todayRuns || [], { must: true })) odoSet('stb.odo.endDue', null); else return; }
    await new Promise((ok) => setTimeout(ok, 300)); await showSummary(todayRuns || []); document.dispatchEvent(new Event('stb-summary'));
  } finally { endAsking = false; }
}
/** Note a duty change, with where we are if we know (no new GPS prompt). */
function noteDuty(state, extra = {}, fix) {
  const f = fix && Date.now() - fix.t < 120000 ? { lat: fix.lat, lng: fix.lng, accuracy_m: fix.acc } : {};
  return app.store.addDuty(state, { ...f, ...extra });
}
/** Already allowed to use GPS? Then one quick fix, else nothing (never asks on the Runs page). */
async function quietFix() {
  try {
    const p = await navigator.permissions?.query({ name: 'geolocation' });
    if (p?.state !== 'granted') return null;
    return await new Promise((ok) => navigator.geolocation.getCurrentPosition(
      (x) => ok({ lat: x.coords.latitude, lng: x.coords.longitude, acc: x.coords.accuracy, t: Date.now() }), () => ok(null), { maximumAge: 60000, timeout: 8000 }));
  } catch { return null; }
}
function goOffDuty(after) {
  const start = shiftStart(app.store.myDuty());
  const runs = app.todayRuns || []; const left = myRuns().map((id) => runs.find((r) => r.id === id)).filter((r) => r && !runComplete(r));
  const off = (extra = {}) => { noteDuty('off_duty', extra); toast(`Off duty.${start ? ` Shift ${clock(Date.now() - start)}.` : ''} Thanks!`, null, { stan: 'wave' }); stanMoment('duty.off'); after?.(); endOfShift(runs); };
  if (!left.length) {
    const close = openSheet('Go off duty?',
      h('p', { class: 'muted' }, start ? `Your shift so far: ${clock(Date.now() - start)} (hours:minutes).` : ''),
      h('button', { class: 'btn primary big', onclick: () => { close(); off(); } }, 'Off duty'),
      h('button', { class: 'btn big', style: 'margin-top:8px', onclick: () => close() }, 'Not yet'));
    return;
  }
  // Stops still to do: going off duty now is a hand-over (decision 0057). Say who is finishing them, or why you can't.
  const todo = left.map((r) => { const n = Math.max(0, (r.summary?.lines || 0) - (r.done || 0)); return `${shortRoute(r.route)} still has ${n} stop${n === 1 ? '' : 's'}`; }).join(', and ');
  const others = (app.crew || []).filter((c) => !c.extra && c.name !== app.me.name).map((c) => c.name);
  const close = openSheet('Stops still to do',
    h('p', null, `${todo}. You can only go off duty now if someone else is finishing them, or you can’t carry on.`),
    h('div', { class: 'stan-card-h' }, 'Who is finishing them?'),
    h('div', { class: 'who-row' }, others.map((n) => h('button', { class: 'btn big who-btn handover-btn', onclick: () => { close(); off({ handover_to: n }); } }, n))),
    h('div', { class: 'stan-card-h', style: 'margin-top:14px' }, 'Or: I can’t carry on'),
    h('div', { class: 'who-row' }, [['unwell', 'I’m unwell'], ['car', 'Car trouble'], ['other', 'Something else']].map(([k, label]) => h('button', { class: 'btn big who-btn', onclick: () => { close(); off({ reason: k }); } }, label))),
    h('button', { class: 'btn primary big', style: 'margin-top:14px', onclick: () => close() }, 'Not yet: keep delivering'));
}
// ---- Stan's recorded voice (decisions 0043, 0047) ----
// stanMoment('run.done') picks his line for that moment (or none: he doesn't always speak), plays it if sound is on,
// and hands back the words so they can go on the screen. Stan switched off: nothing. Sound off: words only.
const stanTalks = () => pref('stb-stan-talk', 'on') !== 'off';   // his recorded voice: on unless switched to Quiet in Settings
let stanSayMod = null;
const loadStanSay = () => (stanSayMod ||= import('./stansay.js').catch(() => null));
/** A morning that has run past its deadline is a rough one: no celebrating for the next few hours. */
function stanMood() { try { const dl = deadlineFor(nzToday()).at; const now = Date.now(); return now > dl && now < dl + 5 * 3600e3 && (app.todayRuns || []).some((r) => (r.done || 0) > 0) ? 'rough' : 'fine'; } catch { return 'fine'; } }
/** The opening (decision 0056): the notes if the opening's sound is on, and Stan's own "Stan-tastic!" if he's allowed to talk. */
function openingNow(force = false) { playSplash({ sound: force || soundOn(), onCheer: () => stanPlay(['word.stantastic']) }); }
function stanPlay(keys) {
  if (!stanOn() || !stanTalks() || !keys.length) return;
  // On an iPhone set to it, the music is held while he talks and handed back after (decision 0051).
  loadStanSay().then((m) => { if (!m) return; const done = holdMusic(); return m.playStanKeys(keys.filter((k) => STAN_LINES[k]), app.store).finally(done); }).catch(() => {});
}
function stanMoment(moment, { force = false, mood, before = [] } = {}) {
  try {
    if (!stanOn()) return null;
    let heard = {}; try { heard = JSON.parse(localStorage.getItem('stb.stan.heard') || '{}'); } catch { /* start again */ }
    const r = stanLine(moment, { mood: mood || stanMood(), heard, force });
    if (!r.key) return null;
    try { localStorage.setItem('stb.stan.heard', JSON.stringify(r.heard)); } catch { /* private mode */ }
    stanPlay([...before, r.key]);
    return r.say;
  } catch { return null; }
}
// Sound can only start after a tap; and once the app has settled, fetch any clips this phone doesn't hold yet.
try { navigator.permissions?.query({ name: 'geolocation' }).then((st) => { const set = () => { if (st.state !== 'prompt') app.locDenied = st.state === 'denied'; }; set(); st.onchange = set; }).catch(() => {}); } catch { /* older phones: checked when leaving the depot */ }
document.addEventListener('pointerdown', () => { unlockSfx(); if (stanOn() && stanTalks()) loadStanSay().then((m) => m?.unlockStanAudio()); }, { passive: true });
setTimeout(() => { if (stanOn() && app.store && navigator.onLine !== false) loadStanSay().then((m) => m?.syncStanClips(app.store)).catch(() => {}); }, 6000);

// ---- The end-of-shift summary (decision 0044) ----
const noSheet = (ms = 120000) => new Promise((ok) => { const t0 = Date.now(); const tick = () => (!document.querySelector('.sheet-backdrop') || Date.now() - t0 > ms ? ok() : setTimeout(tick, 400)); tick(); });
/** Works out my crew's morning from the last four weeks. Returns the card, or null if we did no run today. */
async function loadSummary(todayRuns) {
  const [{ buildShiftSummary }, rows, deadlines, crewEvents, crew] = await Promise.all([import('./shiftsummary.js'), app.store.loadCardRows(28), app.store.getSetting('deadlines').catch(() => null), app.store.loadCrewEvents(28).catch(() => []), app.crew ? app.crew : app.store.crewList().catch(() => [])]);
  const helper = (crew || []).some((c) => c.name === app.me.name && c.crew === 'helper');
  const sum = buildShiftSummary({ name: app.me.name, helper, crewEvents, date: nzToday(), runs: rows.runs, ticks: rows.ticks, todayRuns, duty: app.store.myDuty(), deadlines: deadlines || undefined });
  // Clean mornings in a row, and the family's week (decision 0053). Kept on the phone for the line on the Runs page.
  if (sum) { try {
    const k = await import('./streaks.js'); const all = k.crewMornings({ runs: rows.runs, ticks: rows.ticks, crewEvents, deadlines: deadlines || undefined });
    const st = k.streak(k.personDays(all, app.me.name).filter((d) => d.date <= sum.date));
    if (st.last?.date === sum.date) {
      const bestKey = `stb.streak.best.${app.me.name}`; const best = Math.max(st.best, Number(pref(bestKey, '0')) || 0);
      sum.streak = { ...st, best, words: k.streakText({ ...st, best }), family: k.familyWeek(all, sum.date) };
      try { localStorage.setItem(bestKey, String(best)); localStorage.setItem(`stb.streak.${app.me.name}`, JSON.stringify({ date: sum.date, count: st.count, family: sum.streak.family })); } catch { /* private mode */ }
      if (st.last.clean && st.count === 3 && !sum.say.includes('sum.streak')) sum.say.push('sum.streak');
    }
  } catch { /* the card works without it */ } }
  if (sum) { try { sum.distance = await Promise.race([shiftDistance(sum, rows.ticks), new Promise((ok) => setTimeout(() => ok(null), 9000))]); } catch { sum.distance = null; } }
  return sum;
}
/** Kilometres for the morning (decision 0045): on the runs, from the ticks; on the clock, from the driver's odometer readings. */
async function shiftDistance(sum, ticks) {
  const [k, sp] = await Promise.all([import('./runkm.js'), import('./spares.js')]);
  const have = new Map((await app.store.loadRunKm(sum.runIds)).map((r) => [r.run_id, r]));
  for (const id of sum.runIds) {
    if (have.get(id)?.road_km != null) continue;
    const d = await k.runDistance(ticks.filter((t) => t.run_id === id), (pts) => app.store.routeThrough(pts)); if (!d) continue;
    const row = { run_id: id, ...d };
    have.set(id, row); app.store.saveRunKm(row).catch(() => {});
  }
  const odo = sp.odometerDay(await app.store.loadSpares().catch(() => []), sum.date, sum.driver);
  // The drives between runs (decision 0064): timed from the ticks, and measured along the roads when the map can be reached.
  let between = null; try { between = await k.hopsTotal(k.runHops(ticks.filter((t) => sum.runIds.includes(t.run_id)), sum.crew?.length ? sum.crew : null), (pts) => app.store.routeThrough(pts)); } catch { between = null; }
  return { runs: k.bestKm(sum.runIds.map((id) => have.get(id)).filter(Boolean)), clock: k.clockKm(odo.start, odo.end), between };
}
const nzDayOf = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Auckland' }).format(new Date(iso));
async function openSummary(sum) {
  const [{ paceText, outcomeText, trendPoints }, { STAN_LINES }] = await Promise.all([import('./shiftsummary.js'), import('./stanlines.js')]);
  const t = (ms) => new Date(ms).toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' });
  const q = sum.quality; const g = trendPoints(sum.trend, 280, 70, 8);
  const graph = g.pts.length >= 2 ? h('div', { class: 'sum-trend' },
    svgEl(`<svg viewBox="0 0 280 70" role="img" aria-label="Your pace over your last ${g.pts.length} mornings. Above the line is quicker than your usual.">
      <line x1="0" y1="${g.y0}" x2="280" y2="${g.y0}" class="sum-zero"/><polyline points="${g.pts.map((p) => `${p.x},${p.y}`).join(' ')}" class="sum-line"/>
      ${g.pts.map((p, i) => `<circle cx="${p.x}" cy="${p.y}" r="${i === g.pts.length - 1 ? 5 : 2.5}" class="${i === g.pts.length - 1 ? 'sum-now' : 'sum-dot'}"/>`).join('')}</svg>`),
    h('div', { class: 'small muted' }, sum.inherited ? `The last ${g.pts.length} mornings you helped: each dot is the driver you were with that day, against their usual. The big dot is today.` : `Your last ${g.pts.length} mornings. Above the line is quicker than your usual; the big dot is today.`)) : null;
  const good = (text) => h('li', { class: 'sq-ok' }, text); const flag = (text) => h('li', { class: 'sq-flag' }, text);
  stanPlay(sum.say);
  const close = openSheet('Your morning',
    h('div', { class: 'plan-hello' }, stan({ pose: sum.outcome.onTime ? 'hop' : 'wave', size: 72 }), h('div', { class: 'sum-say' }, sum.say.map((k) => h('div', null, STAN_LINES[k]?.say || '')))),
    h('div', { class: `sum-outcome ${sum.outcome.onTime ? 'on' : 'late'}` }, outcomeText(sum.outcome, t)),
    sum.inherited ? h('p', { class: 'muted', style: 'margin:6px 0 0' }, `You were helping ${sum.driver} today, so these are ${sum.driver}’s numbers for the morning.`) : sum.with ? h('p', { class: 'muted', style: 'margin:6px 0 0' }, `You and ${sum.with}.`) : null,
    h('div', { class: 'sum-grid' },
      sum.shift.depotMin != null ? h('div', null, h('span', null, 'At the depot'), h('b', null, `${sum.shift.depotMin} min`)) : null,
      h('div', null, h('span', null, 'On the run'), h('b', null, clock(sum.shift.runMin * 60000))),
      h('div', null, h('span', null, 'Stops'), h('b', null, String(sum.shift.stops))),
      sum.shift.papers ? h('div', null, h('span', null, 'Papers'), h('b', null, String(sum.shift.papers))) : null,
      sum.distance?.runs ? h('div', null, h('span', null, sum.distance.runs.routed ? 'Km on the runs' : 'Km on the runs (roughly)'), h('b', null, `${sum.distance.runs.routed ? '' : '~'}${sum.distance.runs.km}`)) : null,
      sum.distance?.between ? h('div', { class: 'sum-between' }, h('span', null, 'Between runs'), h('b', null, `${sum.distance.between.minutes} min · ${sum.distance.between.routed ? '' : '~'}${sum.distance.between.km} km`)) : null,
      sum.distance?.clock ? h('div', null, h('span', null, 'Km on the clock'), h('b', null, String(sum.distance.clock))) : null),
    sum.distance?.runs || sum.distance?.clock || sum.distance?.between ? h('p', { class: 'small muted', style: 'margin:6px 0 0' }, [sum.distance.runs ? `On the runs is worked out from where the ticks were made${sum.distance.runs.routed ? ', along the roads' : ' (the map wasn’t reachable, so it’s a rough figure)'}.` : null, sum.distance.between ? 'Between runs is the driving from the last stop of one run to the first stop of the next.' : null, sum.distance.clock ? 'On the clock is your odometer, from leaving the depot to going off duty.' : null].filter(Boolean).join(' ')) : null,
    h('div', { class: 'stan-card-h', style: 'margin-top:14px' }, 'Pace'),
    h('p', { class: `sum-pace ${sum.pace.word}` }, paceText(sum.pace, sum.inherited ? `${sum.driver}’s` : 'your')),
    graph,
    h('div', { class: 'stan-card-h', style: 'margin-top:14px' }, 'Quality'),
    h('ul', { class: 'sum-quality' },
      q.allTicked ? good('Every stop ticked.') : flag(`${q.done} of ${q.total} stops ticked.`),
      q.notDelivered ? flag(`${q.notDelivered} marked not delivered.`) : null,
      q.atPct != null ? (q.atPct >= 90 ? good : flag)(`${q.atPct}% of ticks made at the address.${q.atPct < 90 ? ' Tick as you drop the paper, not a few houses on.' : ''}`) : h('li', null, 'Not enough ticks to check where they were made.'),
      q.noGps ? flag(`${q.noGps} tick${q.noGps === 1 ? '' : 's'} had no location. Check location is switched on for the app.`) : null),
    sum.streak ? h('div', { class: 'sum-streak' },
      h('div', { class: 'stan-card-h', style: 'margin-top:14px' }, 'Clean mornings'),
      h('div', { class: 'streak-row' }, h('b', { class: 'streak-n' }, String(sum.streak.count)), h('div', null, sum.streak.words.map((w) => h('div', null, w)))),
      sum.streak.family.total > 1 ? h('p', { class: 'streak-fam' }, `The family this week: ${sum.streak.family.clean} of ${sum.streak.family.total} mornings clean.`) : null,
      h('p', { class: 'small muted', style: 'margin:4px 0 0' }, 'A clean morning is ticked as the papers go in, at the address. It has nothing to do with how quick you were, and a stop you couldn’t deliver, recorded properly, doesn’t count against it.')) : null,
    h('button', { class: 'btn primary big', style: 'margin-top:8px', onclick: () => close() }, 'Done'));
  if (sum.streak?.last?.clean && sum.streak.count >= 2) setTimeout(() => playSfx('streak'), 400);
}
/** Before the shift: where the count stands, from the last card shown on this phone (nothing is fetched for it). */
function streakLine() {
  try {
    const c = JSON.parse(pref(`stb.streak.${app.me?.name}`, 'null')); if (!c || !c.date || (Date.parse(nzToday()) - Date.parse(c.date)) / 864e5 > 7) return null;
    const bits = [c.count > 0 ? `★ ${c.count === 1 ? '1 clean morning' : `${c.count} clean mornings in a row`}` : null, c.family?.total > 1 ? `Family this week: ${c.family.clean} of ${c.family.total} clean` : null].filter(Boolean);
    return bits.length ? h('div', { class: 'streak-line' }, bits.join(' · ')) : null;
  } catch { return null; }
}
const svgEl = (markup) => { const d = document.createElement('div'); d.innerHTML = markup; return d.firstElementChild; };
/** Shows the summary once the morning is done: after going off duty, or the next time the app is opened. */
async function showSummary(todayRuns, { force = false, settled = false } = {}) {
  try {
    if (!app.me?.name || onDuty()) return false;
    const key = `stb.summary.seen.${app.me.name}`; const today = nzToday();
    if (!force && pref(key, '') === today) return false;
    if (!todayRuns.some((r) => (r.done || 0) > 0)) return false;
    if (settled && todayRuns.some((r) => (r.done || 0) > 0 && !runComplete(r))) return false;   // someone is still out on a run
    const sum = await loadSummary(todayRuns);
    if (!sum) { if (force) toast('Nothing to show yet: I can’t see a morning for you today.'); return false; }
    await noSheet();
    if (onDuty()) return false;
    try { localStorage.setItem(key, today); } catch { /* private mode */ }
    await openSummary(sum);
    return true;
  } catch { if (force) toast('Couldn’t work out your morning just now. Try again when there’s signal.'); return false; }
}
/** A button on the Runs page to see the morning again, once it has been shown today. */
function summarySlot() {
  const slot = h('div', { class: 'summary-slot' });
  slot._update = (runs) => {
    const show = app.me?.name && !onDuty() && pref(`stb.summary.seen.${app.me.name}`, '') === nzToday();
    slot.replaceChildren(...(show ? [h('button', { class: 'btn notice-btn', onclick: () => showSummary(runs, { force: true }) }, '📈 Your morning')] : []));
  };
  return slot;
}
// ---- Spare papers (decision 0042) ----
/** Asks a driver how many spares are on board (start) or left (end), and at the end who any went to. Never blocks: Skip is always there. */
async function askSpares(moment, todayRuns = [], { must = false } = {}) {
  try {
    if (!amDriver()) return true;
    const { papersToday, spareRow, PAPERS } = await import('./spares.js');
    const papers = papersToday(todayRuns); const given = new Map();
    // Spares are extras good enough to deliver. Damaged or poor ones are put aside and counted on their own (Mike, 22 Nov 2026).
    // When the count is required it starts unanswered ("?"): a zero has to be a counted zero.
    const counts = Object.fromEntries(papers.map((p) => [p, must ? null : 0])); const damaged = Object.fromEntries(papers.map((p) => [p, 0]));
    const people = moment === 'end' ? [...(await app.store.sparePeople().catch(() => []))] : [];
    const stepper = (get, set, label, cls = '') => { const show = () => (get() == null ? '?' : String(get())); const n = h('b', { class: 'step-n' }, show()); const bump = (d) => { set(get() == null ? Math.max(0, d) : Math.max(0, get() + d)); n.textContent = show(); try { err.hidden = true; } catch { /* not drawn yet */ } };
      return h('div', { class: `step-row ${cls}`.trim() }, h('span', { class: 'step-label' }, label), h('button', { class: 'btn step-btn', 'aria-label': `One fewer ${label}`, onclick: () => bump(-1) }, '−'), n, h('button', { class: 'btn step-btn', 'aria-label': `One more ${label}`, onclick: () => bump(1) }, '+')); };
    const peopleBox = h('div');
    const drawPeople = () => peopleBox.replaceChildren(...people.map((name) => stepper(() => given.get(name) || 0, (v) => given.set(name, v), name)),
      h('button', { class: 'btn who-btn who-other', onclick: (e) => {
        const input = h('input', { type: 'text', maxlength: 30, placeholder: 'Their name', 'aria-label': 'Who got a spare', autocapitalize: 'words' });
        const add = () => { const n = input.value.replace(/\s+/g, ' ').trim().slice(0, 30); if (!n) return; const same = people.find((x) => x.toLowerCase() === n.toLowerCase()); if (!same) { people.push(n); app.store.addSparePerson(n).catch(() => {}); } given.set(same || n, (given.get(same || n) || 0) + 1); drawPeople(); };
        input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') add(); });
        e.currentTarget.replaceWith(h('div', { class: 'who-add' }, input, h('button', { class: 'btn primary', onclick: add }, 'Add'))); input.focus();
      } }, 'Someone else…'));
    if (moment === 'end') drawPeople();
    const odo = h('input', { type: 'text', inputmode: 'numeric', maxlength: 9, class: 'odo-input', placeholder: 'e.g. 84512', 'aria-label': 'Odometer reading in kilometres' });
    stanMoment(moment === 'start' ? 'odometer' : 'spares');
    let saved = false; const err = h('p', { class: 'odo-err', role: 'alert', hidden: true });
    const startKm = odoGet('stb.odo.start')?.km;
    odo.addEventListener('input', () => { err.hidden = true; });
    const bad = () => { const km = parseInt(String(odo.value).replace(/\D/g, ''), 10);
      if (!must) return null;
      if (!Number.isFinite(km) || km <= 0) return 'Enter the number on the odometer first.';
      if (moment === 'end' && startKm && km < startKm) return `That’s lower than this morning’s ${startKm}. Check the number.`;
      const blank = papers.find((p) => counts[p] == null); if (blank) return `Count the ${PAPERS[blank]} spares first. Tap − if there are none.`;
      return null; };
    const close = openSheet(moment === 'start' ? 'Spares on board?' : 'Spares left?',
      h('p', { class: 'muted' }, moment === 'start' ? 'How many more papers do you have than the sheets need?' : 'How many spare papers are left over?'),
      ...papers.flatMap((p) => [stepper(() => counts[p], (v) => { counts[p] = v; }, `${PAPERS[p]}: good spares`, 'good'), stepper(() => damaged[p], (v) => { damaged[p] = v; }, `${PAPERS[p]}: damaged or poor`, 'dmg')]),
      h('p', { class: 'small muted', style: 'margin:4px 0 0' }, `Good spares are extras you could deliver. Damaged or poor-quality ones are put aside: count them on their own line, not as spares.${must ? ' Tap − if there are none.' : ''}`),
      moment === 'end' ? h('div', { class: 'stan-card-h', style: 'margin-top:14px' }, 'Did any spares go to someone?') : null,
      moment === 'end' ? peopleBox : null,
      h('div', { class: 'stan-card-h', style: 'margin-top:14px' }, moment === 'start' ? 'What’s on the odometer?' : 'And the odometer now?'),
      h('p', { class: 'small muted', style: 'margin:2px 0 6px' }, must ? (moment === 'start' ? 'The big kilometres number on the dash. You need it in before you can start the run.' : 'The big kilometres number on the dash. It’s needed to finish your shift.') : 'The big kilometres number on the dash. Leave it blank if you’d rather not.'),
      odo, err,
      h('button', { class: 'btn primary big', style: 'margin-top:14px', onclick: async () => { const why = bad(); if (why) { err.textContent = why; err.hidden = false; odo.focus(); return; } saved = true; if (must) odoSet(moment === 'start' ? 'stb.odo.start' : 'stb.odo.end', { km: parseInt(String(odo.value).replace(/\D/g, ''), 10) }); close(); try { await app.store.saveSpares(spareRow({ date: nzToday(), moment, counts, damaged, odometer: odo.value, given: [...given.entries()].map(([to, n]) => ({ to, n })) })); toast('Spares noted. Thanks!', null, { stan: 'wave' }); } catch { toast('Couldn’t save the spares.'); } } }, 'Save'),
      must ? (moment === 'start' ? h('button', { class: 'btn big', style: 'margin-top:8px', onclick: () => close() }, 'Not leaving yet') : null) : h('button', { class: 'btn big', style: 'margin-top:8px', onclick: () => close() }, 'Skip'));
    const sheetEl = [...document.querySelectorAll('.sheet')].pop();
    return await new Promise((ok) => { const iv = setInterval(() => { if (!sheetEl?.isConnected) { clearInterval(iv); ok(saved); } }, 150); });
  } catch { return true; /* if the question itself can't be shown, it must not trap anyone */ }
}
// ---- The notice board (decision 0041) ----
const noticeWhen = (iso) => new Date(iso).toLocaleString('en-NZ', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
const memberNames = () => (app.crew || []).filter((c) => !c.extra).map((c) => c.name);
function writeNotice(after) {
  const text = h('textarea', { rows: 4, maxlength: 500, placeholder: 'e.g. Papers will be late tomorrow, about 2:45.', 'aria-label': 'Your note' });
  const others = memberNames().filter((n) => n !== app.me.name); const to = new Set(); let keep = 'days';
  const toRow = h('div', { class: 'who-row' }); const keepRow = h('div', { class: 'who-row' }); const msg = h('p', { class: 'small muted' }, 'Stan shows it when they next open the app. For anything urgent, ring or text as well.');
  const draw = () => {
    toRow.replaceChildren(h('button', { class: `btn who-btn ${to.size ? '' : 'on'}`, 'aria-pressed': String(!to.size), onclick: () => { to.clear(); draw(); } }, `${to.size ? '' : '✓ '}Everyone`),
      ...others.map((n) => h('button', { class: `btn who-btn ${to.has(n) ? 'on' : ''}`, 'aria-pressed': String(to.has(n)), onclick: () => { if (to.has(n)) to.delete(n); else to.add(n); draw(); } }, `${to.has(n) ? '✓ ' : ''}${n}`)));
    keepRow.replaceChildren(...[['days', `For ${NOTICE_DAYS} days`], ['forever', 'Until I remove it'], ['pin', '📌 Pin as a rule']].map(([k, label]) => h('button', { class: `btn who-btn ${keep === k ? 'on' : ''}`, 'aria-pressed': String(keep === k), onclick: () => { keep = k; draw(); } }, `${keep === k ? '✓ ' : ''}${label}`)));
  };
  draw();
  const close = openSheet('Leave a note', text,
    h('div', { class: 'stan-card-h', style: 'margin-top:10px' }, 'Who is it for?'), toRow,
    h('div', { class: 'stan-card-h', style: 'margin-top:10px' }, 'Keep it up'), keepRow, msg,
    h('button', { class: 'btn primary big', onclick: async (e) => {
      const body = cleanNotice(text.value); if (!body) { msg.textContent = 'Write the note first.'; msg.className = 'small bad'; return; }
      e.currentTarget.disabled = true;
      try { await app.store.addNotice({ body, to_names: [...to], expires_at: expiryFor(keep === 'pin' ? 'forever' : keep), pinned: keep === 'pin' }); close(); toast(`Posted. ${to.size ? listNames([...to]) : 'Everyone'} will see it when they next open the app.`, null, { stan: 'wave' }); after?.(); }
      catch (err) { msg.textContent = `Couldn’t post it: ${err.message}. Check the signal and try again.`; msg.className = 'small bad'; e.currentTarget.disabled = false; }
    } }, 'Post it'));
}
function openBoard(data, refresh, todayRuns = []) {
  const mine = boardFor(data.notices, app.me.name); const people = memberNames();
  const card = (n) => { const s = seenBy(n, data.seen, people); const own = n.from_name === app.me.name;
    return h('div', { class: `nb-note ${n.pinned ? 'nb-pinned' : ''}` }, h('div', { class: 'nb-from' }, `${own ? 'You' : n.from_name} · ${noticeWhen(n.created_at)}${n.to_names?.length ? ` · for ${listNames(n.to_names)}` : ''}`), h('p', null, n.body),
      h('div', { class: 'small muted' }, [s.seen.length ? `Seen by ${listNames(s.seen)}` : null, s.waiting.length ? `not yet ${listNames(s.waiting)}` : null].filter(Boolean).join('; ') || 'Nobody to show it to yet', n.pinned || n.expires_at ? '' : ' · stays until removed'),
      own || app.me.role === 'dispatcher' ? h('button', { class: 'link small danger', onclick: async () => { try { await app.store.removeNotice(n.id); close(); toast('Note taken down.'); refresh(); } catch (e) { toast(`Couldn’t take it down: ${e.message}`); } } }, 'Take it down') : null); };
  const rules = mine.filter((n) => n.pinned); const notes = mine.filter((n) => !n.pinned);
  const morning = h('div');
  const close = openSheet('Notice board',
    rules.length ? h('div', { class: 'stan-card-h' }, 'How we do things') : null,
    rules.length ? h('div', { class: 'nb-list' }, rules.map(card)) : null,
    morning,
    rules.length || notes.length ? h('div', { class: 'stan-card-h' }, 'Notes') : null,
    notes.length ? h('div', { class: 'nb-list' }, notes.map(card)) : h('p', { class: 'muted' }, 'No notes at the moment.'),
    h('button', { class: 'btn primary big', style: 'margin-top:12px', onclick: () => { close(); writeNotice(refresh); } }, 'Leave a note'));
  // This morning, worked out from the ticks and the spare counts: nobody has to type it.
  (async () => {
    try {
      const today = nzToday(); const runs = todayRuns.filter((r) => r.delivery_date === today && ((r.done || 0) > 0 || r.closed_at));
      if (!runs.length) return;
      const [sp, w, rows, dl] = await Promise.all([import('./spares.js'), import('./watch.js'), app.store.loadSpares().catch(() => []), app.store.getSetting('deadlines').catch(() => null)]);
      const lines = sp.morningLines(runs.map((r) => ({ route: r.route, finishedAt: deadlineFinishedAt(r) })), w.deadlineFor(today, dl || undefined).at, (t) => new Date(t).toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' }));
      const spares = sp.spareText(sp.spareDay(rows, today));
      morning.replaceChildren(h('div', { class: 'stan-card-h' }, 'This morning'), h('div', { class: 'nb-note nb-morning' },
        h('ul', null, lines.map((l) => h('li', { class: l.late ? 'late' : '' }, h('b', null, l.name), ` ${l.text}`))),
        h('div', { class: 'small muted' }, spares ? `Spares: ${spares}` : 'Spares: not counted yet')));
    } catch { /* the notes are what matter */ }
  })();
}
/** The Notice board button on the Runs page; Stan pops up with any notes this person hasn't acknowledged. */
function noticeSlot() {
  const slot = h('div', { class: 'notice-slot' });
  if (!app.me?.name) { slot._update = () => {}; return slot; }
  let data = { notices: [], seen: [] }; let showing = false;
  const draw = () => { const n = boardFor(data.notices, app.me.name).length; slot.replaceChildren(h('button', { class: 'btn notice-btn', onclick: () => openBoard(data, load, app.todayRuns || []) }, '📌 Notice board', n ? h('span', { class: 'notice-count' }, String(n)) : null)); };
  const pop = (tries = 0) => {
    const unread = unreadFor(data.notices, data.seen, app.me.name);
    if (!unread.length || showing || !slot.isConnected) return;
    if (document.querySelector('.sheet-backdrop')) { if (tries < 80) setTimeout(() => pop(tries + 1), 1500); return; }   // wait for the plan (or anything else) to be closed
    showing = true; stanMoment(unread.some((n) => n.pinned) ? 'note.rule' : 'note.new');
    const close = openSheet(unread.length > 1 ? `${unread.length} notes for you` : 'A note for you',
      h('div', { class: 'plan-hello' }, stan({ pose: 'wave', size: 64 }), h('div', { class: 'plan-who' }, unread.length > 1 ? 'The family left you some notes.' : `${unread[0].from_name} left ${unread[0].to_names?.length ? 'you' : 'everyone'} a note.`)),
      h('div', { class: 'nb-list' }, unread.map((n) => h('div', { class: 'nb-note' }, h('div', { class: 'nb-from' }, `${n.from_name} · ${noticeWhen(n.created_at)}`), h('p', null, n.body)))),
      h('button', { class: 'btn primary big', onclick: async () => { const ids = unread.map((n) => n.id); close(); showing = false; data = { ...data, seen: [...data.seen, ...ids.map((id) => ({ notice_id: id, user_name: app.me.name }))] }; try { await app.store.markNoticesSeen(ids); } catch { /* kept on this phone, sent later */ } } }, 'Got it'));
    const watch = setInterval(() => { if (!document.querySelector('.sheet-backdrop')) { clearInterval(watch); showing = false; } }, 1000);   // closed with ✕: not acknowledged, so it comes back next time
  };
  const load = async () => { try { if (!app.crew) app.crew = await app.store.crewList().catch(() => []); data = await app.store.loadNotices(); } catch { /* keep what we have */ } if (slot.isConnected) { draw(); pop(); } };
  draw();
  slot._update = () => { load(); };
  return slot;
}
// ---- Stan's day plan, and drivers and helpers (decision 0040) ----
const dayLabel = (date) => new Intl.DateTimeFormat('en-NZ', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
const listNames = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0] || '');
/** Going on duty (decisions 0040, 0041). A driver must say who is with them, then whether they're prepping or ready to go.
 *  A helper says who is driving. If the drivers-and-helpers list isn't known, it's one tap as before. */
function startShift(rerender, todayRuns = []) {
  const fix = quietFix();
  const crew = app.crew || [];
  const me = crew.find((c) => c.name === app.me?.name);
  if (!me) { (async () => { noteDuty('on_duty', {}, await fix); rerender(); })(); return; }
  const today = app.plan?.today ? app.plan.part : null;
  // A new driver (decision 0065): the driver course and its practice first. Until then they can come along as a helper.
  if (me.crew === 'driver' && !app.training && app.trainingSync && !startShift.waited) { startShift.waited = true; Promise.race([app.trainingSync, new Promise((ok) => setTimeout(ok, 4000))]).then(() => startShift(rerender, todayRuns)); return; }
  const tr = globalThis.__stbTraining || app.training;   // (tests can hand one in, like __stbLocation)
  const left = me.crew === 'driver' && tr?.needs ? tr.left || [] : [];
  if (left.length && !startShift.asHelper) {
    const close = openSheet('Driver training first',
      h('div', { class: 'plan-hello' }, stan({ pose: 'wave', size: 64 }), h('div', { class: 'plan-who' }, 'Before your first run as a driver, do the driver course in Stan’s School and its practice in Sandbox Stan.')),
      h('p', { class: 'muted' }, `Still to do: ${left.map(trainingLabel).join(', ')}.`),
      h('button', { class: 'btn primary big', onclick: () => { close(); location.href = new URL('learn/?course=driver', SITE).href; } }, 'Open Stan’s School'),
      h('button', { class: 'btn big', style: 'margin-top:8px', onclick: () => { close(); startShift.asHelper = true; try { startShift(rerender, todayRuns); } finally { startShift.asHelper = false; } } }, 'Come along as a helper today'));
    return;
  }
  if (me.crew === 'helper' || startShift.asHelper) {
    const drivers = crew.filter((c) => c.crew === 'driver' && c.name !== app.me?.name).map((c) => c.name);
    if (!drivers.length) { (async () => { noteDuty('on_duty', {}, await fix); rerender(); })(); return; }
    const planned = today?.role === 'helper' ? today.driver : null;
    const close = openSheet('Who’s driving?',
      h('p', { class: 'muted' }, 'Tap who you’re helping this morning.'),
      h('div', { class: 'who-row' }, drivers.map((n) => h('button', { class: `btn big who-btn ${n === planned ? 'primary' : ''}`, onclick: async () => { close(); noteDuty('on_duty', { driver: n }, await fix); rerender(); } }, n))));
    return;
  }
  const picked = new Set((today?.role === 'driver' ? today.helpers : []));
  let alone = false;
  const row = h('div', { class: 'who-row' }); const next = h('div', { class: 'who-next' });
  const names = () => [...new Set([...crew.filter((c) => c.crew === 'helper' && c.name !== app.me.name).map((c) => c.name), ...picked])];
  const begin = async (prepped) => {
    close();
    const helpers = alone ? [] : names().filter((n) => picked.has(n));
    const t = Date.now(); const f = await fix;
    noteDuty('on_duty', { helpers, device_time: new Date(t).toISOString() }, f);
    rerender();
    if (prepped) leaveDepot(todayRuns, rerender);
  };
  const draw = () => {
    const ok = alone || picked.size > 0;
    row.replaceChildren(
      ...names().map((n) => h('button', { class: `btn big who-btn ${picked.has(n) ? 'on' : ''}`, 'aria-pressed': String(picked.has(n)), onclick: () => { if (picked.has(n)) picked.delete(n); else { picked.add(n); alone = false; } draw(); } }, `${picked.has(n) ? '✓ ' : ''}${n}`)),
      h('button', { class: 'btn big who-btn who-other', onclick: () => {
        const input = h('input', { type: 'text', maxlength: 30, placeholder: 'Their name', 'aria-label': 'Helper’s name', autocapitalize: 'words' });
        const add = () => { const n = input.value.replace(/\s+/g, ' ').trim().slice(0, 30); if (!n) return; const same = names().find((x) => x.toLowerCase() === n.toLowerCase()) || n; picked.add(same); alone = false; if (same === n) app.store.addHelperName(n).then(() => { if (!app.crew.some((c) => c.name === n)) app.crew = [...app.crew, { name: n, crew: 'helper', extra: true }]; }).catch(() => {}); draw(); };
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });
        row.append(h('div', { class: 'who-add' }, input, h('button', { class: 'btn primary', onclick: add }, 'Add'))); input.focus();
      } }, 'Other…'),
      h('button', { class: `btn big who-btn who-alone ${alone ? 'on' : ''}`, 'aria-pressed': String(alone), onclick: () => { alone = !alone; if (alone) picked.clear(); draw(); } }, `${alone ? '✓ ' : ''}Just me`));
    next.replaceChildren(
      h('p', { class: 'muted who-hint' }, ok ? 'Where are you up to?' : 'Tap who’s helping, or Just me, to carry on.'),
      h('button', { class: 'btn primary big', disabled: ok ? null : true, onclick: () => begin(false) }, 'Prepping at the depot'),
      h('button', { class: 'btn big', style: 'margin-top:8px', disabled: ok ? null : true, onclick: () => begin(true) }, 'Prepped: starting the run'));
  };
  const hello = `name.${String(app.me.name).toLowerCase()}`; stanMoment('duty.on', { force: true, before: STAN_LINES[hello] ? [hello] : [] });
  const close = openSheet('Who’s with you?', row, next);
  draw();
}
/** A training item in words, for the "Driver training first" sheet. */
const trainingLabel = (item) => { const [k, id] = item.split(':'); return k === 'course' ? `the ${COURSES[id]?.title.toLowerCase() || id} course` : `practice: ${TASKS[id]?.title.toLowerCase() || id}`; };
/** What Stan says about the plan: shown once per plan, and again from the plan card. */
function openPlan({ row, part, today, lined }) {
  const p = row.plan; const name = app.me.name; const when = today ? 'today' : row.delivery_date === nzDay(1) ? 'tomorrow' : dayLabel(row.delivery_date);
  const t = app.planClock;
  const who = part.role === 'driver' ? (part.helpers.length ? `You’re driving, with ${listNames(part.helpers)} helping.` : 'You’re driving on your own.') : `You’re helping ${part.driver}.`;
  const main = part.runs.filter((r) => !r.during);
  const setUp = [
    part.runs.length ? (today && lined ? `Your runs are lined up in this order: ${part.runs.map((r) => r.name.replace('Run ', '')).join(' → ')}. Tap Continue to start.` : `${today ? 'When the run sheets are in' : 'In the morning'}, your runs will be lined up in this order: ${part.runs.map((r) => r.name.replace('Run ', '')).join(' → ')}.`) : null,
    part.role === 'driver' && part.helpers.length ? `When you tap On duty I’ll ask who’s with you. ${listNames(part.helpers)} ${part.helpers.length > 1 ? 'are' : 'is'} already ticked. Then tap Prepping at the depot, and Leaving the depot now when you drive off.` : null,
    part.role === 'driver' && !part.helpers.length ? 'I’ve allowed time at the depot for folding and bagging before you leave.' : null,
    part.role === 'helper' ? `${part.driver} drives. You fold and bag on the way, and take the letterboxes on your side.` : null,
    ...part.runs.filter((r) => r.share).map((r) => `${r.name} opens in ${r.share.order} on both phones. ${part.role === 'driver' ? 'You start' : `${part.driver} starts`} at the ${r.share.end}, ${r.share.with} at the ${r.share.end === 'top' ? 'bottom' : 'top'}. Follow Next and you’ll meet part-way.`),
    ...(p.news || [])].filter(Boolean);
  const close = openSheet('Stan’s plan',
    h('div', { class: 'plan-pop' },
      h('div', { class: 'plan-hello' }, stan({ pose: 'point', size: 72 }), h('div', null, h('div', { class: 'plan-hi' }, `${name}, here’s the plan for ${when}.`), h('div', { class: 'plan-who' }, who))),
      h('div', { class: 'plan-times' },
        h('div', null, h('span', null, 'At the depot by'), h('b', null, t(part.depotAt))),
        h('div', null, h('span', null, 'First paper by'), h('b', null, t(part.firstPaperAt))),
        h('div', null, h('span', null, 'All done by'), h('b', null, t(part.finishAt)))),
      p.deadline ? h('p', { class: 'muted plan-dl' }, `The deadline is ${t(p.deadline)}. ${main.length > 1 ? `${main.length} runs` : 'One run'}${part.runs.length > main.length ? `, with ${listNames(part.runs.filter((r) => r.during).map((r) => r.name))} dropped off on the way` : ''}.`) : null,
      h('ol', { class: 'plan-runs' }, part.runs.map((r) => h('li', null, h('b', null, r.name), h('span', null, r.during ? `on the way through ${r.duringName}` : `${t(r.startAt)} to ${t(r.finishAt)}`, r.share ? h('span', { class: 'plan-share' }, `with ${r.share.with}, from the ${r.share.end}`) : null)))),
      row.note ? h('p', { class: 'plan-note' }, `${row.updated_by || 'Dispatch'} says: ${row.note}`) : null,
      setUp.length ? h('div', { class: 'plan-setup' }, h('div', { class: 'stan-card-h' }, 'What I’ve set up'), h('ul', null, setUp.map((x) => h('li', null, x)))) : null,
      h('button', { class: 'btn primary big', onclick: () => close() }, 'Got it')));
}
const nzDay = (plus = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Auckland' }).format(new Date(Date.now() + plus * 864e5));
/** The plan card on the Runs page. update(runs) is called each time the runs are listed. */
function planSlot(redrawDuty) {
  const slot = h('div', { class: 'plan-slot' });
  if (!app.me?.name) { slot._update = async () => {}; return slot; }
  const loaded = (async () => {
    try {
      const [mod, plans, crew] = await Promise.all([import('./dayplan.js'), app.store.loadDayPlans(), app.store.crewList().catch(() => [])]);
      app.crew = crew; try { localStorage.setItem('stb.myrole', JSON.stringify({ name: app.me?.name, driver: crew.some((c) => c.name === app.me?.name && c.crew === 'driver') })); } catch { /* private mode */ }
      app.planClock = mod.clockTime; app.planPace = mod.paceAgainstPlan;
      const row = plans.find((p) => mod.myPart(p.plan, app.me.name));
      return row ? { row, part: mod.myPart(row.plan, app.me.name) } : null;
    } catch { return null; }
  })();
  let popped = false;
  slot._update = async (runs) => {
    const got = await loaded; app.plan = null;
    if (!got || !slot.isConnected) return;
    try {
      const { row, part } = got; const today = row.delivery_date === nzToday();
      const day = runs.filter((r) => r.delivery_date === row.delivery_date);
      const mine = part.runs.map((p) => day.find((r) => r.route === p.route)).filter(Boolean);
      if (today && ((mine.length && mine.every(runComplete)) || Date.now() > part.finishAt + 3 * 3600e3)) { slot.replaceChildren(); return; }
      if (today && mine.length && !myRuns().length) { setMyRuns(mine.map((r) => r.id)); redrawDuty(runs); }
      const lined = today && mine.length > 0 && myRuns().join() === mine.map((r) => r.id).join();
      const info = { row, part, today, lined }; app.plan = info;
      const t = app.planClock;
      slot.replaceChildren(h('button', { class: 'plan-card', onclick: () => openPlan(info) },
        stan({ pose: 'point', size: 48 }),
        h('div', { class: 'plan-card-body' },
          h('div', { class: 'stan-card-h' }, `Stan’s plan for ${today ? 'today' : row.delivery_date === nzDay(1) ? 'tomorrow' : dayLabel(row.delivery_date)}`),
          h('div', { class: 'plan-card-main' }, part.role === 'driver' ? `Depot by ${t(part.depotAt)} · first paper by ${t(part.firstPaperAt)}` : `Helping ${part.driver} · depot by ${t(part.depotAt)}`),
          h('div', { class: 'plan-card-sub' }, `${part.runs.map((r) => r.name.replace('Run ', '')).join(' → ')} · done by ${t(part.finishAt)}`)),
        h('span', { class: 'rt-go' }, 'See')));
      const stamp = `${row.delivery_date}|${row.updated_at}`; const key = `stb.plan.seen.${app.me.name}`;
      if (!popped && pref(key, '') !== stamp && !document.querySelector('.sheet-backdrop')) { popped = true; try { localStorage.setItem(key, stamp); } catch { /* private mode */ } stanMoment('plan.show'); openPlan(info); }
    } catch { slot.replaceChildren(); }
  };
  return slot;
}
/** The duty card on the Runs page: On duty button, or the shift timer and where I am. */
function dutyCard(todayRuns, rerender) {
  const st = duty();
  const card = h('section', { class: `duty-card ${st?.onDuty ? 'on' : 'off'}`, 'aria-live': 'polite' });
  const mine = myRuns().map((id) => todayRuns.find((r) => r.id === id)).filter(Boolean);
  const mineRow = mine.length ? h('div', { class: 'my-runs' },
    h('span', null, `My runs: ${mine.map((r) => `${runComplete(r) ? '✓ ' : ''}${shortRoute(r.route)}`).join(' → ')}`),
    mine.some((r) => !runComplete(r)) ? h('button', { class: 'btn small primary', onclick: () => { location.hash = `#/r/${mine.filter((r) => !runComplete(r)).map((r) => r.id).join('+')}`; } }, 'Continue') : null) : null;
  const pickBtn = todayRuns.length ? h('button', { class: 'btn', onclick: () => openMyRuns(todayRuns, rerender) }, mine.length ? 'Change my runs' : 'Choose my runs') : null;
  if (!st?.onDuty) {
    // First time ever: Stan says hello and explains (once; after the first On duty he steps back).
    const firstTime = stanOn() && !(() => { try { return localStorage.getItem('stb.duty'); } catch { return null; } })();
    const hint = h('p', { class: 'muted duty-hint' }, firstTime ? 'Hi, I’m Stan! Tap On duty when you get to the depot, and I’ll count your time from there, sorting and loading too.' : 'Tap when you get to the depot. It counts sorting and loading too.');
    card.append(...[h('div', { class: 'duty-state' }, 'Off duty'), firstTime ? h('div', { class: 'duty-hello' }, stan({ pose: 'wave', size: 44 }), hint) : hint,
      h('button', { class: 'btn primary big duty-btn', onclick: () => startShift(rerender, todayRuns) }, 'On duty'),
      streakLine(),
      // Before the shift the tiles below start a run, so the order only needs a small Change beside it; Continue shows once something is ticked.
      ...(mine.length && !mine.some((r) => r.done) ? [h('div', { class: 'my-runs' }, h('span', null, `My runs: ${mine.map((r) => shortRoute(r.route)).join(' → ')}`),
        h('button', { class: 'btn small', 'aria-label': 'Change my runs', onclick: () => openMyRuns(todayRuns, rerender) }, 'Change'))] : [mineRow, pickBtn])].filter(Boolean));
    // At the depot already? Say so (only if GPS is already allowed, and the depot is set in Dispatch).
    app.store.getSetting('depot').then(async (dep) => {
      if (!dep?.lat) return;
      const f = await quietFix();
      if (f && distanceM(f, dep) <= (dep.radius_m || 150) + Math.min(f.acc || 0, 100)) { hint.textContent = 'You’re at the depot. Tap On duty to start your shift.'; card.classList.add('at-depot'); }
    }).catch(() => {});
    return card;
  }
  const start = shiftStart(app.store.myDuty());
  const where = st.run_id ? todayRuns.find((r) => r.id === st.run_id) : null;
  // On the run: the top of the page is the run you're on, how far through it you are, and one button to carry on (decision 0049).
  const todo = mine.filter((r) => !runComplete(r));
  const now = st.state === 'on_run' ? (where && !runComplete(where) ? where : todo[0]) : null;
  let hero = null;
  if (now) {
    const stops = now.summary?.lines || 0; const done = Math.min(now.done || 0, stops);
    const planRun = app.plan?.today ? app.plan.part.runs.find((x) => x.route === now.route) : null;
    const pace = planRun && app.planPace ? app.planPace(planRun, done, stops, Date.now()) : null;
    const rest = mine.includes(now) ? todo.slice(todo.indexOf(now)).concat(todo.slice(0, Math.max(0, todo.indexOf(now)))) : [now];
    hero = h('div', { class: 'hero-now' },
      h('div', { class: 'hero-top' }, h('span', { class: 'hero-k' }, mine.includes(now) ? `Now · run ${mine.indexOf(now) + 1} of ${mine.length}` : 'Now'),
        pace ? h('span', { class: `hero-pace ${pace.late ? 'late' : ''}` }, pace.text) : null),
      h('div', { class: 'hero-run' }, h('b', null, shortRoute(now.route)), h('span', null, `${done} of ${stops}`)),
      h('div', { class: 'bar hero-bar' }, h('i', { style: `width:${stops ? Math.round((100 * done) / stops) : 0}%` })),
      h('button', { class: 'btn primary big hero-go', onclick: () => { location.hash = `#/r/${rest.map((r) => r.id).join('+')}`; } }, `${done ? 'Continue' : 'Start'} ${shortRoute(now.route)}`));
  }
  const trail = hero && mine.length ? h('div', { class: 'my-runs' }, h('span', null, `My runs: ${mine.map((r) => `${runComplete(r) ? '✓ ' : ''}${shortRoute(r.route)}`).join(' → ')}`)) : mineRow;
  const timer = h('span', { class: 'duty-timer' }, clock(Date.now() - start));
  card.append(...[
    h('div', { class: 'duty-state' }, h('span', null, `${DUTY_LABEL[st.state] || 'On duty'}${where ? `: ${shortRoute(where.route)}` : ''}`), timer),
    h('p', { class: 'muted duty-hint' }, `Since ${fmtTime(new Date(start).toISOString())}.${st.state === 'on_run' ? '' : ' It switches to On the run when you drive off or tick your first stop.'}`),
    // A standing rule while on duty (Lisa's idea, 22 Nov 2026; decision 0075).
    h('p', { class: 'small bags-tip' }, '\u267b\ufe0f Bags: none go to waste. Collect old ones from properties to reuse, and never put a bag in a letterbox.'),
    st.state === 'on_duty' && (app.crew || []).some((c) => c.name === app.me?.name && c.crew === 'driver')
      ? h('button', { class: 'btn primary big leave-btn', onclick: () => leaveDepot(todayRuns, rerender) }, 'Leaving the depot now') : null,
    hero, trail, etaRow(), h('div', { class: 'duty-actions' }, pickBtn, h('button', { class: 'btn', onclick: () => goOffDuty(rerender) }, 'Off duty'))].filter(Boolean));
  card._timer = setInterval(() => { timer.textContent = clock(Date.now() - start); }, 10000);
  return card;
}
/** "Finish about 6:35 am", from the run screen's latest guess (kept for 20 minutes). */
function etaRow() {
  try {
    const e = JSON.parse(pref('stb.eta', 'null'));
    if (!e || Date.now() - e.saved > 20 * 60000 || e.at < Date.now()) return null;
    return h('div', { class: 'duty-eta' }, `Finish about ${fmtTime(new Date(e.at).toISOString())}`);
  } catch { return null; }
}
/** Pick today's runs in the order you'll do them; the app moves on to the next one by itself. */
function openMyRuns(todayRuns, done) {
  let order = myRuns().filter((id) => todayRuns.some((r) => r.id === id));
  const list = h('div', { class: 'myruns-pick' });
  const draw = () => list.replaceChildren(...[...todayRuns].sort((a, b) => a.route.localeCompare(b.route)).map((r) => {
    const n = order.indexOf(r.id) + 1;
    return h('button', { class: `btn big myrun ${n ? 'on' : ''}`, 'aria-pressed': String(!!n),
      onclick: () => { order = n ? order.filter((x) => x !== r.id) : [...order, r.id]; draw(); } },
    h('span', { class: 'myrun-n' }, n ? String(n) : ''), `${shortRoute(r.route)}${runComplete(r) ? ' (done)' : ''}`);
  }));
  draw();
  // Named route setups (Zaph's idea, 17 Nov 2026; decision 0075): one tap picks a saved set of runs, in its order.
  const setups = h('div', { class: 'setups' });
  const mayDrop = (su) => su.created_by === app.me?.name || app.me?.role === 'dispatcher';
  const drawSetups = (all) => setups.replaceChildren(...(all || []).map((su) => {
    const ids = su.routes.map((rt) => todayRuns.find((r) => r.route === rt)?.id).filter(Boolean);
    return h('span', { class: 'setup-chip' },
      h('button', { class: 'btn', disabled: !ids.length, title: ids.length ? '' : 'None of these runs are on today', onclick: () => { order = ids; draw(); } },
        h('b', null, su.name), ` ${su.routes.map(shortRoute).join(' → ')}`),
      mayDrop(su) ? h('button', { class: 'icon-btn setup-x', 'aria-label': `Delete ${su.name}`, onclick: async () => {
        if (!confirm(`Delete “${su.name}” for everyone?`)) return;
        try { drawSetups(await app.store.dropSetup(su.id)); } catch (e) { toast(`Couldn’t delete: ${e.message}`); } } }, '✕') : null);
  }));
  app.store.loadSetups().then(drawSetups).catch(() => {});
  const saveSetup = async () => {
    if (!order.length) { toast('Tap your runs first, then save them.'); return; }
    const name = (prompt('Name these runs, e.g. “Dad’s Route”') || '').trim().slice(0, 40); if (!name) return;
    const routes = order.map((id) => todayRuns.find((r) => r.id === id)?.route).filter(Boolean);
    try { drawSetups(await app.store.saveSetup(name, routes)); toast(`Saved “${name}”. Anyone can pick it here.`); } catch (e) { toast(`Couldn’t save: ${e.message}`); }
  };
  const close = openSheet('My runs today',
    setups,
    h('p', { class: 'muted' }, 'Tap your runs in the order you’ll do them. When one is finished, the app moves on to the next.'),
    list,
    h('button', { class: 'btn', style: 'margin-top:8px', onclick: saveSetup }, 'Save these as a named route…'),
    h('button', { class: 'btn primary big', style: 'margin-top:10px', onclick: () => {
      setMyRuns(order);
      close();
      const left = order.filter((id) => !runComplete(todayRuns.find((r) => r.id === id) || {}));
      if (left.length) location.hash = `#/r/${left.join('+')}`; else done?.();
    } }, 'Start my runs'),
    order.length ? h('button', { class: 'btn big', style: 'margin-top:8px', onclick: () => { setMyRuns([]); close(); done?.(); } }, 'Clear my runs') : null);
}

let homeTab = 'current'; // Runs to do | History (stays put while the app is open)
// Late magazines (decision 0104, Mike 16 Dec 2026): a magazine that missed the cutoff is taken off the
// morning's runs and either rolls to the next day (same run, in its usual place) or goes on a Special run
// later the same day, made from that magazine on any or all of the day's runs. Anyone on a run can do it,
// with a reason code like a couldn't-deliver reason (Mike, 16 Dec 2026: "a driver needs to be able to do
// that directly"), for the whole run or just one stop. Undo: the person who did it, or a dispatcher.
async function openLate(date, dayRuns, after, opts = {}) {
  const src = dayRuns.filter((r) => !isSpecialRoute(r.route));
  let data; let items;
  try { [data, items] = await Promise.all([app.store.loadRuns(src.map((r) => r.id)), app.store.loadLate([date])]); } catch (e) { toast(`Couldn’t open the runs just now: ${e.message}`); return; }
  const boss = app.store.mode !== 'shared' || app.me.role === 'dispatcher';
  const mine = items.filter((x) => x.from_date === date);
  const stopKeys = opts.keys ? new Set(opts.keys) : null;
  const pick = { scope: stopKeys ? 'stop' : 'run', reason: stopKeys ? 'short' : 'not_at_depot', pub: null, routes: new Set() };
  const magsNow = () => magazinesOn(data, items, pick.scope === 'stop' ? stopKeys : null).filter((m) => !opts.routes || Object.keys(m.byRoute).some((r) => opts.routes.includes(r)));
  const choose = (pub) => { const m = magsNow().find((x) => x.pub === pub) || magsNow()[0]; pick.pub = m?.pub || null; pick.routes = new Set(Object.keys(m?.byRoute || {}).filter((r) => !opts.routes || opts.routes.includes(r))); };
  choose(null);
  const form = h('div', { class: 'late-form' });
  const drawForm = (close) => {
    const mags = magsNow(); const m = mags.find((x) => x.pub === pick.pub);
    const scopeRow = stopKeys ? choiceRow('Which stops', [['stop', opts.label || 'Just this stop'], ['run', 'The whole run']], pick.scope, (v) => { pick.scope = v; choose(pick.pub); drawForm(close); }) : null;
    if (!m) { form.replaceChildren(scopeRow || '', h('p', { class: 'muted' }, mine.length ? 'No other magazines to move here.' : stopKeys && pick.scope === 'stop' ? 'No magazine at this stop.' : `No magazines on ${dayName(date)}’s runs.`)); return; }
    const chosen = Object.entries(m.byRoute).filter(([r]) => pick.routes.has(r));
    const copies = chosen.reduce((t, [, x]) => t + x.copies, 0);
    const go = async (mode) => {
      if (!chosen.length) { toast('Pick at least one run.'); return; }
      const routes = src.map((r) => r.route).filter((r) => pick.routes.has(r) && m.byRoute[r]);
      try {
        const loaded = await app.store.loadSequences(routes);
        const seqs = Object.fromEntries(routes.map((r) => [r, app.store.sharedSequence?.(r) || loaded[r]]));
        const item = makeLateItem({ fromDate: date, pub: m.pub, mode, routes, runs: data, by: app.me.name, reason: pick.reason, keys: pick.scope === 'stop' ? stopKeys : null,
          specialRoute: mode === 'special' ? nextSpecialRoute(dayRuns.map((r) => r.route)) : null });
        const saved = await app.store.saveLate(item, { seqs });
        close(); after?.();
        toast(mode === 'next_day' ? `${m.pub} rolled to ${dayName(saved.to_date)}: ${copies} cop${copies === 1 ? 'y goes' : 'ies go'} on the same run${routes.length > 1 ? 's' : ''}, in the usual place.` : `${specialName(saved.special_route)} made: ${copies} ${m.pub} for later today. It’s on the Runs page.`);
      } catch (e) { toast(`Couldn’t save that: ${e.message}`); }
    };
    form.replaceChildren(
      scopeRow || '',
      mags.length > 1 ? choiceRow('Magazine', mags.map((x) => [x.pub, `${x.pub} (${x.copies})`]), pick.pub, (v) => { choose(v); drawForm(close); }) : h('p', null, h('b', null, m.pub), ` · ${m.copies} cop${m.copies === 1 ? 'y' : 'ies'} to ${m.stops} address${m.stops === 1 ? '' : 'es'}`),
      h('div', { class: 'late-runs' }, h('div', { class: 'choice-label' }, 'Why is it late?'),
        h('div', { class: 'seg late-reasons' }, Object.entries(LATE_REASONS).map(([k, t]) => h('button', { 'aria-pressed': String(pick.reason === k), onclick: () => { pick.reason = k; drawForm(close); } }, t)))),
      pick.scope === 'stop' ? '' : h('div', { class: 'late-runs' }, h('div', { class: 'choice-label' }, 'From which runs'),
        Object.entries(m.byRoute).map(([r, x]) => h('label', { class: 'late-run' }, h('input', { type: 'checkbox', checked: pick.routes.has(r) ? '' : null, onchange: (e) => { if (e.target.checked) pick.routes.add(r); else pick.routes.delete(r); drawForm(close); } }), ` ${shortRoute(r)}: ${x.copies} cop${x.copies === 1 ? 'y' : 'ies'}, ${x.stops} stop${x.stops === 1 ? '' : 's'}`))),
      h('button', { class: 'btn primary big', disabled: chosen.length ? null : '', onclick: () => go('next_day') }, `Deliver tomorrow (${copies})`),
      h('div', { class: 'small muted' }, 'They come off today’s run and drop into the same run tomorrow, at the address’s usual place.'),
      h('button', { class: 'btn big', style: 'margin-top:10px', disabled: chosen.length ? null : '', onclick: () => go('special') }, `Special run later today (${copies})`),
      h('div', { class: 'small muted' }, 'They come off this morning’s run and go on one Special run of their own, with any others late today.'));
  };
  openSheet(opts.label ? `Late magazine · ${opts.label}` : `Late magazines · ${dayName(date)}`,
    (close) => { drawForm(close); return form; },
    (close) => (mine.length ? h('div', { class: 'menu-group late-done' }, h('div', { class: 'choice-label' }, 'Already moved'),
      mine.map((x) => h('div', { class: 'late-row' }, h('span', null, `${describeLate(x)}${x.created_by ? ` · ${x.created_by}` : ''}`), boss || x.created_by === app.me.name ? h('button', { class: 'btn small', onclick: async () => {
        if (!confirm(`Put ${x.pub} back on ${dayName(date)}’s runs${x.mode === 'special' ? ` and remove ${specialName(x.special_route)}` : ''}?`)) return;
        try { const r = await app.store.cancelLate(x.id); close(); after?.(); toast(r.kept ? `${x.pub} is back on the runs. ${specialName(x.special_route)} has ticks on it, so it stays: close it from Dispatch.` : `${x.pub} is back on ${dayName(date)}’s runs.`); } catch (e) { toast(`Couldn’t undo that: ${e.message}`); }
      } }, 'Undo') : null))) : h('div')));
}

async function viewHome() {
  loadStanVoice(); // in the background, so he's ready before the first stop
  const fileInput = h('input', { type: 'file', accept: 'application/pdf,.pdf', multiple: true, class: 'file-input', id: 'pdf' });
  fileInput.addEventListener('change', () => { if (fileInput.files.length) loadFiles([...fileInput.files]); });
  const list = h('div', null, h('p', { class: 'muted' }, 'Loading runs…'));
  const dutySlot = h('div');
  let dutyEl = null;
  const planEl = planSlot((runs) => drawDuty(runs));
  const noticeEl = noticeSlot(); let noticesAsked = false;
  const summaryEl = summarySlot(); let summaryAsked = false; let lastRuns = [];
  const onSummary = () => { if (summaryEl.isConnected) summaryEl._update(lastRuns); else document.removeEventListener('stb-summary', onSummary); };
  document.addEventListener('stb-summary', onSummary);
  const drawDuty = (runs) => {
    // Left on duty after the morning's runs were all closed? End the shift at the time the last run closed (decision 0038).
    // The last delivery ends the shift (decision 0057): when every one of my runs is done (or all of today's, if I picked none).
    const mineToday = myRuns().map((id) => runs.find((r) => r.id === id && r.delivery_date === nzToday())).filter(Boolean);
    const off = autoOffAt(app.store.myDuty(), mineToday.length ? mineToday : runs);
    if (off) {
      noteDuty('off_duty', { source: 'auto', device_time: new Date(off).toISOString() });
      toast(`${mineToday.length ? 'Your runs are' : 'All of today\u2019s runs are'} finished, so I\u2019ve put you off duty from ${new Date(off).toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' })}.`, null, { stan: 'wave' });
      if (amDriver()) odoSet('stb.odo.endDue', {});
    }
    if (amDriver() && odoGet('stb.odo.endDue') && !onDuty() && !document.querySelector('.sheet')) endOfShift(runs.filter((r) => r.delivery_date === nzToday()));
    // A helper goes off duty with their driver: the server does it; this phone catches up when it's next opened.
    if (onDuty() && !amDriver()) app.store.myServerDuty?.().then((ev) => { const last = app.store.myDuty().at(-1); if (ev && ev.state === 'off_duty' && onDuty() && (!last || Date.parse(ev.device_time) >= Date.parse(last.device_time))) { app.store.adoptDuty(ev); toast(`Your driver has finished, so you\u2019re off duty from ${new Date(ev.device_time).toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' })}.`, null, { stan: 'wave' }); drawDuty(runs); } }).catch(() => {});
    if (dutyEl?._timer) clearInterval(dutyEl._timer);
    const today = nzToday();
    dutyEl = dutyCard(runs.filter((r) => r.delivery_date === today), () => renderList());
    dutySlot.replaceChildren(dutyEl);
  };
  mount(h('div', { class: 'page home' },
    h('header', { class: 'home-top' },
      h('div', { class: 'home-brand' }, stbLogo({ height: 54, outline: !document.documentElement.classList.contains('dark') }), h('h1', null, 'Runs')),
      h('span', { class: 'who-me' }, avatar(app.me.name, 26), app.store.mode === 'shared' ? app.me.name : ''),
      h('button', { class: 'icon-btn settings-btn', 'aria-label': 'Settings', onclick: () => openSettings(fileInput) }, '⚙')),
    globalThis.__stbSandbox ? null : app.store.mode === 'demo' ? h('div', { class: 'banner' }, 'Demo mode: saved on this phone only.') : null,
    app.me.role === 'dispatcher' ? h('a', { class: 'dispatch-link', href: '#/dispatch' }, 'Dispatch dashboard ›') : null,
    fileInput,
    dutySlot,
    planEl,
    stanCardSlot(),
    h('div', { class: 'home-mini' }, noticeEl, stanChatButton('home')),
    summaryEl,
    list));

  let lateItems = [];
  async function renderList() {
    let runs;
    try { runs = await app.store.listRuns(); } catch (e) {
      list.replaceChildren(...(navigator.onLine === false ? [h('div', { class: 'empty' }, stanScene('offline', 'No signal just now. Your runs will load when it’s back.'))] : []), h('div', { class: 'banner bad' }, `Could not load runs: ${e.message}`));
      return;
    }
    app.todayRuns = runs.filter((r) => r.delivery_date === nzToday());
    lateItems = await app.store.loadLate().catch(() => []);
    drawDuty(runs);
    const todays = runs.filter((r) => r.delivery_date === nzToday()); lastRuns = todays; summaryEl._update(todays);
    planEl._update(runs).finally(() => { if (app.plan?.today && list.isConnected) { drawDuty(runs); paint(); } if (!noticesAsked) { noticesAsked = true; whenNoSheet().then(() => showWhatsNew()).then(() => noticeEl._update()); } if (!summaryAsked) { summaryAsked = true; setTimeout(async () => { if (await showSummary(todays, { settled: true })) summaryEl._update(todays); }, 1500); } });
    if (!runs.length) {
      list.replaceChildren(h('div', { class: 'empty' },
        boredStan(stanScene('no-runs', app.store.mode === 'shared' ? 'No runs yet. They load themselves from RouteSmart each evening after 7pm.' : 'No runs on this phone yet.')),
        app.store.mode === 'shared' ? h('button', { class: 'btn primary big', onclick: () => openRefetch() }, 'Get Runs now') : null,
        h('button', { class: `btn big ${app.store.mode === 'shared' ? '' : 'primary'}`, style: 'margin-top:8px', onclick: () => fileInput.click() }, 'Upload a run sheet (PDF)')));
      return;
    }
    paint();
    function paint() {
    const byDate = {};
    for (const r of runs) (byDate[r.delivery_date] ||= []).push(r);
    // After Get Runs: once every run for that day has been replaced, say what changed.
    const w = app.awaitingFetch;
    if (w) {
      const day = byDate[w.date] || [];
      const fresh = day.filter((r) => (r.updated_at || r.created_at) > w.at);
      if (day.length && fresh.length === day.length) {
        app.awaitingFetch = null;
        const changed = fresh.filter((r) => r.last_changes?.count);
        toast(changed.length
          ? `Runs updated. ${changed.map((r) => changeSummary(r.route, r.last_changes)).join(' · ')}. No changes on the others.`
          : `Runs updated ${fmtStamp(new Date().toISOString())}. No details changed.`);
      }
    }
    // Current: today's and upcoming runs not yet finished. History: finished or closed runs, and earlier days.
    const today = nzToday();
    const isCurrent = (r) => r.delivery_date >= today && !runComplete(r);
    const pick = (fn) => { const o = {}; for (const r of runs) if (fn(r)) (o[r.delivery_date] ||= []).push(r); return o; };
    const cur = pick(isCurrent); const past = pick((r) => !isCurrent(r));
    const daySection = (date, group) => {
      let rs = [...group[date]].sort((a, b) => a.route.localeCompare(b.route));
      // Today's tiles follow the morning (decision 0049): my runs first, in my order; a run dropped off inside another sits with it.
      const live = date === today && group === cur; const dst = live ? duty() : null;
      const onRun = !!dst?.onDuty && dst.state === 'on_run'; const atDepot = !!dst?.onDuty && !onRun;
      const planRuns = live && app.plan?.today ? app.plan.part.runs : [];
      const nest = {};
      if (live) {
        const mineIds = myRuns(); const pos = (r) => { const i = mineIds.indexOf(r.id); return i < 0 ? 1e6 : i; };
        rs.sort((a, b) => pos(a) - pos(b) || a.route.localeCompare(b.route));
        for (const pr of planRuns) { if (!pr.during) continue;
          const rider = rs.find((r) => r.route === pr.route); const host = rs.find((r) => r.route === pr.during);
          if (!rider || !host || (mineIds.length && mineIds.includes(rider.id) !== mineIds.includes(host.id))) continue;   // someone doing it on its own keeps it on its own
          rs = rs.filter((r) => r !== rider); rs.splice(rs.indexOf(host) + 1, 0, rider); nest[host.id] = rider; }
      }
      const riderOf = new Map(Object.entries(nest).map(([hostId, rider]) => [rider.id, rs.find((r) => String(r.id) === hostId)]));
      const byTime = (r) => { const pr = planRuns.find((x) => x.route === r.route); return pr?.finishAt && app.planClock ? ` · by ${app.planClock(pr.finishAt)}` : ''; };
      const papers = () => h('details', { class: 'papers', open: atDepot ? '' : null }, h('summary', null, `${atDepot ? 'To load' : 'To collect'}: ${rs.reduce((t, r) => t + (r.summary?.copies || 0), 0)} items`,
        rs.some((r) => r.summary?.dockets) ? `, ${rs.reduce((t, r) => t + (r.summary?.dockets || 0), 0)} dockets` : ''), paperSummary(rs, live));
      const changed = rs.filter((r) => r.last_changes?.count);
      const latest = rs.reduce((m, r) => { const t = r.updated_at || r.created_at; return t > m ? t : m; }, '');
      const auto = rs.every((r) => r.source === 'auto');
      const canLate = date >= today && rs.some((r) => !isSpecialRoute(r.route));
      const lateNow = (lateItems || []).filter((x) => x.from_date === date || x.to_date === date);
      return h('section', { class: 'date-group' },
        h('div', { class: 'date-head' }, h('h2', null, dayName(date)),
          canLate ? h('button', { class: 'btn small', onclick: () => openLate(date, rs, renderList) }, 'Late mags\u2026') : null,
          rs.length > 1 ? h('button', { class: 'btn small', onclick: () => { location.hash = `#/r/${rs.map((r) => r.id).join('+')}`; } }, 'Open all') : null),
        lateNow.length ? h('div', { class: 'late-list' }, lateNow.map((x) => h('div', { class: 'late-row' }, `\u{1F4E6} ${x.to_date === date && x.from_date !== date ? `${x.pub} held over from ${dayName(x.from_date)} is on today\u2019s runs` : describeLate(x)}`))) : null,
        live && !onRun ? papers() : null,
        latest ? h('div', { class: `updated ${changed.length ? 'some' : ''}` },
          `Updated ${fmtStamp(latest)} ${auto ? 'from RouteSmart' : 'by upload'}`,
          changed.length ? ` · ${changed.map((r) => changeSummary(r.route, r.last_changes)).join(' · ')}` : rs.some((r) => r.last_changes) ? ' · no changes' : '') : null,
        rs.map((r) => {
          const stops = r.summary?.lines || 0;
          const done = r.done || 0;
          const dockets = r.summary?.dockets || 0;
          const host = riderOf.get(r.id);
          return h('div', { class: `run-tile-wrap ${nest[r.id] ? 'nest-host' : ''} ${host ? 'nest-rider' : ''}`.trim() },
            host ? h('div', { class: 'nest-note' }, `Dropped off part-way through ${shortRoute(host.route)}`,
              h('button', { class: 'btn small', onclick: () => { location.hash = `#/r/${host.id}+${r.id}`; } }, 'Open both')) : null,
            h('button', { class: `run-tile ${(done && done >= stops) || r.closed_at ? 'finished' : ''}`, onclick: () => { location.hash = `#/r/${r.id}`; } },
              h('div', { class: 'rt-main' },
                h('div', { class: 'rt-name' }, shortRoute(r.route)),
                h('div', { class: 'rt-sub' }, `${stops} stops · ${r.summary?.copies ?? '?'} items${dockets ? ` · ${dockets} docket${dockets === 1 ? '' : 's'}` : ''}${byTime(r)}${r.summary?.forDriver ? ` · for ${r.summary.forDriver}` : ''}`),
                pickList(r).length && !onRun && !atDepot ? h('div', { class: 'rt-pick' }, h('span', { class: 'rt-pick-label' }, 'Pick'),
                  pickList(r).map((x) => pickItem(x))) : null,
                done ? h('div', { class: 'bar' }, h('i', { style: `width:${stops ? Math.round((100 * done) / stops) : 0}%` })) : null,
                r.closed_at ? h('div', { class: 'rt-closed' }, `✓ Closed${r.close_method === 'paper' ? ', done on paper' : ''}${r.driver ? ` by ${r.driver}` : ''}`)
                  : done ? h('div', { class: done >= stops ? 'rt-closed' : 'rt-sub' }, done >= stops ? `✓ Finished${r.tickedBy ? ` by ${r.tickedBy}` : ''}` : `${done} of ${stops} done${r.notDelivered ? ` · ${r.notDelivered} not delivered` : ''}`) : null),
              h('span', { class: 'rt-go' }, r.closed_at || (done && done >= stops) ? 'View' : done ? 'Continue' : 'Start')),
            r.last_changes?.count ? h('details', { class: 'change-list' }, h('summary', null, `What changed on ${shortRoute(r.route)}`),
              h('ul', null, r.last_changes.items.map((x) => h('li', null, x)))) : null);
        }),
        live && !onRun ? null : papers());
    };
    const nPast = Object.values(past).reduce((n, rs) => n + rs.length, 0);
    const tabs = h('div', { class: 'seg home-tabs', role: 'group', 'aria-label': 'Which runs' },
      h('button', { 'aria-pressed': String(homeTab === 'current'), onclick: () => { homeTab = 'current'; renderList(); } }, 'Runs to do'),
      h('button', { 'aria-pressed': String(homeTab === 'history'), onclick: () => { homeTab = 'history'; renderList(); } }, `History${nPast ? ` (${nPast})` : ''}`));
    const curDates = Object.keys(cur).sort();
    const pastDates = Object.keys(past).sort().reverse();
    list.replaceChildren(tabs, ...(homeTab === 'current'
      ? (curDates.length ? curDates.map((d) => daySection(d, cur)) : [h('div', { class: 'empty' }, Object.keys(byDate).some((d) => d >= today)
        ? boredStan(stanScene('run-complete', 'All done! Finished runs are under History.')) : boredStan(stanScene('no-runs', 'No runs for today or tomorrow yet. They load themselves after 7pm.')))])
      : (pastDates.length ? pastDates.map((d) => daySection(d, past)) : [h('div', { class: 'empty' }, stanSays('Finished runs will show here.'))])));
    }
  }
  await renderList();

  // New or replaced sheets (the evening fetch, a re-fetch, someone's upload) show up by themselves.
  let t;
  const unwatch = app.store.watchRuns(() => { clearTimeout(t); t = setTimeout(renderList, 1500); });
  app.cleanup = () => { unwatch(); clearTimeout(t); if (dutyEl?._timer) clearInterval(dutyEl._timer); };
}

// Settings (⚙ on the Runs page): reading, getting sheets, account.
function openSettings(fileInput) {
  openSheet('Settings',
    (close) => h('div', { class: 'menu-group' },
      choiceRow('Text', [['normal', 'Normal'], ['big', 'Big']], bigOn() ? 'big' : 'normal', (v) => { if ((v === 'big') !== bigOn()) { toggleBig(); close(); route().then(() => openSettings(document.getElementById('pdf'))); } }),
      bigOn() ? null : choiceRow('Tiles', [['grid', 'Two across'], ['list', 'One per row']], pref('stb-layout', 'grid'), (v) => setPref('stb-layout', v)),
      choiceRow('Colours', THEMES, pref('stb-theme', 'night'), (v) => { setPref('stb-theme', v); applyTheme(); }),
      h('div', { class: 'choice-row avatar-row' }, h('span', { class: 'choice-label' }, 'My icon'), avatar(app.me.name, 40),
        h('button', { class: 'btn small', onclick: () => { close(); openAvatarPicker(() => openSettings(fileInput)); } }, 'Change')),
      choiceRow('Stan', [['on', 'Show'], ['off', 'Hide']], stanOn() ? 'on' : 'off', (v) => setStan(v === 'on')),
      stanOn() ? choiceRow('Walking Stan', [['on', 'Show'], ['off', 'Hide']], walkOn() ? 'on' : 'off', (v) => setWalk(v === 'on')) : null,
      choiceRow('Slim header', [['on', 'On'], ['off', 'Off']], slimHeaderPref(app.me?.name) ? 'on' : 'off', (v) => setSlimHeader(v === 'on')),
      stanOn() ? choiceRow('Stan talks', [['on', 'Out loud'], ['off', 'Quiet']], stanTalks() ? 'on' : 'off', (v) => { try { localStorage.setItem('stb-stan-talk', v); } catch { /* private mode */ } if (v === 'on') { loadStanSay().then((m) => { m?.unlockStanAudio(); m?.syncStanClips(app.store); }); setTimeout(() => stanPlay(['word.okidoo']), 400); } }) : null,
      stanOn() ? choiceRow('Voice', [['stan', 'Stan\u2019s'], ['phone', 'Phone\u2019s']], voicePref(), (v) => { setVoicePref(v); close(); openSettings(fileInput); if (v === 'stan') loadStanVoice({ ask: false }); }) : null,
      stanOn() ? voiceStatus() : null,
      choiceRow('Run sounds', [['on', 'On'], ['off', 'Off']], sfxOn() ? 'on' : 'off', (v) => { setSfx(v === 'on'); if (v === 'on') { unlockSfx(); playSfx('tick'); } }),
      stanOn() && canDuck() ? choiceRow('Music while Stan talks', [['mix', 'Keeps playing'], ['solo', 'Pauses']], musicMode(), (v) => setMusicMode(v)) : null,
      choiceRow('Opening', [['off', 'Silent'], ['on', 'Chimes']], soundOn() ? 'on' : 'off', (v) => { setSound(v === 'on'); if (v === 'on') { close(); openingNow(true); } })),
    (close) => h('div', { class: 'menu-group' },
      menuItem('What’s new', () => { close(); showWhatsNew({ force: true }); }, { hint: 'What has changed in the app lately, and why' }),
      menuItem('Stan’s School', () => { close(); location.href = new URL('learn/', SITE).href; }, { hint: 'Stan walks you through the app, course by course' }),
      menuItem('Sandbox Stan', () => { close(); location.href = new URL('sandbox/', SITE).href; }, { hint: 'Practise on made-up runs. Nothing there is real' }),
      menuItem('Play the opening', () => { close(); openingNow(); }, { hint: 'It plays each time you open the app' }),
      app.store.mode === 'shared' ? menuItem('Get Runs from RouteSmart…', () => { close(); openRefetch(); }, { hint: 'Fetches the latest sheets for a day. Use it if a change is phoned in' }) : null,
      menuItem('Upload a run sheet (PDF)…', () => { close(); fileInput?.click(); }, { hint: 'A sheet you downloaded yourself' }),
      app.me.role === 'dispatcher' ? menuItem('Dispatch dashboard', () => { close(); location.hash = '#/dispatch'; }) : null),
    app.store.mode === 'shared' ? (close) => h('div', { class: 'menu-group' },
      h('div', { class: 'small muted', style: 'padding:0 12px' }, `Signed in as ${app.me.name}`),
      menuItem('Change password…', () => { close(); changePassword(); }),
      menuItem('Sign out', async () => { close(); await app.store.signOut(); route(); }, { danger: true })) : null);
}

// Change your own password (e.g. after a dispatcher set a temporary one).
function changePassword() {
  const p1 = h('input', { type: 'password', autocomplete: 'new-password', minlength: 8, required: true });
  const p2 = h('input', { type: 'password', autocomplete: 'new-password', minlength: 8, required: true });
  const msg = h('div', { class: 'small', hidden: true });
  const close = () => panel.remove();
  const panel = h('div', { class: 'sheet-backdrop', onclick: (e) => { if (e.target === panel) close(); } },
    h('form', { class: 'sheet', onsubmit: async (e) => {
      e.preventDefault();
      const fail = (t) => { msg.hidden = false; msg.className = 'banner bad'; msg.textContent = t; };
      if (p1.value.length < 8) return fail('At least 8 characters, please.');
      if (p1.value !== p2.value) return fail('The two passwords are different.');
      try { await app.store.changePassword(p1.value); close(); toast('Password changed.'); } catch (err) { fail(err.message); }
    } },
    h('h2', null, 'Change password'),
    h('label', { class: 'field' }, h('span', null, 'New password'), p1),
    h('label', { class: 'field' }, h('span', null, 'Same again'), p2),
    msg,
    h('div', { style: 'display:flex;gap:8px' }, h('button', { class: 'btn', type: 'button', onclick: close }, 'Cancel'), h('button', { class: 'btn primary', type: 'submit', style: 'flex:1' }, 'Change password'))));
  document.body.append(panel);
}

// Re-fetch a delivery date's sheets from RouteSmart (e.g. after a late change phoned in).
// When this day's sheets were last loaded, and whether that was from RouteSmart.
function lastRefreshed(rs) {
  const latest = rs.reduce((a, r) => { const t = r.updated_at || r.created_at; return t && (!a || t > a.t) ? { t, r } : a; }, null);
  if (!latest) return null;
  const how = latest.r.source === 'auto' ? 'from RouteSmart' : 'by manual upload';
  return h('div', { class: 'refreshed' }, h('span', { class: 'refreshed-label' }, 'Runs last updated'), h('b', null, fmtStamp(latest.t)), h('span', { class: 'muted' }, ` ${how}`));
}

// Shrink a camera photo to a sensible size and stamp the address and time
// along the bottom, so the picture explains itself when it's forwarded.
async function stampPhoto(file, lines) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale), hgt = Math.round(bmp.height * scale);
  const c = document.createElement('canvas'); c.width = w; c.height = hgt;
  const g = c.getContext('2d');
  g.drawImage(bmp, 0, 0, w, hgt);
  const fs = Math.max(18, Math.round(w / 32));
  const pad = Math.round(fs * 0.6);
  const boxH = lines.length * fs * 1.3 + pad * 2;
  g.fillStyle = 'rgba(0,0,0,0.62)'; g.fillRect(0, hgt - boxH, w, boxH);
  g.fillStyle = '#fff'; g.textBaseline = 'top';
  lines.forEach((t, i) => { g.font = `${i === 0 ? 'bold ' : ''}${fs}px sans-serif`; g.fillText(t, pad, hgt - boxH + pad + i * fs * 1.3, w - pad * 2); });
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not process the photo'))), 'image/jpeg', 0.82));
}

// What to pick up at the depot for a run, from the key report's
// "Bundles: 1 with 100 · ODD: 5 · DRAW: 105" lines: whole bundles plus loose copies.
// Retail copies (NZHR) are the same paper and are bundled with it at the depot (Mike, 9 Nov 2026),
// so they're combined: bundles = whole multiples of the bundle size, the rest loose.
function pickList(r) {
  const pubs = r.key_report?.pubs || {};
  const rows = Object.entries(pubs).map(([pub, x]) => {
    const m = /(\d+)\s*with\s*(\d+)/i.exec(String(x.bundles || ''));
    const draw = Number(x.draw) || 0;
    const bundles = m ? Number(m[1]) : 0;
    const size = m ? Number(m[2]) : null;
    const loose = x.odd != null && Number.isFinite(Number(x.odd)) ? Number(x.odd) : Math.max(0, draw - bundles * (size || 0));
    return { pub, base: basePub(pub), retail: isRetailPub(pub), bundles, size, loose, draw };
  }).filter((x) => x.draw > 0);
  const out = [];
  for (const base of [...new Set(rows.map((x) => x.base))]) {
    const g = rows.filter((x) => x.base === base);
    if (g.length === 1 && !g[0].retail) { out.push({ ...g[0], pub: base, retailQty: 0 }); continue; }
    const draw = g.reduce((t, x) => t + x.draw, 0);
    const size = g.find((x) => !x.retail)?.size || g.find((x) => x.size)?.size || null;
    const bundles = size ? Math.floor(draw / size) : g.reduce((t, x) => t + x.bundles, 0);
    out.push({ pub: base, bundles, size, loose: size ? draw - bundles * size : g.reduce((t, x) => t + x.loose, 0), draw, retailQty: g.filter((x) => x.retail).reduce((t, x) => t + x.draw, 0) });
  }
  return out.sort((a, b) => (a.pub === 'NZH' ? -1 : b.pub === 'NZH' ? 1 : a.pub.localeCompare(b.pub)));
}
// Depot pick for several runs together: the day's total for each paper, re-bundled by that
// day's bundle size (rows.js `rebundle`; Mike, 10 Nov 2026).
const pickTotals = (runs) => rebundle(runs.flatMap(pickList));
const pickText = (x) => [x.bundles ? `${x.bundles} bundle${x.bundles === 1 ? '' : 's'}${x.size ? ` of ${x.size}` : ''}` : null, x.loose ? `${x.loose} loose` : null].filter(Boolean).join(' + ');
const pickItem = (x, cls) => h(cls === 'div' ? 'div' : 'span', { class: cls === 'div' ? '' : 'rt-pick-item' }, h('b', null, x.pub), ` ${pickText(x)}`,
  x.total ? ` = ${x.draw}` : '',
  x.retailQty ? h('small', { class: 'pick-note' }, ` (includes ${x.retailQty} for retail)`) : null,
  x.sizeUnknown ? h('small', { class: 'pick-note' }, ' (no bundle size on today\u2019s sheets)') : null,
  x.mixed ? h('small', { class: 'pick-note' }, ` (sheets show bundles of ${x.mixed.join(' and ')}: added up run by run)`) : null);

// "Run 13: 3 details changed" / "Run 13: no details changed".
function changeSummary(route, ch) {
  const r = shortRoute(route);
  if (!ch) return `${r}: loaded`;
  return ch.count ? `${r}: ${ch.count} detail${ch.count === 1 ? '' : 's'} changed` : `${r}: no details changed`;
}
const fmtStamp = (iso) => new Date(iso).toLocaleString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

// Papers to collect for a day: each run's copies by paper, plus totals.
// Retail codes (NZHR…) are the same paper, so they count in its column;
// the Dockets column is how many delivery dockets to bring (one per retail drop).
function paperSummary(rs, keepOrder = false) {
  const runs = keepOrder ? [...rs] : [...rs].sort((a, b) => a.route.localeCompare(b.route));
  const papers = (r) => {
    const out = {};
    for (const [p, q] of Object.entries(r.summary?.byPub || {})) out[basePub(p)] = (out[basePub(p)] || 0) + q;
    return out;
  };
  const retailCopies = (r) => Object.entries(r.summary?.byPub || {}).filter(([p]) => isRetailPub(p)).reduce((t, [, q]) => t + q, 0);
  const docketsOf = (r) => (r.summary?.dockets ?? null);
  const pubs = [...new Set(runs.flatMap((r) => Object.keys(papers(r))))]
    .sort((a, b) => (a === 'NZH' ? -1 : b === 'NZH' ? 1 : a.localeCompare(b)));
  if (!pubs.length) return null;
  const n = (r, p) => papers(r)[p] || 0;
  const total = (p) => runs.reduce((t, r) => t + n(r, p), 0);
  const grand = runs.reduce((t, r) => t + (r.summary?.copies || 0), 0);
  const anyRetail = runs.some((r) => retailCopies(r));
  const dk = (r) => { const d = docketsOf(r); return d == null ? (retailCopies(r) ? '?' : '–') : (d || '–'); };
  const dkTotal = runs.every((r) => docketsOf(r) != null || !retailCopies(r)) ? runs.reduce((t, r) => t + (docketsOf(r) || 0), 0) : '?';
  const head = (p) => {
    const c = pubColor(p);
    return h('th', null, h('span', { class: `pub ${c ? '' : 'nzh'}`, style: c ? `background:${c[0]};color:${c[1]}` : null }, p));
  };
  return h('div', { class: 'card paper-sum' },
    h('div', { class: 'paper-sum-title' }, 'Items to collect'),
    h('table', null,
      h('thead', null, h('tr', null, h('th', null, 'Run'), pubs.map(head), h('th', null, 'Total'), anyRetail ? h('th', { class: 'dk' }, 'Dockets') : null)),
      h('tbody', null, runs.map((r) => h('tr', null,
        h('td', null, shortRoute(r.route)),
        pubs.map((p) => h('td', { class: n(r, p) ? '' : 'zero' }, n(r, p) || '–')),
        h('td', { class: 'tot' }, r.summary?.copies ?? '?'),
        anyRetail ? h('td', { class: `dk ${retailCopies(r) ? '' : 'zero'}` }, dk(r)) : null))),
      h('tfoot', null, h('tr', null, h('td', null, 'All runs'), pubs.map((p) => h('td', null, total(p))), h('td', { class: 'tot' }, grand),
        anyRetail ? h('td', { class: 'dk' }, dkTotal) : null))),
    runs.some((r) => pickList(r).length) ? h('div', { class: 'pick-table' },
      h('div', { class: 'paper-sum-title' }, 'Depot pick (bundles + loose)'),
      h('table', null, h('tbody', null, runs.map((r) => h('tr', null,
        h('td', null, shortRoute(r.route)),
        h('td', null, pickList(r).map((x) => pickItem(x, 'div')))))),
        runs.length > 1 ? h('tfoot', null, h('tr', null, h('td', null, 'All runs'), h('td', null, pickTotals(runs).map((x) => pickItem(x, 'div'))))) : null)) : null,
    h('div', { class: 'small muted' }, `${runs.reduce((t, r) => t + (r.summary?.lines || 0), 0)} addresses across ${runs.length} run${runs.length === 1 ? '' : 's'}`,
      anyRetail ? `. NZH includes ${runs.reduce((t, r) => t + retailCopies(r), 0)} retail copies (NZHR); each shop also gets a delivery docket.` : ''));
}

// Which delivery day "Get Runs" means: before midday NZ it's today's run
// (the one being delivered this morning), after midday it's tomorrow's.
function nzRunDay() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Auckland', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  const today = Date.parse(`${p.year}-${p.month}-${p.day}T12:00:00Z`);
  return new Date(Number(p.hour) < 12 ? today : today + 864e5).toISOString().slice(0, 10);
}
function openRefetch() {
  const date = h('input', { type: 'date', value: nzRunDay() });
  const msg = h('div', { class: 'small', hidden: true });
  const go = h('button', { class: 'btn primary', type: 'submit', style: 'flex:1' }, 'Get Runs');
  const close = () => panel.remove();
  const panel = h('div', { class: 'sheet-backdrop', onclick: (e) => { if (e.target === panel) close(); } },
    h('form', {
      class: 'sheet',
      onsubmit: async (e) => {
        e.preventDefault();
        go.disabled = true; go.textContent = 'Starting…';
        try {
          await app.store.refetch(date.value);
          app.awaitingFetch = { date: date.value, at: new Date().toISOString() };
          close();
          toast(`Getting the runs for ${fmtDate(date.value)} from RouteSmart. Give it 2 to 3 minutes; they appear here by themselves.`);
        } catch (err) {
          msg.hidden = false; msg.className = 'banner bad'; msg.textContent = err.message;
          go.disabled = false; go.textContent = 'Get Runs';
        }
      },
    },
    h('h2', null, 'Get Runs'),
    h('p', { class: 'small muted' }, 'Gets the latest run sheets for that day from RouteSmart. Every total is checked, and if the runs are already here they are replaced with the latest version. Ticks already made are kept.'),
    h('label', { class: 'field' }, h('span', null, 'Delivery date'), date),
    msg,
    h('div', { style: 'display:flex;gap:8px' },
      h('button', { class: 'btn', type: 'button', onclick: close }, 'Cancel'), go)));
  document.body.append(panel);
}

// ---------------------------------------------------------------- load a PDF

let pdfjsPromise;
function pdfjs() {
  pdfjsPromise ||= import('../vendor/pdf.min.mjs').then((lib) => {
    lib.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
    return lib;
  });
  return pdfjsPromise;
}

async function loadFiles(files) {
  mount(h('div', { class: 'page' }, h('p', { class: 'boot' }, 'Reading the run sheet…')));
  try {
    const [{ extractPages, parseReport }, lib] = await Promise.all([import('./parser.js'), pdfjs()]);
    const results = [];
    const problems = [];
    for (const f of files) {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const hash = await sha256Hex(bytes.slice()).catch(() => null);
      const pages = await extractPages(lib, bytes);
      const res = parseReport(pages, { same: await app.store.getSetting('address_same').catch(() => null) });
      res.routes.forEach((r) => { r.sourceHash = hash; });
      problems.push(...res.problems.map((p) => `${f.name}: ${p}`));
      for (const r of res.routes) results.push({ r, filename: f.name });
    }
    for (const item of results) {
      try { item.existing = await app.store.findRun(item.r.route, item.r.deliveryDate); } catch { item.existing = null; }
      item.include = item.r.ok;
    }
    app.pendingLoad = { results, problems };
    if (location.hash === '#/load') viewLoad(); else location.hash = '#/load';
  } catch (e) {
    console.error(e);
    toast(`Could not read that PDF: ${e.message}`);
    viewHome();
  }
}

// For routes with a layout (Run 8): section totals, and anything to check.
function villageSummary(r) {
  const layout = layoutFor(r.route);
  if (!layout) return null;
  const lines = r.lines.map((l) => ({ ...l, address_key: l.addressKey }));
  const a = arrange(layout, lines);
  const sum = a.totals.reduce((n, x) => n + x.qty, 0) + a.groups.filter((g) => !g.section).flatMap((g) => g.lines).reduce((n, l) => n + l.qty, 0);
  const ok = a.mappedOnce && sum === r.summary.copies;
  return h('div', { class: 'village-sum' },
    h('div', { class: 'small' }, h('b', null, `${layout.name}: `), a.totals.map((x) => `${x.label.replace(' Apartments', '').replace(' handover', '')} ${x.qty}`).join(' · '), ` = ${sum}`),
    h('div', { class: `small ${ok ? 'ok' : 'fail'}` }, ok ? '✓ Every sheet line placed once, in building order' : '✗ Building totals don’t add up to the sheet: check before saving'),
    a.exceptions.length ? h('details', null, h('summary', { class: 'small' }, `${a.exceptions.length} to check (bank map)`),
      h('ul', { class: 'warnings' }, a.exceptions.map((x) => h('li', null, x)))) : null);
}

function viewLoad() {
  const { results, problems } = app.pendingLoad;
  const saveBtn = h('button', { class: 'btn primary big' }, 'Save');
  const refresh = () => {
    const n = results.filter((x) => x.include).length;
    saveBtn.disabled = n === 0;
    saveBtn.textContent = n ? `Save ${n} run${n > 1 ? 's' : ''} and open` : 'Nothing selected';
  };
  saveBtn.addEventListener('click', async () => {
    saveBtn.disabled = true; saveBtn.textContent = 'Saving…';
    try {
      const ids = [];
      const said = [];
      for (const x of results.filter((y) => y.include)) {
        ids.push(await app.store.saveRun(x.r, x.filename, x.existing ? x.existing.id : null));
        if (x.existing) said.push({ route: x.r.route, ch: app.store.lastChanges });
      }
      app.pendingLoad = null;
      location.hash = `#/r/${ids.join('+')}`;
      if (said.length) {
        const changed = said.filter((x) => x.ch?.count);
        const msg = !changed.length ? 'Sheet replaced. No details changed.'
          : `Sheet replaced. ${changed.map((x) => changeSummary(x.route, x.ch)).join(' · ')}${changed.length < said.length ? '. No changes on the others.' : '.'} See the Runs page for what changed.`;
        setTimeout(() => toast(msg), 400);
      }
    } catch (e) {
      toast(`Save failed: ${e.message}`);
      refresh();
    }
  });

  const cards = results.map((x) => {
    const { r } = x;
    const failed = r.checks.filter((c) => !c.ok);
    const flagged = r.lines.filter((l) => l.flags.length);
    const include = h('input', { type: 'checkbox', checked: x.include, onchange: (e) => { x.include = e.target.checked; refresh(); } });
    return h('div', { class: 'card' },
      h('div', { style: 'display:flex;align-items:baseline;gap:8px' }, h('h2', { style: 'margin:0;font-size:20px;flex:1' }, r.route),
        h('span', { class: 'muted small' }, r.deliveryDate ? fmtDate(r.deliveryDate, true) : 'no date')),
      h('div', { class: 'small muted', style: 'margin-top:4px' },
        `${r.summary.lines} addresses${r.summary.sheetLines > r.summary.lines ? ` (${r.summary.sheetLines} sheet lines)` : ''} · ${r.summary.copies} items`),
      h('div', { class: 'pubs', style: 'margin-top:6px' }, Object.entries(r.summary.byPub).map(([p, n]) => {
        const c = pubColor(p);
        return h('span', { class: `pub ${c ? '' : 'nzh'}`, style: c ? `background:${c[0]};color:${c[1]}` : null }, `${p} ${n}`);
      })),
      failed.length
        ? h('ul', { class: 'checks' }, failed.map((c) => h('li', { class: 'fail' }, `✗ ${c.label}: report says ${c.expected}, sheet adds up to ${c.got}`)))
        : h('ul', { class: 'checks' }, h('li', { class: 'ok' }, `✓ All ${r.checks.length} totals match the report`)),
      villageSummary(r),
      flagged.length ? h('div', { class: 'small' }, h('b', null, 'Flagged on tiles: '),
        flagged.map((l) => `${addrText(l)} (${l.flags.map((f) => FLAG_LABEL[f.type]).join(', ')})`).join('; ')) : null,
      r.warnings.length ? h('details', { style: 'margin-top:6px' }, h('summary', { class: 'small' }, `${r.warnings.length} note${r.warnings.length > 1 ? 's' : ''} to check`),
        h('ul', { class: 'warnings' }, r.warnings.map((w) => h('li', null, w)))) : null,
      x.existing ? h('div', { class: 'banner warn', style: 'margin-top:10px' },
        'Already loaded for this date. Saving replaces the sheet; ticks already made are kept.') : null,
      h('label', { class: 'choice' }, include,
        h('span', null, r.ok ? 'Save this run' : h('b', { class: 'fail' }, 'Totals don’t match. Save anyway?'))));
  });

  mount(h('div', { class: 'page' },
    h('div', { class: 'topbar' }, h('button', { class: 'link', onclick: () => { app.pendingLoad = null; location.hash = '#/'; } }, '‹ Runs'), h('h1', null, 'Check the sheet')),
    problems.length ? h('div', { class: 'banner warn' }, problems.join(' ')) : null,
    results.length ? cards : h('div', { class: 'banner bad' }, 'No delivery lists found in that PDF. Is it the “Delivery List by Sequence” report?'),
    h('div', { class: 'stickybar' }, h('div', { class: 'inner' }, saveBtn))));
  refresh();
}

// ---------------------------------------------------------------- run view

async function viewRun(ids) {
  mount(h('div', { class: 'page' }, h('p', { class: 'boot' }, 'Opening run…')));
  let data;
  try { data = await app.store.loadRuns(ids); } catch (e) {
    mount(h('div', { class: 'page' }, h('div', { class: 'banner bad' }, `Could not open this run: ${e.message}`),
      h('a', { class: 'btn', href: '#/' }, 'Back to runs')));
    return;
  }
  if (!data.length) {
    mount(h('div', { class: 'page' }, h('div', { class: 'banner bad' }, 'Run not found. It may have been removed, or the link is incomplete.'),
      h('a', { class: 'btn', href: '#/' }, 'Back to runs')));
    return;
  }
  // "Shown as" corrections (decision 0055): where the sheet keys a unit and number the wrong way round, a dispatcher
  // can say how it should read. The sheet's own version stays on the tile in small print, and its key is untouched.
  let labels = {}; try { labels = (await app.store.getSetting('address_labels')) || {}; } catch { labels = {}; }
  const applyLabels = () => { for (const d of data) for (const l of d.lines) { const fix = labels[l.address_key]?.number; const sheet = l.sheetNumber ?? l.number; if (fix && fix !== sheet) { l.sheetNumber = sheet; l.number = fix; } else if (l.sheetNumber) { l.number = l.sheetNumber; delete l.sheetNumber; } } };
  applyLabels();
  const S = {
    data,
    events: await app.store.loadEvents(ids),
    show: 'all',
    todoOnly: false,
    query: '',
    flash: null,
    seq: await app.store.loadSequences([...new Set(data.map((d) => d.run.route))]),
    useCustom: true,   // show our own order when a route has one
    blocks: {},        // section id -> { runId, route, keys } for dragging whole streets
    codes: {},         // route -> { section id -> door code }, for routes with a layout
    photos: await app.store.loadPhotos(ids),   // photos taken on these runs
    watch: await app.store.loadWatch([...new Set(data.map((d) => d.run.route))]), // route -> addresses to photo every time
    dest: {},          // address key -> where Google Maps should go (loaded below, never blocks the run)
    lineByKey: {},     // tile key -> its line, and bundle key -> its lines, for directions
    notes: {},         // address key -> the family's note on that tile (Lisa's idea; decision 0075)
  };
  app.store.loadTileNotes([...new Set(data.flatMap((d) => d.lines.map((l) => l.address_key)))]).then((n) => { S.notes = n || {}; if (Object.keys(S.notes).length) render(); }).catch(() => {});
  app.store.loadDestinations([...new Set(data.flatMap((d) => d.lines.map((l) => l.address_key)))]).then((d) => { S.dest = d || {}; }).catch(() => {});
  for (const r of new Set(data.map((d) => d.run.route))) if (layoutFor(r)) S.codes[r] = await app.store.loadAccessCodes(r);
  const hasCustom = (d) => !!S.seq[d.run.route]?.keys?.length;
  // My own order doesn't know an address? It goes where the usual order has it (lesson L-013).
  const usualKeys = (route) => (S.seq[route]?.mine ? app.store.sharedSequence?.(route)?.keys || null : null);
  // Another driver's order, picked for this run (decision 0113). It only changes what this phone shows.
  S.picks = app.store.orderPicks();
  S.others = {};
  const pickOf = (d) => (layoutFor(d.run.route) ? null : S.picks.runs[d.run.id] || null);
  const inOrder = (d, lines) => { const p = pickOf(d); if (!S.useCustom) return lines;
    if (p?.flip) return [...applySequence(lines, p.keys, app.store.sharedSequence(d.run.route)?.keys || null)].reverse();   // two drivers, one order: this one starts at the bottom
    return p ? applySequence(lines, p.keys, p.id === USUAL ? null : app.store.sharedSequence(d.run.route)?.keys || null) : applySequence(lines, S.seq[d.run.route]?.keys, usualKeys(d.run.route)); };
  const orderedLines = (d) => inOrder(d, d.lines);
  const savePicks = (v) => { S.picks = v; app.store.saveOrderPicks(v); };
  const loadOthers = async () => {
    const routes = [...new Set(S.data.map((d) => d.run.route))].filter((r) => !layoutFor(r));
    if (!routes.length) return;
    const others = await app.store.loadOtherOrders(routes);
    // The usual order is one of the choices for someone who has their own.
    for (const r of routes) { const u = app.store.sharedSequence(r); if (S.seq[r]?.mine && u?.keys?.length) others[r] = [...(others[r] || []), { id: USUAL, by: u.by, keys: u.keys, at: u.at }]; }
    S.others = others;
    const { saved, missing } = fillKept(S.picks, S.data.map((d) => d.run), others);
    if (saved !== S.picks) savePicks(saved);
    if (missing.length && !S.toldMissing) { S.toldMissing = true; toast(`The order you keep for ${missing.map((r) => shortRoute(r.route)).join(' + ')} isn’t there just now, so this is your own.`); }
  };
  if (waitingForKept(S.picks, data.map((d) => d.run)).length) await loadOthers(); else loadOthers().then(() => render()).catch(() => {});
  let same = {}; app.store.getSetting('address_same').then((v) => { same = v || {}; }).catch(() => {});
  const status = () => statusFrom(S.events);
  const label = data.map((d) => d.run.route).join(' + ');
  const date = data[0].run.delivery_date;

  // ---- header: one slim sticky bar (back, run, search, menu), progress and status under it
  const fbFill = h('i', { class: 'fb-fill' });
  const walk = stanOn() && walkOn() ? createStanWalk(stan({ size: 30 })) : null;   // Stan walks the street as stops are ticked (decision 0052)
  const fbProg = h('span', { class: 'fb-prog' });
  const fbTime = h('span', { class: 'fb-time' });
  const fbNote = h('span', { class: 'fb-note' });
  const floatbar = h('div', { class: 'rh-prog', role: 'status', onclick: () => window.scrollTo({ top: 0, behavior: 'smooth' }) }, fbProg, fbTime, fbNote);
  const withChip = h('span', { class: 'st with', hidden: true });
  const gpsChip = h('span', { class: 'st' });
  const syncChip = h('span', { class: 'st' });
  const orderChip = h('span', { class: 'st', hidden: true });
  // Order switch, right in the run: the family's re-sequenced order or the sheet's original
  // (the sheet's order is always kept; switching changes only what this phone shows).
  const orderSeg = h('div', { class: 'seg order-seg', role: 'group', 'aria-label': 'Delivery order' },
    h('button', { 'data-v': 'mine', onclick: () => setOrder('mine') }, '↕ Our order'),
    h('button', { 'data-v': 'sheet', onclick: () => setOrder('sheet') }, '📄 Sheet order'),
    h('button', { 'data-v': 'other', onclick: () => pickOrder() }, '👥 Others…'));
  /** Back to my own order, or the sheet's, for the runs on screen. */
  function setOrder(v) {
    let p = S.picks; for (const d of visibleData()) if (pickOf(d)) p = clearPick(p, d.run);
    if (p !== S.picks) savePicks(p);
    S.useCustom = v === 'mine'; render();
  }
  const orderName = () => {
    const names = [...new Set(visibleData().map(pickOf).filter(Boolean).map(pickLabel))];
    if (S.useCustom && names.length) return names.join(' + ');
    if (!S.data.some((d) => !layoutFor(d.run.route) && hasCustom(d))) return null;
    return !S.useCustom ? 'Sheet order' : S.data.some((d) => S.seq[d.run.route]?.mine && hasCustom(d)) ? 'My order' : 'Our order';
  };
  /** Choose another driver's saved order for a run (decision 0113). */
  function pickOrder() {
    const runs = visibleData().filter((d) => (S.others[d.run.route] || []).length);
    if (!runs.length) { toast('Nobody else has saved their own order for this run yet.'); return; }
    let keep = runs.some((d) => S.picks.keep[d.run.route]);
    openSheet('Use another driver’s order', (close) => h('div', { class: 'menu-group' },
      h('p', { class: 'small muted', style: 'margin:0 0 8px' }, 'Only your phone changes. Their order and your own both stay as they are.'),
      choiceRow('Use it for', [['run', 'This run only'], ['keep', 'Until I change it']], keep ? 'keep' : 'run', (v) => { keep = v === 'keep'; }),
      runs.map((d) => [
        runs.length > 1 ? h('h3', { class: 'small', style: 'margin:12px 0 4px' }, shortRoute(d.run.route)) : null,
        S.others[d.run.route].map((o) => menuItem(`${S.useCustom && pickOf(d)?.id === o.id ? '✓ ' : ''}${pickLabel(o)}`, () => {
          savePicks(setPick(S.picks, d.run, o, keep)); S.useCustom = true; close(); render();
          toast(`${shortRoute(d.run.route)} is in ${pickWords(o)}${keep ? ' until you change it' : ', for this run only'}.`);
        }, { hint: o.at ? `Last changed ${fmtStamp(o.at)}` : null }))])));
  }
  const orderRow = h('div', { class: 'rh-row rh-fold', hidden: true }, orderSeg);
  // ---- the header folds to one slim line (decision 0098), for the people the "Slim header" setting is on for (Mike only at first).
  // Stan's walking strip stays in view folded or open. Tap the line to open; it folds after 8 seconds, on scroll, and on a tick.
  const slimOn = slimHeaderPref(app.me?.name);
  const slimTxt = h('span', { class: 'rh-slim-txt' });
  const slimBadge = h('span', { class: 'rh-slim-badge', hidden: true });
  const slimBtn = h('button', { class: 'rh-slim', 'aria-expanded': 'false', 'aria-label': 'Run details: tap to open', onclick: () => setHdr(true) }, slimTxt, slimBadge);
  const hdr = { open: false, timer: null, y: 0, at: 0, checks: 0, must: [], geo: null };   // geo is set once the GPS watcher exists
  function updateSlim() {
    if (!slimOn) return;
    const locked = tickLocked() ? { text: !onDuty() ? 'Go on duty first' : !startOdoIn() ? 'Odometer first' : 'Location is off' } : false;
    const line = slimLine({ name: data.map((d) => shortRoute(d.run.route)).join(' + '), done: S.progress?.done || 0, total: S.progress?.total || 0,
      gps: { state: hdr.geo?.state, acc: hdr.geo?.last?.acc }, unsent: app.store.mode === 'demo' ? 0 : app.store.pendingCount(),
      order: orderName(), locked, mustCheck: hdr.must, checks: hdr.checks });
    slimTxt.textContent = slimText(line); slimBtn.classList.toggle('alert', line.alert);
    slimBadge.hidden = !line.checks; slimBadge.textContent = `\u{1F50E} ${line.checks}`;
    slimBadge.setAttribute('aria-label', `Stan has ${line.checks} to check`);
  }
  function setHdr(open) {
    clearTimeout(hdr.timer); hdr.open = open;
    rhEl.classList.toggle('slim', !open); slimBtn.setAttribute('aria-expanded', String(open));
    if (open) { hdr.y = window.scrollY; hdr.at = Date.now(); armFold(); }
  }
  function armFold() {
    clearTimeout(hdr.timer);
    hdr.timer = setTimeout(() => { if (rhEl.contains(document.activeElement) && document.activeElement.matches('input, textarea')) return armFold(); setHdr(false); }, FOLD_AFTER_MS);
  }
  const onHdrTouch = () => { if (hdr.open) armFold(); };
  const onHdrScroll = () => { if (hdr.open && Date.now() - hdr.at > 400 && scrolledAway(window.scrollY, hdr.y)) setHdr(false); };
  if (slimOn) window.addEventListener('scroll', onHdrScroll, { passive: true });
  const body = h('div', { class: 'runbody' });
  // ---- Stan's check of the addresses before the run is driven (decision 0055): suggestions only ----
  // ---- Two drivers on one run, from the day plan (decision 0114): both on one order, one from each end ----
  const shareSlot = h('div', { class: 'check-slot' });
  S.share = {};
  const useShared = (d) => { const s = S.share[d.run.id]; savePicks(setShared(S.picks, d.run, s.order, s.end === 'bottom')); S.useCustom = true; };
  app.store.loadDayPlans().then(async (plans) => {
    const { myPart } = await import('./dayplan.js');
    for (const d of S.data) {
      const row = plans.find((p) => p.delivery_date === d.run.delivery_date); const part = row && myPart(row.plan, app.me?.name);
      const pr = part?.runs.find((r) => r.route === d.run.route && r.share); if (!pr || layoutFor(d.run.route)) continue;
      S.share[d.run.id] = { ...pr.share, orderName: pr.share.order, order: row.plan.orders?.[d.run.route] || null, driver: part.driver, helping: part.role === 'helper' };
      // Goes on by itself once per plan, and never under a driver who has already started this run in another order.
      const key = `stb.shared.${app.me?.name}.${d.run.id}`; const started = S.events.some((e) => e.run_id === d.run.id && e.done && e.user_name === app.me?.name);
      if (pref(key, '') !== row.updated_at && !started) useShared(d);
      setPref(key, row.updated_at);
    }
    if (Object.keys(S.share).length) render();
  }).catch(() => {});
  function drawShare(st) {
    shareSlot.replaceChildren(...visibleData().filter((d) => S.share[d.run.id]).map((d) => {
      const s = S.share[d.run.id]; const lines = orderedLines(d); const left = lines.filter((l) => !st[`${l.run_id}::${l.line_key}`]?.done).length;
      if (!left) return null;
      const on = S.useCustom && pickOf(d)?.id === PLAN; const whose = s.helping ? `${s.driver} starts` : 'You start';
      return h('div', { class: 'check-card share-card' }, stanOn() ? stan({ pose: 'point', size: 40 }) : null, h('div', { class: 'check-body' },
        h('div', { class: 'check-say' }, `${s.helping ? `${s.driver} is` : 'You’re'} sharing ${shortRoute(d.run.route)} with ${s.with}, on ${s.orderName}. `,
          on ? `${whose} at the ${s.end}, ${s.with} at the ${s.end === 'top' ? 'bottom' : 'top'}. ${left} left between you.` : `Right now this phone is on another order, so you could cross over.`),
        on ? null : h('div', { class: 'check-acts' }, h('button', { class: 'btn small primary', onclick: () => { useShared(d); render(); window.scrollTo({ top: 0 }); } }, 'Use the shared order'))));
    }).filter(Boolean));
  }
  const checkSlot = h('div', { class: 'check-slot' });
  const okKey = 'stb.check.ok'; const okd = () => { try { return JSON.parse(localStorage.getItem(okKey) || '[]'); } catch { return []; } };
  const leave = (sig) => { try { localStorage.setItem(okKey, JSON.stringify([...okd().filter((x) => x !== sig), sig].slice(-400))); } catch { /* private mode */ } drawCheck(); };
  const isBoss = () => app.store.mode !== 'shared' || app.me.role === 'dispatcher';
  function drawCheck() {
    const seen = new Set(okd()); const cards = [];
    const st = status(); const started = (d) => d.lines.some((l) => st[`${l.run_id}::${l.line_key}`]?.done);
    for (const d of visibleData()) {
      if (layoutFor(d.run.route) || started(d)) continue;      // the village has its own fixed order; and once a run is under way Stan keeps quiet
      const route = d.run.route; const lines = orderedLines(d); const name = (k) => { const l = d.lines.find((x) => x.address_key === k); return l ? addrText(l) : k; };
      const pick = S.useCustom ? pickOf(d) : null; const orderKeys = pick ? pick.keys : S.seq[route]?.keys;
      const placed = S.useCustom && orderKeys ? new Set(orderKeys) : null;
      const soon = new Set(lines.filter((l) => !st[`${l.run_id}::${l.line_key}`]?.done).slice(0, 2).map((l) => l.address_key));   // the current and next stop: a card about one of these must be answered (decision 0098, lesson L-016)
      for (const sx of findStrays(lines, { unplaced: placed ? new Set(lines.filter((l) => !placed.has(l.address_key)).map((l) => l.address_key)) : null })) {
        const sig = `stray|${route}|${sx.key}|${sx.anchorKey}${pick ? `|${pick.id}` : ''}`; if (seen.has(sig)) continue;
        cards.push(Object.assign(h('div', { class: 'check-card' }, stanOn() ? stan({ pose: 'point', size: 40 }) : null, h('div', { class: 'check-body' },
          h('div', { class: 'check-say' }, `${name(sx.key)} is ${sx.gap} stops away from the rest of ${titleCase(sx.street)}${pick ? ` in ${pickWords(pick)}. Look out for it ${sx.after ? 'after' : 'before'} ${name(sx.anchorKey)}.` : `. Put it ${sx.after ? 'after' : 'before'} ${name(sx.anchorKey)}?`}`),
          h('div', { class: 'check-acts' },
            pick ? null : h('button', { class: 'btn small primary', onclick: () => { const before = S.seq[route] || null; const current = orderedLines(d).map((l) => l.address_key); const next = moveKeys(current, [sx.key], sx.anchorKey, sx.after); const merged = mergeOrder(before?.keys, next); const own = app.store.personalOrders || !!before?.mine;
              S.seq[route] = { keys: merged, by: app.me.name, at: new Date().toISOString(), mine: own }; S.useCustom = true; app.store.saveSequence(route, merged, app.me.name, { own }); render(); toast(`Moved ${name(sx.key)} next to ${name(sx.anchorKey)}${own ? ', in your own order' : ''}.`); } }, 'Move it'),
            h('button', { class: 'btn small', onclick: () => leave(sig) }, pick ? 'Got it' : 'Leave it')))), { rank: 1000 + sx.gap, must: soon.has(sx.key) ? name(sx.key) : null }));   // a drive back costs most: these first
      }
      if (isBoss()) for (const tw of findTwins(d.lines)) {
        const sig = `twin|${tw.key}|${tw.intoKey}`; if (seen.has(sig) || same[tw.key]) continue;
        const a = fmtNumber(tw.intoNumber); const b = String(tw.number).replace(/\s+/g, '');
        cards.push(h('div', { class: 'check-card' }, stanOn() ? stan({ pose: 'point', size: 40 }) : null, h('div', { class: 'check-body' },
          h('div', { class: 'check-say' }, `${name(tw.intoKey)} is on the sheet twice: once as ${String(tw.intoNumber).replace(/\s+/g, '')} and once as ${b}. Is that one letterbox? If so, from the next sheet I’ll show one tile with both papers.`),
          h('div', { class: 'check-acts' },
            h('button', { class: 'btn small primary', onclick: async () => { try { const all = { ...((await app.store.getSetting('address_same')) || {}), [tw.key]: { into: tw.intoKey, by: app.me.name, at: new Date().toISOString() } }; await app.store.setSetting('address_same', all, app.me.name); same = all; drawCheck(); toast(`From the next sheet, ${a.main} ${titleCase(tw.street)}, ${a.sub} is one tile.`); } catch { toast('Couldn’t save that just now. Try again when there’s signal.'); } } }, 'Yes, one tile'),
            h('button', { class: 'btn small', onclick: () => leave(sig) }, 'No, keep both')))));
      }
      if (isBoss()) for (const sw of findSwaps(d.lines)) {
        const sig = `swap|${sw.key}`; if (seen.has(sig) || labels[sw.key]) continue;
        const shown = fmtNumber(sw.suggest); const now = fmtNumber(sw.number);
        cards.push(h('div', { class: 'check-card' }, stanOn() ? stan({ pose: 'point', size: 40 }) : null, h('div', { class: 'check-body' },
          h('div', { class: 'check-say' }, `The sheet has ${String(sw.number).replace(/\s+/g, '')} ${titleCase(sw.street)}, which shows as number ${now.main}, ${now.sub}. Nothing else is at number ${now.main}, but there are units at number ${shown.main}. Is it really ${shown.sub} at number ${shown.main}?`),
          h('div', { class: 'check-acts' },
            h('button', { class: 'btn small primary', onclick: async () => { try { const all = { ...((await app.store.getSetting('address_labels')) || {}), [sw.key]: { number: sw.suggest, by: app.me.name, at: new Date().toISOString() } }; await app.store.setSetting('address_labels', all, app.me.name); labels = all; applyLabels(); render(); toast(`Everyone now sees it as ${shown.main} ${titleCase(sw.street)}, ${shown.sub}. The sheet’s version stays in small print.`); } catch { toast('Couldn’t save that just now. Try again when there’s signal.'); } } }, `Yes, show ${shown.main}, ${shown.sub}`),
            h('button', { class: 'btn small', onclick: () => leave(sig) }, 'No, leave it')))));
      }
    }
    // Most costly first (an address far from its street), three at a time, and never a card hidden without saying so
    // (22 Marine Parade, 28 Nov 2026, lesson L-016: it was found but sat fourth behind three other cards).
    cards.sort((a, b) => (b.rank || 0) - (a.rank || 0));
    const more = cards.length - 3;
    hdr.checks = cards.length; hdr.must = cards.filter((c) => c.must).map((c) => c.must); updateSlim();
    checkSlot.replaceChildren(...cards.slice(0, 3), more > 0 ? h('button', { class: 'btn small check-more', onclick: (e) => { e.currentTarget.replaceWith(...cards.slice(3)); } }, `Stan has ${more} more to check`) : document.createTextNode(''));
  }
  const search = h('input', { class: 'search', type: 'search', placeholder: 'Find a number, street or note', enterkeyhint: 'search', autocomplete: 'off' });
  search.addEventListener('input', () => { S.query = search.value.trim().toLowerCase(); render(); });
  const searchRow = h('div', { class: 'rh-row', hidden: true }, search,
    h('button', { class: 'btn small', onclick: () => { search.value = ''; S.query = ''; searchRow.hidden = true; render(); } }, 'Done'));
  const todoBtn = { setAttribute() {} }; // "To do only" now lives in the menu
  const seg = data.length > 1 ? h('div', { class: 'seg' },
    [['all', 'All'], ...data.map((d) => [d.run.id, shortRoute(d.run.route)])].map(([v, t]) => h('button', {
      'aria-pressed': String(S.show === v),
      onclick: (e) => { S.show = v; [...seg.children].forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); render(); },
    }, t))) : null;

  // ---- bottom bar: what you just did (with Undo and Photo), and where to go next
  const abMain = h('div', { class: 'ab-main' });
  const abSub = h('div', { class: 'ab-sub' });
  const abUndo = h('button', { class: 'ab-btn', hidden: true, onclick: () => { const l = S.last; if (l) { S.last = null; tapMany(l.lines, l.label, l.flashKey, { sure: true }); } } }, icon('undo'), 'Undo');
  // Photo and Problem are always in the bar (Mike, 12 Nov 2026: he couldn't find them). They work for the stop
  // just ticked or the next stop: with both, it asks which one, so a photo or "gate locked" never needs a tick first.
  const nextTarget = () => {
    const el = body.querySelector('.tile.next'); const key = el?.getAttribute('data-key'); const found = key && S.lineByKey[key];
    const lines = Array.isArray(found) ? found : found ? [found] : [];
    return lines.length ? { lines, label: el.getAttribute('data-label') || addrText(lines[0]), flashKey: key } : null;
  };
  function whichStop(title, then) {
    const last = S.last; const next = nextTarget();
    if (last && next && last.flashKey !== next.flashKey) {
      const close = openSheet(title,
        h('button', { class: 'btn big', onclick: () => { close(); then(last); } }, `${last.problem ? '\u26a0' : '\u2713'} ${last.label} (just done)`),
        h('button', { class: 'btn big', style: 'margin-top:8px', onclick: () => { close(); then(next); } }, `${next.label} (next stop)`));
    } else if (last || next) then(last || next);
  }
  const abPhoto = h('button', { class: 'ab-btn', hidden: true, 'aria-label': 'Take a delivery photo', onclick: () => whichStop('Photo of which stop?', (t) => takePhoto(t.lines[0])) }, icon('camera'), h('span', { class: 'ab-lbl' }, 'Photo'));
  const abProblem = h('button', { class: 'ab-btn', hidden: true, 'aria-label': 'Problem with this delivery', onclick: () => whichStop('Problem at which stop?', (t) => openProblem(t)) }, icon('warn'), h('span', { class: 'ab-lbl' }, 'Problem'));
  const navStan = stanOn() ? stan({ head: true, size: 30 }) : null;
  // Late mag (decision 0104): its own button, shown only on runs with a magazine on them today (Mike, 16 Dec 2026).
  const lateRefresh = () => route();
  const runLate = (opts = {}) => openLate(date, S.data.map((d) => d.run), lateRefresh, { routes: S.data.map((d) => d.run.route), ...opts });
  const hasMag = () => date >= nzToday() && S.data.some((d) => !isSpecialRoute(d.run.route) && d.lines.some((l) => partsOf(l).some((p) => isMagazine(p.pub) && !p.late)));
  const abLate = h('button', { class: 'ab-btn', hidden: true, 'aria-label': 'A magazine is late', onclick: () => runLate() }, h('span', { class: 'ic', 'aria-hidden': 'true' }, '\u{1F4E6}'), h('span', { class: 'ab-lbl' }, 'Late mag'));
  const abNav = h('button', { class: 'ab-btn', hidden: true, 'aria-label': navStan ? 'Stan, the Driver Assistant' : 'Driver Assistant', 'aria-pressed': 'false', onclick: () => assistant(!da.on, true) },
    navStan || icon('nav'), h('span', { class: 'ab-lbl' }, navStan ? 'Stan' : 'Assistant'));
  const abNext = h('button', { class: 'ab-btn primary', onclick: () => goNext(true) }, 'Next ↓');
  const actionbar = h('div', { class: 'actionbar', role: 'region', 'aria-label': 'Last delivery and next stop' },
    h('div', { class: 'ab-text', onclick: () => goNext(true) }, abMain, abSub), abUndo, abProblem, abLate, abPhoto, abNav, abNext);
  function drawBar(nextEl) {
    const last = S.last;
    abUndo.hidden = !last; abProblem.hidden = !last && !nextEl; abPhoto.hidden = !last && !nextEl; abLate.hidden = !hasMag();
    abMain.textContent = last ? `${last.problem ? '⚠' : '✓'} ${last.problem ? `${last.problem}: ` : ''}${last.label}` : (nextEl ? 'Next stop' : '');
    abSub.textContent = nextEl ? `Next: ${nextEl.getAttribute('data-label') || ''}` : (S.progress?.total ? 'All done on this screen' : '');
    abNext.hidden = !nextEl; abNav.hidden = !nextEl && !da.on;
    actionbar.classList.toggle('has-last', !!last || !!nextEl); // two rows: words on top, buttons underneath
    actionbar.classList.toggle('with-undo', !!last); // with Undo there's no room for the words on Photo and Problem
    if (da.on) { daTick(geo.last); requestAnimationFrame(() => document.documentElement.style.setProperty('--ab-h', `${actionbar.offsetHeight}px`)); } // the next stop may have changed
  }
  // Scroll the next stop into view (only if it's off screen, unless asked).
  // ---- directions: Google Maps to the next stop, only when asked (Mike, 10 Nov 2026) ----
  // Where to: the stop set in Dispatch (where you park), else the letterbox learned from GPS
  // ticks, else the street address. On Android, Google Maps keeps navigating in a small
  // floating window when you switch back here.
  function destinationFor(el) {
    const key = el?.getAttribute('data-key');
    const found = key && S.lineByKey[key];
    const l = Array.isArray(found) ? found[0] : found;
    if (!l) return null;
    const label = key.startsWith('bundle:') ? el.getAttribute('data-label') || addrText(l) : addrText(l);
    const d = S.dest[l.address_key];
    if (d?.lat != null) return { q: `${d.lat},${d.lng}`, label: d.stop_name || label };
    const f = fmtNumber(l.number);
    return { q: `${f.main} ${titleCase(l.street)}, Howick, Auckland, New Zealand`, label };
  }
  function directions() {
    const to = destinationFor(body.querySelector('.tile.next'));
    if (!to) { toast('No next stop.'); return; }
    const url = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(to.q)}&travelmode=driving&dir_action=navigate`;
    window.open(url, '_blank', 'noopener');
    toast(`Google Maps: ${to.label}`);
  }

  // ---- Driver Assistant (Mike, 12 Nov 2026; decision 0019) ------------------------------
  // Voice-first guidance to the next stop: turn-by-turn when routing is set up (OpenRouteService
  // through the `route` server function), otherwise an arrow and the distance. It says which
  // side the letterbox is on and reads the sheet's notes on arrival. It never ticks.
  const guide = new Guide({ route: async (from, to) => { const g = await app.store.route(from, to); return g ? parseOrs(g) : null; } });
  const da = { on: false, voice: pref('stb-da-voice', 'on') === 'on', off: null, primed: false, geo: {}, tried: new Set(), myTicks: {} };
  const daArrow = h('div', { class: 'da-arrow', 'aria-hidden': 'true' }, icon('nav'), h('b', { class: 'da-here' }, '✓'));
  const daDist = h('div', { class: 'da-dist' });
  const daText = h('div', { class: 'da-text' });
  const daNext = h('div', { class: 'da-next' });
  const daNotes = h('div', { class: 'da-notes' });
  const daVoice = h('button', { class: 'ab-btn', 'aria-label': 'Voice on or off', onclick: () => {
    da.voice = !da.voice; setPref('stb-da-voice', da.voice ? 'on' : 'off'); daVoice.textContent = da.voice ? '🔊' : '🔇';
    if (da.voice) speak('Voice on.'); else hush();
  } }, da.voice ? '🔊' : '🔇');
  const daMaps = h('button', { class: 'ab-btn', 'aria-label': 'Directions to the next stop in Google Maps', onclick: () => directions() }, 'Maps');
  const daClose = h('button', { class: 'ab-btn', 'aria-label': 'Close the Driver Assistant', onclick: () => assistant(false, true) }, '✕');
  // Stan in the panel: his mouth lights and a word say how he's guiding (turn by turn, pointing, waiting for GPS).
  const daStanFace = stanOn() ? stan({ head: true, size: 34 }) : null;
  const daStanText = h('span', { class: 'da-stan-text' });
  const daStan = h('div', { class: 'da-stan' }, daStanFace, daStanText);
  const daPanel = h('div', { class: 'da', hidden: true, role: 'region', 'aria-label': 'Driver Assistant', 'aria-live': 'polite' },
    h('div', { class: 'da-main' }, daArrow, h('div', { class: 'da-words' }, h('div', { class: 'da-top' }, daDist, daText), daNext, daNotes)),
    h('div', { class: 'da-ctl' }, daStan, daVoice, daMaps, daClose));

  let daVoiceName = null;
  const sv = stanVoice();
  loadStanVoice({ ask: false });
  const hush = () => { sv.cancel(); if ('speechSynthesis' in window) speechSynthesis.cancel(); };
  function speak(text) {
    if (!da.voice || !text) return;
    const talk = (on) => { stanTalk(daStanFace, on); stanTalk(navStan, on); };
    // Stan's own voice when it's loaded; the phone's voice until then (or if it stumbles).
    if (wantStanVoice() && sv.state === 'ready') { sv.say(text, { onstart: () => talk(true), onend: () => talk(false) }).catch(() => speakPhone(text, talk)); return; }
    speakPhone(text, talk);
  }
  function speakPhone(text, talk) {
    if (!('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(text);
    const voices = speechSynthesis.getVoices();
    daVoiceName ||= ['en-NZ', 'en-AU', 'en-GB', 'en'].map((l) => voices.find((v) => v.lang?.replace('_', '-').startsWith(l))).find(Boolean) || null;
    if (daVoiceName) u.voice = daVoiceName;
    u.lang = daVoiceName?.lang || 'en-NZ'; u.rate = 1;
    if (stanOn()) u.pitch = 1.15; // a touch younger: it's Stan talking
    u.onstart = () => talk(true); u.onend = () => talk(false); u.onerror = () => talk(false);
    speechSynthesis.speak(u);
  }
  // iPhone only lets a page speak after a tap: the first tap anywhere while it's on unlocks it.
  const primeVoice = () => {
    if (!da.on || da.primed) return;
    da.primed = true;
    if ('speechSynthesis' in window) speechSynthesis.speak(new SpeechSynthesisUtterance(''));
    if (wantStanVoice()) try { sv.audio(); } catch { /* no Web Audio: phone voice */ }
  };
  document.addEventListener('pointerdown', primeVoice, true);

  function stopFor(el) {
    const key = el?.getAttribute('data-key');
    const found = key && S.lineByKey[key];
    const lines = Array.isArray(found) ? found : found ? [found] : [];
    const l = lines[0];
    if (!l) return null;
    const label = key.startsWith('bundle:') ? el.getAttribute('data-label') || addrText(l) : addrText(l);
    const d = S.dest[l.address_key]?.lat != null ? S.dest[l.address_key] : da.geo[l.address_key];
    const f = fmtNumber(l.number);
    return {
      key: `${key}|${d?.lat ?? ''}`, addressKey: l.address_key,
      label: d?.stop_name ? `${d.stop_name}: ${label}` : label,
      spoken: d?.stop_name ? `${d.stop_name}, ${label}` : label,
      at: d?.lat != null ? { lat: d.lat, lng: d.lng } : null,
      notes: stopNotes(lines.map((x) => ({ ...x, parts: partsOf(x) })), { bankNote: l.bankNote }),
      lookup: `${f.main} ${titleCase(l.street)}, Howick, Auckland`,
    };
  }
  function daTick(fix) {
    if (!da.on) return;
    const st = stopFor(body.querySelector('.tile.next'));
    if (st && !st.at && !da.tried.has(st.addressKey)) { // no position yet: look the address up once
      da.tried.add(st.addressKey);
      app.store.geocode(st.lookup).then((p) => { if (p) { da.geo[st.addressKey] = p; daTick(geo.last); } }).catch(() => {});
    }
    guide.setStop(st);
    if (!st) { drawDA({ mode: 'none' }); return; }
    if (!fix || Date.now() - fix.t > 30000) { drawDA({ mode: 'gps', label: st.label, notes: st.notes }); return; }
    const { view, say } = guide.update(fix);
    say.forEach(speak);
    // Get this stop's likely lines ready while driving to it, so Stan speaks the moment he's needed.
    const warmKey = `${st.key}|${view.routed ? 'r' : ''}`;
    if (da.voice && da.warmed !== warmKey && wantStanVoice() && sv.state === 'ready') { da.warmed = warmKey; guide.likelyLines().forEach((l) => sv.warm(l)); }
    drawDA(view);
  }
  function drawDA(v) {
    const turn = typeof v.angle === 'number';
    daArrow.hidden = !(turn || v.roundabout || v.arrived);
    daArrow.classList.toggle('arrived', !!v.arrived);
    daArrow.style.transform = turn && !v.arrived ? `rotate(${Math.round(v.angle)}deg)` : '';
    daArrow.classList.toggle('roundabout', !!v.roundabout && !v.arrived);
    daDist.textContent = v.distance != null && !v.arrived ? showDistance(v.distance) : '';
    daText.textContent = v.mode === 'none' ? 'No more stops on this screen.' : v.mode === 'gps' ? 'Waiting for GPS…'
      : v.mode === 'nopos' ? v.label : v.text;
    daNext.textContent = v.mode === 'nopos' ? 'No position for this stop yet: tap Maps'
      : v.mode === 'turn' ? `Then: ${v.label}${v.side ? ` · on your ${v.side}` : ''}`
      : v.mode === 'gps' ? v.label : v.side ? `On your ${v.side}` : '';
    daNotes.textContent = (v.notes || []).join(' · ');
    daNotes.hidden = !v.notes?.length;
    const state = v.routed ? 'route' : v.mode === 'turn' || v.mode === 'stop' ? 'point' : 'wait';
    daStanText.textContent = { route: 'Turn by turn', point: 'Pointing the way', wait: v.mode === 'gps' ? 'Waiting for GPS' : v.mode === 'nopos' ? 'No position yet' : 'All done here' }[state];
    stanState(daStanFace, state); stanState(navStan, state);
  }
  function assistant(on, byHand) {
    if (on === da.on) return;
    da.on = on;
    daPanel.hidden = !on;
    document.body.classList.toggle('da-on', on);
    abNav.setAttribute('aria-pressed', String(on));
    if (byHand) setPref('stb-da', on ? 'on' : 'off');
    da.off?.(); da.off = null;
    if (on) {
      if (byHand) { da.primed = true; if (wantStanVoice()) try { sv.audio(); } catch { /* phone voice */ } speak('Driver Assistant on.'); }
      da.off = geo.onFix(daTick);
      guide.setStop(null);
      daTick(geo.last);
    } else { hush(); stanTalk(daStanFace, false); stanTalk(navStan, false); }
    drawBar(body.querySelector('.tile.next'));
  }

  function goNext(force) {
    const el = body.querySelector('.tile.next');
    if (!el) return;
    const r = el.getBoundingClientRect();
    const top = (document.querySelector('.rh')?.getBoundingClientRect().bottom || 0) + (el.closest('.street')?.querySelector('h2')?.offsetHeight || 0) + 8;
    const bottom = innerHeight - actionbar.getBoundingClientRect().height;
    if (force || r.top < top + 8 || r.bottom > bottom - 8) {
      window.scrollBy({ top: r.top - top - (bottom - top - r.height) / 3, behavior: 'smooth' });
    }
  }

  const geo = new Geo(() => { updateSlim(); gpsChip.textContent = geo.label(); gpsChip.className = `st ${geo.state === 'ok' ? 'good' : geo.state === 'denied' ? 'warn' : ''}`; });
  hdr.geo = geo; geo.start(); updateSlim();

  // ---- On duty -> On the run (decision 0020): driving off, or the first tick, whichever comes first.
  const firstOpen = () => data.find((d) => !runDoneHere(d.run.id))?.run.id || data[0].run.id;
  const motion = new MotionWatch();
  const offMotion = geo.onFix((f) => {
    const st = duty();
    if (!st?.onDuty || st.state === 'on_run') return;
    if (motion.update(f)) { noteDuty('on_run', { source: 'auto', run_id: firstOpen() }, f); toast(stanMoment('depot.leave', { force: true }) || 'On the run. Drive safe!', null, { stan: 'wave' }); }
  });
  function runDoneHere(runId) {
    const st = status();
    const d = data.find((x) => x.run.id === runId);
    return !!d && (!!d.run.closed_at || (d.lines.length > 0 && d.lines.every((l) => st[`${l.run_id}::${l.line_key}`]?.done)));
  }
  // A run just finished: on to the next of My runs (here in this list, or open it), or offer Off duty.
  async function runFinished(runId) {
    const name = shortRoute(data.find((d) => d.run.id === runId).run.route);
    const mine = myRuns();
    const here = data.map((d) => d.run.id);
    let all = [];
    try { all = await app.store.listRuns(); } catch { /* offline: go by what's open */ }
    const finished = (id) => (here.includes(id) ? runDoneHere(id) : runComplete(all.find((r) => r.id === id) || {}));
    playSfx(onDuty() && mine.length && mine.every(finished) ? 'allDone' : 'runDone');
    const at = mine.indexOf(runId);
    const next = [...mine.slice(at + 1), ...mine.slice(0, Math.max(at, 0))].find((id) => id !== runId && !finished(id));
    if (next) {
      const nextRun = data.find((d) => d.run.id === next)?.run || all.find((r) => r.id === next);
      const nextName = nextRun ? shortRoute(nextRun.route) : 'your next run';
      if (here.includes(next)) {
        if (onDuty()) noteDuty('on_run', { source: 'move_on', run_id: next }, geo.last);
        if (S.show !== 'all' && S.show !== next) {
          S.show = next;
          if (seg) [...seg.children].forEach((b, i) => b.setAttribute('aria-pressed', String(['all', ...here][i] === next)));
          render();
        }
        toast(`✓ ${name} done. On to ${nextName}.`, null, { stan: 'hop' }); stanMoment('run.done');
        setTimeout(() => goNext(true), 600);
      } else {
        const go = () => { if (onDuty()) noteDuty('on_run', { source: 'move_on', run_id: next }, geo.last); location.hash = `#/r/${mine.filter((id) => !finished(id)).join('+')}`; };
        toast(`✓ ${name} done. Next: ${nextName}.`, { label: `Go to ${nextName}`, fn: go }, { stan: 'hop' }); stanMoment('run.done');
      }
      return;
    }
    if (onDuty() && mine.length && mine.every(finished)) {
      // The last delivery puts the crew off duty (decision 0057): me now, my helpers by the server, and a driver is asked for the end odometer.
      noteDuty('off_duty', { source: 'auto' }, geo.last);
      toast(`✓ ${name} done. That’s all your runs, so you’re off duty. ${stanMoment('all.done', { force: true }) || 'Stan-tastic!'}`, null, { stan: 'hop' });
      setTimeout(() => endOfShift(all.filter((r) => r.delivery_date === nzToday())), 900);
    } else if (onDuty() && !mine.length) {
      toast(`✓ ${name} done. ${stanMoment('all.done', { force: true }) || 'Stan-tastic!'}`, { label: 'Off duty', fn: () => goOffDuty() }, { stan: 'hop' });
    } else toast(`✓ ${name} done. ${stanMoment('run.done', { force: true }) || 'Stan-tastic!'}`, null, { stan: 'hop' });
  }
  const updateSync = (n = app.store.pendingCount()) => {
    updateSlim();
    if (app.store.mode === 'demo') { syncChip.textContent = 'On this phone'; syncChip.className = 'st'; return; }
    syncChip.textContent = n ? `${n} to send` : 'All sent';
    syncChip.className = `st ${n ? 'warn' : 'good'}`;
  };
  updateSync();
  const offSync = app.store.onSync(updateSync);

  // A driver can't tick today's stops until they're on duty and the start odometer is in (decision 0057). Never a dead end:
  // the way through is on the same screen.
  function lockedTick() {
    if (document.querySelector('.sheet')) return;
    if (app.locDenied === true && onDuty() && startOdoIn()) return locationAllowed().then((v) => { if (v === 'no') needLocation(() => locationAllowed().then((w) => { if (w !== 'no') toast('Location is on. Carry on.'); })); });   // switched off part-way through
    if (!onDuty()) { const close = openSheet('Go on duty first', h('p', null, 'Drivers go on duty and enter the odometer before the first stop. It only takes a moment.'), h('button', { class: 'btn primary big', onclick: () => { close(); location.hash = '#/'; } }, 'Go to On duty'), h('button', { class: 'btn big', style: 'margin-top:8px', onclick: () => close() }, 'Not yet')); return; }
    app.store.listRuns().catch(() => []).then((all) => leaveDepot(all.filter((r) => r.delivery_date === nzToday()), () => {}));
  }
  // One tap = one tile, or a whole bundle (e.g. Run 8 reception). A bundle
  // records an entry for every paper in it, same time and GPS, so the audit
  // keeps each obligation while the driver makes one handover.
  async function tap(line) { return tapMany([line], addrText(line), `${line.run_id}::${line.line_key}`); }
  // Tapping a green tile unticks it. That's right for a slip made a moment ago, but a tile ticked a while back (or by
  // someone else) is more often tapped by a driver arriving at the letterbox, which silently undid a real delivery
  // (Run 13, 18 Nov 2026). So an older tick asks first, and offers "Delivered just now", which keeps it ticked with the
  // right time and place. decision 0037
  const UNTICK_ASK_MS = 60e3;
  function askUntick(lines, label, flashKey, cur) {
    const latest = cur.reduce((a, b) => (String(a.device_time) > String(b.device_time) ? a : b));
    const who = [...new Set(cur.map((c) => c.user_name).filter(Boolean))]; const mine = who.length === 1 && who[0] === app.me.name;
    const when = new Date(latest.device_time).toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit' });
    stanMoment('untick');
    const close = openSheet('Already ticked',
      h('p', { style: 'margin:0 0 12px' }, `${label} was ticked at ${when}${mine ? '' : ` by ${who.join(' and ') || 'someone'}`}. What would you like to do?`),
      h('div', { class: 'menu-group' },
        menuItem('✓ Delivered just now', () => { close(); tapMany(lines, label, flashKey, { redo: true }); }, { hint: 'Keeps it ticked, with the time and place from now' }),
        menuItem('Untick it', () => { close(); tapMany(lines, label, flashKey, { sure: true }); }, { hint: 'It hasn’t been delivered yet' }),
        menuItem('Leave it as it is', () => close(), { hint: `Stays ticked at ${when}` })));
  }
  async function tapMany(lines, label, flashKey, opts = {}) {
    const st = status();
    const done = opts.redo || !lines.every((l) => st[`${l.run_id}::${l.line_key}`]?.done);
    const now = Date.now();
    if (done && date === nzToday() && tickLocked()) return lockedTick();
    if (!done && !opts.sure) {
      const cur = lines.map((l) => st[`${l.run_id}::${l.line_key}`]).filter(Boolean);
      const newest = Math.max(...cur.map((c) => Date.parse(c.device_time) || 0));
      if (now - newest > (globalThis.__stbUntickAskMs ?? UNTICK_ASK_MS) || cur.some((c) => c.user_name && c.user_name !== app.me.name)) return askUntick(lines, label, flashKey, cur);
    }
    const fresh = geo.last && now - geo.last.t < 15000;
    const evs = lines.map((l) => {
      const e = {
        id: uuid(), run_id: l.run_id, line_key: l.line_key, address_key: l.address_key, route: l.route,
        done, outcome: done ? 'delivered' : 'undone', user_name: app.me.name, device_time: new Date(now).toISOString(), device: deviceLabel(),
      };
      if (fresh) Object.assign(e, { lat: geo.last.lat, lng: geo.last.lng, accuracy_m: geo.last.acc, fix_age_ms: now - geo.last.t });
      return e;
    });
    const wasDone = done ? [...new Set(lines.map((l) => l.run_id))].filter(runDoneHere) : [];
    S.events.push(...evs);
    if (done) {
      const st = duty();
      if (st?.onDuty && st.state !== 'on_run') noteDuty('on_run', { source: 'tick', run_id: lines[0].run_id }, geo.last);
      for (const id of new Set(lines.map((l) => l.run_id))) if (!wasDone.includes(id) && runDoneHere(id)) setTimeout(() => runFinished(id), 300);
    }
    if (done) for (const l of lines) { da.myTicks[l.route] = (da.myTicks[l.route] || 0) + 1; if (da.myTicks[l.route] === 10) setPref(`stb-knows-${l.route}`, '1'); }
    S.flash = done ? flashKey : null;
    app.store.addEvents(evs, !fresh);
    if (navigator.vibrate) navigator.vibrate(done ? 15 : [10, 40, 10]);
    if (done) { S.tickStep = nextTickStep(S.tickStep, Date.now()); playSfx('tick', { step: S.tickStep.step }); walk?.toss(); } else playSfx('untick');
    const wasNext = body.querySelector('.tile.next')?.getAttribute('data-key') === flashKey;
    S.last = done ? { lines, label, flashKey } : (S.last?.flashKey === flashKey ? null : S.last);
    if (hdr.open) setHdr(false);   // a tick folds the header back (decision 0098)
    render();
    if (done && wasNext) goNext(false); // ticked the next stop: bring the new one into view
    // The stop after this one isn't a plain paper in the box (two papers, a stop or restart, a complaint; not the everyday notes, which a third of tiles carry): say so before
    // the thumb gets there on autopilot (decision 0051).
    if (done) { const nx = body.querySelector('.tile.next'); if (nx?.dataset.heads && S.headsFor !== nx.dataset.key) { S.headsFor = nx.dataset.key; nx.classList.add('heads-up'); setTimeout(() => playSfx('headsup'), 220); if (navigator.vibrate) setTimeout(() => navigator.vibrate([20, 60, 20]), 220); } }
    if (!fresh) {
      const fix = await geo.fixFor(now);
      const patch = fix ? { lat: fix.lat, lng: fix.lng, accuracy_m: fix.acc, fix_age_ms: Math.max(0, now - fix.t) } : {};
      app.store.patchEvents(evs.map((e) => e.id), patch);
    }
  }

  // ---- couldn't deliver / short ----------------------------------------
  // Tick the stop as usual, then ⚠ in the bottom bar. The tick stays in the
  // history; the problem is a new entry after it (decision 0014).
  const PROBLEMS = ['Gate locked', 'Dog', 'No letterbox / can\u2019t find it', 'Door code didn\u2019t work', 'Not safe', 'Ran out of papers'];
  function recordOutcome(last, outcome, reason, qty) {
    const now = new Date().toISOString();
    const fix = geo.last && Date.now() - geo.last.t < 60000 ? geo.last : null;
    const evs = last.lines.map((l) => ({
      id: uuid(), run_id: l.run_id, line_key: l.line_key, address_key: l.address_key, route: l.route,
      done: true, outcome, reason: reason || null, qty_delivered: outcome === 'futile' ? 0 : qty ?? null,
      user_name: app.me.name, device_time: now, device: deviceLabel(),
      ...(fix ? { lat: fix.lat, lng: fix.lng, accuracy_m: fix.acc, fix_age_ms: Date.now() - fix.t } : {}),
    }));
    S.events.push(...evs);
    app.store.addEvents(evs, false);
    playSfx('problem'); if (navigator.vibrate) navigator.vibrate([40, 80, 40, 80, 40]);
    S.last = { ...last, problem: outcome === 'futile' ? 'Not delivered' : outcome === 'short' ? `Short ${qty}/${qtyOf(last.lines)}` : null };
    if (outcome === 'delivered') S.last.problem = null;
    render();
  }
  const qtyOf = (lines) => lines.reduce((n, l) => n + partsOf(l).reduce((m, p) => m + p.qty, 0), 0);
  // A note on a tile, for everyone, every day (Lisa's idea, 19 Nov 2026; decision 0075): "leave by the side gate".
  function openTileNote(t) {
    const key = t.lines[0].address_key; const cur = S.notes[key];
    const box = h('textarea', { class: 'note-input', rows: 3, maxlength: 200, placeholder: 'e.g. Leave by the side gate' }, cur?.note || '');
    const save = async (note) => {
      try { const got = await app.store.saveTileNote(key, note); S.notes = { ...S.notes, ...got }; if (!note) delete S.notes[key]; render(); toast(note ? 'Note saved. Everyone sees it on this tile.' : 'Note cleared.'); }
      catch (e) { toast(`Couldn\u2019t save the note: ${e.message}`); }
    };
    const close = openSheet(`Note for ${t.label}`,
      h('p', { class: 'small muted', style: 'margin:0 0 8px' }, cur ? `From ${cur.updated_by}. Everyone sees it on this tile, every day.` : 'Everyone sees it on this tile, every day, until someone clears it.'),
      box,
      h('button', { class: 'btn primary big', style: 'margin-top:8px', onclick: () => { const v = box.value.trim(); close(); save(v || null); } }, 'Save note'),
      cur ? h('button', { class: 'btn big', style: 'margin-top:8px', onclick: () => { close(); save(null); } }, 'Clear the note') : null);
    setTimeout(() => box.focus(), 300);
  }
  function openProblem(last) {
    const total = qtyOf(last.lines);
    openSheet(`Problem at ${last.label}`,
      h('p', { class: 'small muted', style: 'margin:0 0 8px' }, 'Saved with the time and GPS, so Dispatch can answer a complaint.'),
      (close) => h('div', { class: 'menu-group' }, menuItem(S.notes[last.lines[0].address_key] ? 'Change the note on this tile\u2026' : 'Add a note to this tile\u2026', () => { close(); openTileNote(last); }, { hint: 'For everyone, every day: a gate, a dog, where to leave it' })),
      last.lines.some((l) => partsOf(l).some((p) => isMagazine(p.pub) && !p.late)) && date >= nzToday() ? (close) => h('div', { class: 'menu-group' }, h('div', { class: 'menu-head' }, 'Magazine late'),
        menuItem('Deliver it tomorrow or on a Special run\u2026', () => { close(); runLate({ keys: last.lines.map((l) => l.address_key), label: last.label }); }, { hint: 'Not at the depot, came in late, or not enough copies' })) : null,
      (close) => h('div', { class: 'menu-group' }, h('div', { class: 'menu-head' }, 'Couldn\u2019t deliver'),
        ...PROBLEMS.map((r) => menuItem(r, () => { close(); recordOutcome(last, 'futile', r); })),
        menuItem('Other reason…', () => { close(); openOtherReason(last); })),
      last.lines.length === 1 && partsOf(last.lines[0]).length > 1 ? (close) => h('div', { class: 'menu-group' }, h('div', { class: 'menu-head' }, 'Not all of it delivered'),
        menuItem('Pick what was delivered\u2026', () => { close(); openPart(last); }, { hint: 'Say why for the rest, and send it later today, tomorrow or to another driver' })) : null,
      total > 1 && !(last.lines.length === 1 && partsOf(last.lines[0]).length > 1) ? (close) => h('div', { class: 'menu-group' }, h('div', { class: 'menu-head' }, `Delivered fewer than ${total}`),
        h('div', { class: 'seg qty-seg' }, Array.from({ length: Math.min(total - 1, 20) }, (_, i) => i + 1).map((n) =>
          h('button', { onclick: () => { close(); recordOutcome(last, 'short', 'Short', n); } }, String(n))))) : null,
      last.problem ? (close) => h('div', { class: 'menu-group' }, menuItem('It was delivered after all', () => { close(); recordOutcome(last, 'delivered', null, total); })) : null);
  }

  // Part of a stop delivered (Mike, 17 Dec 2026): pick the papers that went in the box; each one that didn't needs a
  // reason and what happens to it: left, later today (Special run), tomorrow (same run), or another driver today.
  // The stop keeps the time it was ticked, so a missed magazine doesn't move the delivery time. Any paper, not just magazines.
  async function openPart(last) {
    const line = last.lines[0]; const parts = partsOf(line).filter((p) => !p.late);   // a paper held over from yesterday is just delivered or not
    const runRoute = line.route || S.data.find((d) => d.run.id === line.run_id)?.run.route;
    const crew = (app.crew ||= await app.store.crewList().catch(() => [])).filter((c) => !c.extra && c.name !== app.me.name && c.crew !== 'helper').map((c) => c.name);
    const delivered = new Set(); const misses = {};
    const box = h('div', { class: 'late-form part-form' });
    const draw = (close) => {
      const res = partDelivery(parts, delivered, misses);
      box.replaceChildren(
        h('div', { class: 'choice-label' }, 'Tick what went in the box'),
        h('div', { class: 'late-runs' }, parts.map((p) => h('label', { class: 'late-run' }, h('input', { type: 'checkbox', checked: delivered.has(p.pub) ? '' : null, onchange: (e) => { if (e.target.checked) delivered.add(p.pub); else delivered.delete(p.pub); draw(close); } }), ` ${p.pub}${p.qty > 1 ? ` \u00d7${p.qty}` : ''}${p.late ? ' (held over)' : ''}`))),
        ...parts.filter((p) => !delivered.has(p.pub)).map((p) => { const m = (misses[p.pub] ||= {}); return h('div', { class: 'part-miss' },
          h('div', { class: 'part-miss-head' }, `${p.pub} not delivered`),
          h('div', { class: 'choice-label' }, 'Why?'),
          h('div', { class: 'seg late-reasons' }, Object.entries(LATE_REASONS).map(([k, t]) => h('button', { 'aria-pressed': String(m.reason === k), onclick: () => { m.reason = k; draw(close); } }, t))),
          h('div', { class: 'choice-label' }, 'What happens to it?'),
          h('div', { class: 'seg late-reasons' }, Object.entries(MISS_ACTIONS).filter(([k]) => k !== 'hand' || crew.length).map(([k, t]) => h('button', { 'aria-pressed': String(m.action === k), onclick: () => { m.action = k; draw(close); } }, t))),
          m.action === 'hand' ? h('div', { class: 'seg late-reasons' }, crew.map((n) => h('button', { 'aria-pressed': String(m.to === n), onclick: () => { m.to = n; draw(close); } }, n))) : '');
        }),
        !res.ok ? h('p', { class: 'part-need' }, res.need) : '',
        h('button', { class: 'btn primary big', disabled: res.ok ? null : '', onclick: () => save(close, res) }, 'Save'));
    };
    const save = async (close, res) => {
      if (!res.ok) return;
      const st = status()[`${line.run_id}::${line.line_key}`];
      // Keep the time of the tick: a paper that didn't go in doesn't move when the stop was delivered.
      const at = st?.done && st.device_time ? new Date(Date.parse(st.device_time) + 1).toISOString() : new Date().toISOString();
      const fix = geo.last && Date.now() - geo.last.t < 60000 ? geo.last : null;
      const ev = { id: uuid(), run_id: line.run_id, line_key: line.line_key, address_key: line.address_key, route: runRoute, done: true, outcome: res.outcome,
        reason: res.reason || null, qty_delivered: res.outcome === 'futile' ? 0 : res.qtyDelivered, user_name: app.me.name, device_time: at, device: deviceLabel(),
        ...(fix && !st?.done ? { lat: fix.lat, lng: fix.lng, accuracy_m: fix.acc, fix_age_ms: Date.now() - fix.t } : {}) };
      S.events.push(ev); app.store.addEvents([ev], false);
      close();
      const moved = res.missed.filter((m) => m.action !== 'leave');
      try {
        if (moved.length) {
          const [items, runs, seqs] = await Promise.all([app.store.loadLate([date]), app.store.listRuns(), app.store.loadSequences([runRoute])]);
          const dayRoutes = runs.filter((r) => r.delivery_date === date).map((r) => r.route);
          for (const m of moved) {
            const mode = m.action === 'next_day' ? 'next_day' : 'special'; const handTo = m.action === 'hand' ? m.to : null;
            const open = mode === 'special' ? items.find((x) => x.mode === 'special' && x.special_run_id && (x.hand_to || null) === handTo && runs.some((r) => r.id === x.special_run_id && !r.closed_at)) : null;
            const sr = open?.special_route || nextSpecialRoute(dayRoutes);
            const item = makeLateItem({ fromDate: date, pub: m.pub, mode, routes: [runRoute], runs: S.data, by: app.me.name, reason: m.reason, keys: new Set([line.address_key]), specialRoute: mode === 'special' ? sr : null, handTo });
            const saved = await app.store.saveLate(item, { seqs, appendTo: open?.special_run_id || null });
            items.push(saved); if (!open && saved.special_route) dayRoutes.push(saved.special_route);
            if (handTo) app.store.addNotice({ body: `${m.pub} for ${last.label} (from ${shortRoute(runRoute)}) is on ${specialName(saved.special_route)} for you today. Open it from the Runs page.`, to_names: [handTo], expires_at: expiryFor('day') }).catch(() => {});
          }
        }
        toast(moved.length ? `Saved. ${moved.map((m) => `${m.pub}: ${m.action === 'next_day' ? 'tomorrow' : m.action === 'hand' ? `${m.to} today` : 'later today'}`).join(' \u00b7 ')}.` : 'Saved, with the reason.');
        if (moved.length) route(); else { S.last = { ...last, problem: res.outcome === 'futile' ? 'Not delivered' : res.outcome === 'short' ? 'Part delivered' : null }; render(); }
      } catch (e) { toast(`The stop is saved, but moving the rest didn\u2019t work: ${e.message}`); }
    };
    openSheet(`What went in at ${last.label}?`, (close) => { draw(close); return box; });
  }

  function openOtherReason(last) {
    const input = h('input', { class: 'search', type: 'text', maxlength: '80', placeholder: 'e.g. Road closed', 'aria-label': 'What stopped the delivery?', autocomplete: 'off' });
    const save = (close) => { const r = input.value.trim(); if (!r) { input.focus(); return; } close(); recordOutcome(last, 'futile', r); };
    openSheet(`Problem at ${last.label}`,
      (close) => h('form', { class: 'menu-group', onsubmit: (e) => { e.preventDefault(); save(close); } },
        h('div', { class: 'menu-head' }, 'What stopped the delivery?'), input,
        h('button', { class: 'btn primary', type: 'submit' }, 'Save as not delivered')));
    setTimeout(() => input.focus(), 50);
  }

  // ---- delivery photos -------------------------------------------------
  // For addresses that complain about non-delivery: a photo of the paper in
  // the box, stamped with the address and time, saved to the run and ready to
  // send on WhatsApp.
  const watched = (l) => (S.watch[l.route] || []).includes(l.address_key);
  const photosOf = (l) => photosForAddress(S.photos, l);
  // A photo is asked for at watched addresses, complaints, and new starts on their first sheet (Mike, 13 Nov 2026:
  // a first-day photo settles "new start not actioned" before it's raised).
  const wantsPhoto = (l) => watched(l) || (l.flags || []).some((f) => f.type === 'complaint' || f.type === 'start');
  const camInput = h('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true });
  document.body.append(camInput);
  let camFor = null;
  camInput.addEventListener('change', () => {
    const f = camInput.files[0]; camInput.value = '';
    if (f && camFor) photoTaken(camFor, f);
  });
  // Tapping a tile's photo shows the photos already taken at that address, full screen, with when they were taken
  // and a way to save them. Adding another is its own button (decision 0099).
  async function viewPhotos(l) {
    const list = photosOf(l);
    const addr = `${l.number} ${titleCase(l.street)}`;
    const urls = await app.store.photoUrls(list.filter((p) => p.path && !p.url).map((p) => p.path));
    const figs = list.map((p) => {
      const src = p.url || urls[p.path];
      const name = photoFileName(addr, p);
      return h('figure', { class: 'photo-fig' },
        src ? h('img', { class: 'photo-full', src, alt: `Delivery photo, ${addr}, ${photoCaption(p)}` })
          : h('div', { class: 'photo-missing' }, app.store.mode === 'demo' ? 'Demo mode keeps no photo files.' : 'This photo can’t be loaded just now. Check your signal and try again.'),
        h('figcaption', null, photoCaption(p)),
        src ? h('a', { class: 'btn big', href: src, download: name, target: '_blank', rel: 'noopener', onclick: async (e) => {
          // Phones that can share a file offer Save to photos / WhatsApp; otherwise the link downloads it.
          try {
            const f = new File([await (await fetch(src)).blob()], name, { type: 'image/jpeg' });
            if (navigator.canShare?.({ files: [f] })) { e.preventDefault(); await navigator.share({ files: [f], text: `${addr}, ${photoCaption(p)}` }); }
          } catch { /* the plain link still works */ }
        } }, 'Save photo') : null);
    });
    const close = () => { panel.remove(); document.removeEventListener('keydown', esc); };
    const esc = (e) => { if (e.key === 'Escape') close(); };
    const panel = h('div', { class: 'sheet-backdrop photo-viewer', onclick: (e) => { if (e.target === panel) close(); } },
      h('div', { class: 'sheet photo-sheet', role: 'dialog', 'aria-label': `Delivery photos at ${addr}` },
        h('div', { class: 'sheet-head' }, h('h2', null, `📷 ${addr}`), h('button', { class: 'icon-btn', 'aria-label': 'Close', onclick: close }, '✕')),
        ...figs,
        h('div', { style: 'display:flex;gap:8px;margin-top:10px' },
          h('button', { class: 'btn', style: 'flex:1', onclick: () => { close(); takePhoto(l); } }, 'Add another photo'),
          h('button', { class: 'btn', style: 'flex:1', onclick: close }, 'Done'))));
    document.addEventListener('keydown', esc);
    document.body.append(panel);
  }
  function takePhoto(l) { camFor = l; camLater = false; camInput.click(); }
  // A photo for any address, added afterwards from the camera or the phone's gallery
  // (Lisa, 11 Nov 2026: she photographed 27 Luplau with the phone's camera and had nowhere to put it).
  const galleryInput = h('input', { type: 'file', accept: 'image/*', hidden: true });
  document.body.append(galleryInput);
  let camLater = false;
  galleryInput.addEventListener('change', () => {
    const f = galleryInput.files[0]; galleryInput.value = '';
    if (f && camFor) photoTaken(camFor, f, { later: true });
  });
  function addPhotoLater() {
    const lines = S.data.flatMap((d) => d.lines.map((l) => ({ ...l, route: l.route || d.run.route, run_id: l.run_id || d.run.id })));
    const q = h('input', { type: 'search', placeholder: 'Number or street, e.g. 27 Luplau', 'aria-label': 'Find the address', class: 'pick-search' });
    const list = h('div', { class: 'pick-list' });
    let picked = null;
    const choose = h('div', { class: 'menu-group', hidden: true });
    const draw = () => {
      const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
      const hits = lines.filter((l) => words.every((w) => `${l.number} ${l.street}`.toLowerCase().includes(w))).slice(0, 8);
      list.replaceChildren(...(words.length ? hits.map((l) => h('button', { class: `menu-item ${picked === l ? 'on' : ''}`, onclick: () => { picked = l; draw(); } }, addrText(l))) : []));
      choose.hidden = !picked;
    };
    q.oninput = () => { picked = null; draw(); };
    openSheet('Add a photo to an address',
      h('p', { class: 'small muted', style: 'margin:0 0 8px' }, 'For a photo you didn\u2019t take straight after ticking. It\u2019s saved to that address on this run and marked as added later. A photo chosen from the phone that took it keeps its own time, and if the stop isn\u2019t ticked, the delivery is recorded at that time.'),
      q, list,
      (close) => { choose.append(
        menuItem('📷 Take a photo now', () => { close(); camFor = picked; camLater = true; camInput.click(); }),
        menuItem('🖼 Choose from my photos', () => { close(); camFor = picked; galleryInput.click(); })); return choose; });
    setTimeout(() => q.focus(), 50);
  }

  // A dispatcher's drags change the usual order for everyone, so someone else's drags change theirs.
  // "Keep my own order" gives them an order nobody else can move (Mike via Stan, 14 Nov 2026; decision 0031).
  async function keepMyOrder() {
    const runs = visibleData().filter((d) => !S.seq[d.run.route]?.mine);
    const list = h('div', { class: 'menu-group' }, h('p', { class: 'small muted' }, 'Looking for your last order…'));
    const close = openSheet('Keep my own order',
      h('p', { class: 'small muted', style: 'margin:0 0 8px' }, 'The usual order is shared: when anyone in Dispatch moves tiles, it moves for everyone. Your own order is only yours. It stays as you left it, your moves change only yours, and you can go back to the usual order any time from this menu.'), list);
    const keep = (d, keys, msg) => { const route = d.run.route; S.seq[route] = { keys, by: app.me.name, at: new Date().toISOString(), mine: true }; S.useCustom = true; app.store.saveSequence(route, keys, app.me.name, { own: true }); close(); render(); toast(msg); };
    const items = [];
    for (const d of runs) {
      const route = d.run.route; const usual = app.store.sharedSequence(route); const now = orderedLines(d).map((l) => l.address_key);
      const last = usual?.by === app.me.name ? null : await app.store.myLastOrder(route);
      if (last && last.keys.join() !== (usual?.keys || []).join()) items.push(menuItem(`${shortRoute(route)}: go back to my last order`, () => keep(d, last.keys, `${shortRoute(route)} is back in your order. Only you see it.`),
        { hint: `You saved it ${fmtStamp(last.at)}${usual?.by ? `; ${usual.by} changed the usual order ${fmtStamp(usual.at)}` : ''}` }));
      items.push(menuItem(`${shortRoute(route)}: keep the order as it is now`, () => keep(d, mergeOrder(usual?.keys, now), `Saved as your own order for ${shortRoute(route)}. Only you see it.`), { hint: 'It stays like this for you, whatever anyone else moves' }));
    }
    list.replaceChildren(...items);
  }

  async function photoTaken(l, file, opts = {}) {
    const later = !!(opts.later || camLater); camLater = false;
    // A photo from the gallery says for itself when (and sometimes where) it was taken (decision 0030).
    // If the photo doesn't say, the file's own date is used when it's from the last two days.
    let exif = null;
    if (later) { try { exif = readExif(new Uint8Array(await file.slice(0, 262144).arrayBuffer())); } catch { /* no details in this file */ } }
    const proof = opts.later ? photoProof(exif, date) : { ok: false, at: null, why: '' };
    const shot = proof.at && +proof.at < Date.now() + 5 * 60e3 ? proof.at : later && file.lastModified && Date.now() - file.lastModified < 48 * 3600e3 ? new Date(file.lastModified) : null;
    const when = shot || new Date();
    const fix = later ? (proof.at && exif?.lat != null ? { lat: exif.lat, lng: exif.lng } : null) : geo.last && Date.now() - geo.last.t < 60000 ? geo.last : null;
    const addr = `${l.number} ${titleCase(l.street)}`;
    const stamp = [addr, `${shortRoute(l.route)} · ${when.toLocaleString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}`,
      later ? `${proof.at ? 'Time from the photo · added' : 'Added'} later by ${app.me.name}` : `Delivered by ${app.me.name}${fix ? ` · GPS ${fix.lat.toFixed(5)}, ${fix.lng.toFixed(5)}` : ''}`];
    // The photo is the proof: if this stop has no tick, record the delivery at the photo's own time.
    let proofNote = null;
    if (opts.later) {
      const key = `${l.run_id}::${l.line_key}`; const cur = status()[key]; const at = proof.at?.toISOString();
      const hms = proof.at ? proof.at.toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit', second: '2-digit' }) : '';
      if (!proof.ok) proofNote = ['small muted', `The delivery wasn’t ticked from this photo: ${proof.why}`];
      else if (cur?.done) proofNote = ['small muted', `Photo taken ${hms}. This stop was already ticked, so the tick is left as it is.`];
      else if (cur && cur.device_time > at) proofNote = ['small muted', `Photo taken ${hms}. This stop was unticked after that, so it’s left unticked.`];
      else {
        const e = { id: uuid(), run_id: l.run_id, line_key: l.line_key, address_key: l.address_key, route: l.route, done: true, outcome: 'delivered', method: 'photo',
          user_name: app.me.name, device_time: at, device: deviceLabel(), ...(fix ? { lat: fix.lat, lng: fix.lng } : {}) };
        S.events.push(e); app.store.addEvents([e]); render();
        proofNote = ['small ok', `✓ Delivery recorded at ${hms}, the time on the photo.`];
      }
    }
    let blob;
    try { blob = await stampPhoto(file, stamp); } catch { blob = file; }
    const name = `${addr.replace(/[^A-Za-z0-9]+/g, '-')}-${when.toISOString().slice(0, 16).replace(/[:T]/g, '')}.jpg`;
    const photoFile = new File([blob], name, { type: 'image/jpeg' });
    const shareText = `Delivered: ${addr}, ${when.toLocaleString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} (${shortRoute(l.route)})`;

    // Taking the photo counts as delivering, if it isn't ticked yet.
    if (!later && !status()[`${l.run_id}::${l.line_key}`]?.done) tap(l);

    const meta = { run_id: l.run_id, route: l.route, line_key: l.line_key, address_key: l.address_key, date, user_name: app.me.name, lat: fix?.lat, lng: fix?.lng, taken_at: when.toISOString(), added_later: later };
    const saveMsg = h('div', { class: 'small muted' }, 'Saving to the run…');
    const save = async () => {
      saveMsg.className = 'small muted'; saveMsg.textContent = 'Saving to the run…';
      try {
        await app.store.savePhoto(blob, meta);
        S.photos.push({ ...meta, taken_at: when.toISOString(), url: URL.createObjectURL(blob) }); render();
        saveMsg.className = 'small ok'; saveMsg.textContent = app.store.mode === 'demo' ? 'Kept on this phone (demo mode).' : '✓ Saved to the run.';
      } catch (e) {
        saveMsg.className = 'small fail';
        saveMsg.replaceChildren(`Not saved yet (${navigator.onLine ? e.message : 'no signal'}). `, h('button', { class: 'link', style: 'padding:0', onclick: save }, 'Try again'));
      }
    };
    save();

    const url = URL.createObjectURL(photoFile);
    const watchBox = h('input', { type: 'checkbox', checked: watched(l), onchange: async (e) => {
      const on = e.target.checked;
      const list = new Set(S.watch[l.route] || []); if (on) list.add(l.address_key); else list.delete(l.address_key);
      S.watch[l.route] = [...list]; render();
      try { await app.store.setWatch(l.route, l.address_key, on, app.me.name); } catch (err) { toast(`Couldn't save that: ${err.message}`); }
    } });
    const canShareFile = !!(navigator.canShare && navigator.canShare({ files: [photoFile] }));
    const close = () => { panel.remove(); URL.revokeObjectURL(url); };
    const panel = h('div', { class: 'sheet-backdrop', onclick: (e) => { if (e.target === panel) close(); } },
      h('div', { class: 'sheet photo-sheet' },
        h('h2', null, `📷 ${addr}`),
        h('img', { class: 'photo-preview', src: url, alt: `Delivery photo, ${addr}` }),
        saveMsg, proofNote ? h('div', { class: proofNote[0] }, proofNote[1]) : null,
        h('button', { class: 'btn primary big', onclick: async () => {
          try {
            if (canShareFile) await navigator.share({ files: [photoFile], text: shareText });
            else { const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove(); toast('Photo downloaded. Send it from your gallery.'); }
          } catch { /* share closed */ }
        } }, canShareFile ? 'Send (WhatsApp…)' : 'Save photo to phone'),
        h('label', { class: 'choice' }, watchBox, h('span', null, 'Ask for a photo at this address every delivery')),
        h('div', { style: 'display:flex;gap:8px;margin-top:10px' },
          h('button', { class: 'btn', style: 'flex:1', onclick: () => { close(); takePhoto(l); } }, 'Take another'),
          h('button', { class: 'btn', style: 'flex:1', onclick: close }, 'Done'))));
    document.body.append(panel);
  }

  // How a run is laid out: a route layout (Run 8 village) if it has one,
  // otherwise street blocks in your order (or the sheet's).
  function groupsFor(d) {
    const layout = layoutFor(d.run.route);
    const lines = d.lines.map((l) => ({ ...l, route: d.run.route }));
    if (layout) return { fixed: true, ...arrange(layout, lines) };
    const groups = [];
    for (const l of inOrder(d, lines)) {
      const last = groups[groups.length - 1];
      if (last && last.street === l.street) last.lines.push(l); else groups.push({ type: 'street', street: l.street, lines: [l] });
    }
    return { fixed: false, groups };
  }

  function render() {
    try { drawCheck(); } catch { checkSlot.replaceChildren(); }
    const st = status();
    try { drawShare(st); } catch { shareSlot.replaceChildren(); }
    const isDone = (l) => !!st[`${l.run_id}::${l.line_key}`]?.done;
    const visibleRuns = S.show === 'all' ? S.data : S.data.filter((d) => d.run.id === S.show);
    const laid = visibleRuns.map((d) => ({ d, ...groupsFor(d) }));

    // Progress counts stops (a tile, or one handover bundle); copies count papers.
    let stops = 0; let stopsDone = 0; let copies = 0; let copiesDone = 0;
    for (const { groups } of laid) {
      for (const g of groups) {
        if (g.type === 'bundle') { stops += 1; if (g.lines.every(isDone)) stopsDone += 1; } else { stops += g.lines.length; stopsDone += g.lines.filter(isDone).length; }
        for (const l of g.lines) { copies += l.qty; if (isDone(l)) copiesDone += l.qty; }
      }
    }
    fbProg.replaceChildren(h('b', null, `${stopsDone}/${stops}`), ` · ${copiesDone}/${copies} items`);
    fbFill.style.width = `${stops ? (100 * stopsDone) / stops : 0}%`;
    walk?.set(stopsDone, stops);
    S.progress = { done: stopsDone, total: stops, runIds: visibleRuns.map((d) => d.run.id) };
    // Everything open (all of My runs), for the finish time: stops done and left, and runs not started.
    const all = { done: 0, total: 0, unstarted: 0 };
    for (const d of S.data) {
      let n = 0; let dn = 0;
      for (const g of (S.show === 'all' || d.run.id === S.show ? laid.find((x) => x.d === d) : groupsFor(d)).groups) {
        if (g.type === 'bundle') { n += 1; if (g.lines.every(isDone)) dn += 1; } else { n += g.lines.length; dn += g.lines.filter(isDone).length; }
      }
      all.done += dn; all.total += n; if (n && !dn) all.unstarted += 1;
    }
    S.all = all;
    tick();

    const q = S.query;
    const match = (l) => !q || `${l.number} ${l.street} ${l.note || ''} ${l.pub}`.toLowerCase().includes(q);
    const visible = (l) => match(l) && !(S.todoOnly && isDone(l));
    const out = [];
    S.blocks = {};
    for (const { d, groups, fixed } of laid) {
      if (visibleRuns.length > 1 || fixed) {
        out.push(h('div', { class: 'route-divider' }, fixed ? `${shortRoute(d.run.route)} · ${layoutFor(d.run.route).name}` : shortRoute(d.run.route),
          !fixed && S.useCustom && pickOf(d) ? ` · ${pickLabel(pickOf(d))}` : !fixed && S.useCustom && hasCustom(d) ? ' · your order' : ''));
      }
      groups.forEach((g, gi) => {
        const id = `${d.run.id}:${gi}`;
        const nDone = g.lines.filter(isDone).length;
        const allDone = nDone === g.lines.length;
        if (g.type === 'bundle') {
          if (!g.lines.some(match) || (S.todoOnly && allDone)) return;
          out.push(h('section', { class: `street village ${allDone ? 'all-done' : ''}`, 'data-run': d.run.id, 'data-fixed': '1' },
            sectionHead(d, g.section, `${allDone ? 1 : 0}/1 · ${g.qty} items`),
            bundleTile(d, g, st, allDone)));
          return;
        }
        if (g.type === 'section') {
          const banks = g.banks.map((b) => ({ ...b, shown: b.lines.filter(visible) })).filter((b) => b.shown.length);
          if (!banks.length) return;
          out.push(h('section', { class: `street village ${allDone ? 'all-done' : ''}`, 'data-run': d.run.id, 'data-fixed': '1' },
            sectionHead(d, g.section, `${nDone}/${g.lines.length}`),
            banks.map((b) => [
              b.label ? h('h3', { class: `bank ${b.id === '?' ? 'unmapped' : ''}` }, b.label,
                h('span', { class: 'count' }, `${b.lines.filter(isDone).length}/${b.lines.length}`)) : null,
              h('div', { class: 'tiles' }, b.shown.map((l) => tile(l, st[`${l.run_id}::${l.line_key}`], { fixed: true }))),
            ])));
          return;
        }
        const shown = g.lines.filter(visible);
        if (!shown.length) return;
        if (!fixed) S.blocks[id] = { runId: d.run.id, route: d.run.route, keys: g.lines.map((l) => l.address_key), label: titleCase(g.street) };
        const title = g.type === 'review' ? 'Needs review: not a known building' : titleCase(g.street);
        out.push(h('section', { class: `street ${g.type === 'review' ? 'review' : ''} ${allDone ? 'all-done' : ''}`, 'data-run': d.run.id, 'data-block': fixed ? null : id, 'data-fixed': fixed ? '1' : null },
          h('h2', null, title, h('span', { class: 'count' }, `${nDone}/${g.lines.length}`)),
          h('div', { class: 'tiles' }, shown.map((l) => tile(l, st[`${l.run_id}::${l.line_key}`], { fixed, showStreet: g.type === 'review' })))));
      });
    }
    if (!out.some((n) => n.tagName === 'SECTION')) {
      out.push(h('div', { class: 'finished' }, q ? 'No match.' : S.todoOnly && stopsDone === stops ? stanSays('Run complete. Stan-tastic!', { pose: 'hop' }) : 'Nothing to show.'));
    }
    body.replaceChildren(...out);
    body.classList.toggle('as-list', layoutIsList());
    // The next stop: the first tile not yet done, in reading order.
    const next = body.querySelector('.tile:not(.done)');
    if (next && !q) next.classList.add('next');
    drawBar(q ? null : next);
    S.flash = null;
    const custom = S.data.some((d) => !layoutFor(d.run.route) && hasCustom(d));
    orderChip.hidden = true;
    const picked = S.useCustom && visibleData().some(pickOf);
    const canPick = picked || visibleData().some((d) => (S.others[d.run.route] || []).length);
    orderRow.hidden = !custom && !canPick;
    const now = picked ? 'other' : S.useCustom && custom ? 'mine' : 'sheet';
    for (const b of orderSeg.children) b.setAttribute('aria-pressed', String(b.dataset.v === now));
    orderSeg.children[0].hidden = !custom;
    orderSeg.children[2].hidden = !canPick;
    orderSeg.children[2].textContent = picked ? `👥 ${orderName()}` : '👥 Others…';
    const ownOrder = S.data.some((d) => S.seq[d.run.route]?.mine && hasCustom(d));
    orderSeg.firstChild.textContent = ownOrder ? '↕ My order' : '↕ Our order';
    updateSlim();
  }

  // Building header for a route layout: name, access code (from behind the login), progress.
  function sectionHead(d, section, countText) {
    const code = S.codes[d.run.route]?.[section.id];
    return h('h2', { class: 'building' },
      h('span', null, section.label),
      code ? h('span', { class: 'code', title: 'Door code' }, `🔑 ${code}`)
        : section.bundle ? null : h('button', { class: 'code add', onclick: (e) => { e.stopPropagation(); openCodes(d); } }, '+ code'),
      h('span', { class: 'count' }, countText));
  }

  // Edit door codes for a route's buildings. Saved behind the login, for everyone.
  function openCodes(d) {
    const layout = layoutFor(d.run.route);
    if (!layout) return;
    const cur = S.codes[d.run.route] || {};
    const inputs = {};
    const sections = layout.sections.filter((x) => !x.bundle);
    const close = () => panel.remove();
    const panel = h('div', { class: 'sheet-backdrop', onclick: (e) => { if (e.target === panel) close(); } },
      h('form', {
        class: 'sheet',
        onsubmit: async (e) => {
          e.preventDefault();
          const codes = Object.fromEntries(sections.map((x) => [x.id, inputs[x.id].value.trim()]));
          try {
            await app.store.saveAccessCodes(d.run.route, codes, app.me.name);
            S.codes[d.run.route] = codes; close(); render(); toast('Door codes saved for everyone.');
          } catch (err) { toast(`Couldn’t save: ${err.message}`); }
        },
      },
      h('h2', null, `Door codes · ${layout.name}`),
      h('p', { class: 'small muted' }, 'Only signed-in family can see these. Changes are logged.'),
      sections.map((x) => h('label', { class: 'field' }, h('span', null, x.label),
        (inputs[x.id] = h('input', { value: cur[x.id] || '', autocomplete: 'off', inputmode: 'text', placeholder: 'e.g. 1234#' })))),
      h('div', { style: 'display:flex;gap:8px' },
        h('button', { class: 'btn', type: 'button', onclick: close }, 'Cancel'),
        h('button', { class: 'btn primary', type: 'submit', style: 'flex:1' }, 'Save codes'))));
    document.body.append(panel);
  }

  // One tile for a whole handover, with what's in it listed underneath.
  function bundleTile(d, g, st, allDone) {
    const key = `bundle:${d.run.id}:${g.section.id}`;
    S.lineByKey[key] = g.lines;
    const pubs = {};
    for (const l of g.lines) for (const pt of partsOf(l)) pubs[pt.pub] = (pubs[pt.pub] || 0) + pt.qty;
    const last = allDone ? g.lines.map((l) => st[`${l.run_id}::${l.line_key}`]).sort((a, b) => (a.device_time < b.device_time ? 1 : -1))[0] : null;
    const someDone = !allDone && g.lines.some((l) => st[`${l.run_id}::${l.line_key}`]?.done);
    return h('button', {
      class: `tile bundle ${allDone ? 'done' : ''} ${S.flash === key ? 'flash' : ''}`,
      'aria-pressed': String(allDone), 'data-fixed': '1', 'data-key': key, 'data-label': g.section.label,
      'aria-label': `${g.section.label}, ${g.qty} items in one handover${allDone ? ', done' : ''}`,
      onclick: () => { if (drag.suppressClick) return; tapMany(g.lines, `${g.section.label} (${g.qty} items)`, key); },
    },
    h('div', { class: 'num' }, `${g.qty} items`, h('span', { class: 'bundle-tag' }, 'one handover')),
    h('div', { class: 'pubs' }, Object.entries(pubs).map(([p, n]) => pubChip(p, n))),
    h('div', { class: 'composition' }, g.parts.map((p) => h('div', { class: 'comp' },
      h('div', { class: 'comp-head' }, h('b', null, p.label), ` ${p.qty}`),
      h('div', { class: 'comp-list' }, p.lines.map((l) => h('span', { class: 'who-line' },
        l.number, l.note ? ` ${l.note}` : '', (l.flags || []).some((f) => f.type === 'unrouted') ? h('i', null, ' (not routed)') : '')))))),
    someDone ? h('div', { class: 'flags' }, h('span', { class: 'flag weekday' }, 'Partly ticked: tap to finish')) : null,
    allDone ? h('div', { class: 'who' }, `${last?.user_name || ''} ${fmtTime(last.device_time)}`.trim()) : null);
  }

  // Elapsed time runs from the first tick on the runs shown (anyone's), and
  // stops at the last tick once everything is done.
  const fmtClock = (ms) => {
    const t = Math.max(0, Math.floor(ms / 1000));
    const hh = Math.floor(t / 3600); const mm = Math.floor((t % 3600) / 60); const ss = t % 60;
    return `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  };
  const fmtDur = (ms) => {
    const m = Math.round(ms / 60000);
    if (m < 1) return 'under a min';
    return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
  };
  function tick() {
    const p = S.progress;
    if (!p) return;
    const st = status();
    const kept = keptTicks(S.events);   // a tick undone straight after doesn't start the clock (Zaph's idea; decision 0075)
    const times = kept.filter((e) => e.done && p.runIds.includes(e.run_id)).map((e) => Date.parse(e.device_time)).filter(Number.isFinite);
    const finish = () => {
      const a = S.all;
      const eta = a && estimateFinish({ tickTimes: kept.filter((e) => e.done).map((e) => Date.parse(e.device_time)), done: a.done, remaining: a.total - a.done, unstarted: Math.max(0, a.unstarted - (p.done ? 0 : 1)) });
      if (!eta) return '';
      setPref('stb.eta', JSON.stringify({ at: eta.at, saved: Date.now() }));
      return ` \u00b7 finish about ${fmtTime(new Date(eta.at).toISOString())}`;
    };
    if (!times.length) { fbTime.textContent = `Starts at first tick${finish()}`; return; }
    const start = Math.min(...times);
    const complete = p.total > 0 && p.done === p.total;
    const lastDone = Math.max(...Object.values(st).filter((e) => e.done && p.runIds.includes(e.run_id)).map((e) => Date.parse(e.device_time)), start);
    if (complete) { fbTime.textContent = `✓ Done in ${fmtClock(lastDone - start)}`; return; }
    let text = `⏱ ${fmtClock(Date.now() - start)}`;
    let togo = '';
    if (p.done >= 5 && lastDone > start) {
      const per = (lastDone - start) / (p.done - 1);
      const rem = per * (p.total - p.done);
      togo = rem < 60000 ? ' · nearly done' : ` · ~${fmtDur(rem)} to go`;
    }
    const fin = finish();
    text += fin || togo; // the finish time (all my runs) says more than "to go" for this one; no room for both
    fbTime.textContent = text;
  }
  const clock = setInterval(tick, 1000);

  // A helper's tick: flash the tile and say who did what in the bar.
  let noteTimer;
  function showNote(text) {
    fbNote.textContent = text;
    floatbar.classList.add('has-note');
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => { floatbar.classList.remove('has-note'); fbNote.textContent = ''; }, 6000);
  }

  function pubChip(p, n, kind) {
    const c = pubColor(p, kind);
    const chip = h('span', { class: `pub ${c ? '' : 'nzh'}`, style: c ? `background:${c[0]};color:${c[1]}` : null }, isRetailPub(p) ? basePub(p) : p, n > 1 ? h('b', null, ` ×${n}`) : null);
    return isRetailPub(p) ? [chip, h('span', { class: 'pub docket' }, '+ DOCKET')] : chip;
  }

  function tile(l, ev, opts = {}) {
    const done = !!ev?.done;
    const outcome = done ? ev.outcome || 'delivered' : null;
    const key = `${l.run_id}::${l.line_key}`;
    S.lineByKey[key] = l;
    const flags = l.flags || [];
    const parts = partsOf(l);
    const plainNZH = parts.length === 1 && parts[0].pub === 'NZH';
    const kind = tileKind(parts);
    const stripe = kind ? h('span', { class: 'stripe' }) : null;
    return h('button', {
      class: `tile ${done ? 'done' : ''} ${outcome === 'futile' ? 'futile' : outcome === 'short' ? 'short' : ''} ${kind ? `has-pub kind-${kind}` : ''} ${S.flash === key ? 'flash' : ''}`,
      'aria-pressed': String(done),
      'aria-label': `${addrText(l)}, ${parts.map((pt) => `${pt.qty} ${pt.pub}`).join(' and ')}${outcome === 'futile' ? `, not delivered: ${ev.reason || ''}` : outcome === 'short' ? `, short: ${ev.qty_delivered} delivered` : done ? ', done' : ''}`,
      'data-key': key,
      'data-run': l.run_id,
      'data-addr': l.address_key,
      'data-label': addrText(l),
      'data-fixed': opts.fixed ? '1' : null,
      'data-heads': !done && (l.qty > 1 || l.bankNote || flags.some((f) => ['stop', 'resume', 'start', 'complaint'].includes(f.type))) ? '1' : null,
      onclick: () => { if (drag.suppressClick) return; tap(l); },
    },
    stripe,
    h('div', { class: 'num' }, fmtNumber(l.number).main,
      plainNZH && l.qty > 1 ? h('span', { class: 'badge qty' }, `×${l.qty}`) : null,
      done ? h('span', { class: 'who' }, `${ev.user_name || ''} ${fmtTime(ev.device_time)}`.trim()) : null),
    fmtNumber(l.number).sub ? h('div', { class: 'unit' }, fmtNumber(l.number).sub) : null,
    l.sheetNumber ? h('div', { class: 'sheet-says' }, `Sheet says ${String(l.sheetNumber).replace(/\s+/g, '')}`) : null,
    plainNZH ? null : h('div', { class: 'pubs' }, parts.map((pt) => pubChip(pt.pub, pt.qty, kind))),
    S.query || opts.showStreet ? h('div', { class: 'street-name' }, titleCase(l.street)) : null,
    l.bankNote ? h('div', { class: 'flags' }, h('span', { class: 'flag weekday', title: l.bankNote }, 'Check bank')) : null,
    flags.length ? h('div', { class: 'flags' }, flags.map((f) => h('span', { class: `flag ${f.type}`, title: f.text }, FLAG_LABEL[f.type] || f.type))) : null,
    ...flags.filter((f) => (f.type === 'complaint' || f.type === 'late' || f.type === 'resume' || (f.type === 'stop' && f.until !== undefined)) && f.text).map((f) => h('div', { class: 'flag-detail' }, f.text.replace(/^Complaint:\s*/, ''))),
    l.note ? h('div', { class: 'note' }, l.note) : null,
    S.notes[l.address_key] ? h('div', { class: 'note tile-note' }, `\ud83d\udcdd ${S.notes[l.address_key].note}`) : null,
    (wantsPhoto(l) || photosOf(l).length) ? h('span', {
      class: `cam ${photosOf(l).length ? 'has' : ''}`, role: 'button', tabindex: '0',
      'aria-label': `${photosOf(l).length ? 'See the delivery photos' : 'Take a delivery photo'} at ${l.number} ${titleCase(l.street)}`,
      onclick: (e) => { e.stopPropagation(); e.preventDefault(); if (drag.suppressClick) return; if (photosOf(l).length) viewPhotos(l); else takePhoto(l); },
    }, photosOf(l).length ? `📷 See photo (${photosOf(l).length})` : '📷 Take photo') : null,
    outcome === 'futile' ? h('div', { class: 'outcome' }, `Not delivered: ${ev.reason || 'no reason given'}`) : null,
    outcome === 'short' ? h('div', { class: 'outcome' }, `Short: ${ev.qty_delivered} of ${l.qty} delivered`) : null,
    done ? h('div', { class: 'done-word' }, outcome === 'futile' ? 'NOT DELIVERED' : outcome === 'short' ? 'SHORT' : 'DONE') : null);
  }

  // ---- the ⋯ menu: everything that isn't ticking lives here
  const visibleData = () => (S.show === 'all' ? S.data : S.data.filter((d) => d.run.id === S.show));
  function openMenu() {
    const hasLayout = data.some((d) => layoutFor(d.run.route));
    openSheet('Run options',
      (close) => h('div', { class: 'menu-group' },
        choiceRow('Show', [['all', 'All stops'], ['todo', 'To do only']], S.todoOnly ? 'todo' : 'all', (v) => { S.todoOnly = v === 'todo'; render(); }),
        S.data.some((d) => !layoutFor(d.run.route) && hasCustom(d))
          ? choiceRow('Order', [['mine', 'Our order'], ['sheet', 'Sheet order']], S.useCustom && visibleData().some(pickOf) ? 'other' : S.useCustom ? 'mine' : 'sheet', (v) => setOrder(v)) : null,
        bigOn() ? null : choiceRow('Tiles', [['grid', 'Two across'], ['list', 'One per row']], pref('stb-layout', 'grid'), (v) => { setPref('stb-layout', v); render(); }),
        choiceRow('Text', [['normal', 'Normal'], ['big', 'Big']], bigOn() ? 'big' : 'normal', (v) => { if ((v === 'big') !== bigOn()) { toggleBig(); render(); close(); openMenu(); } }),
        choiceRow('Colours', THEMES, pref('stb-theme', 'night'), (v) => { setPref('stb-theme', v); applyTheme(); })),
      (close) => h('div', { class: 'menu-group' },
        visibleData().some((d) => (S.others[d.run.route] || []).length) ? menuItem('Use another driver’s order…', () => { close(); pickOrder(); }, { hint: 'For this run only, or until you change it' }) : null,
        menuItem('Find an address…', () => { close(); searchRow.hidden = false; search.focus(); }),
        hasMag() ? menuItem('A magazine is late\u2026', () => { close(); runLate(); }, { hint: 'Deliver it tomorrow, or on a Special run later today' }) : null,
        menuItem(stanOn() ? 'Tell Stan an idea\u2026' : 'Send an idea\u2026', () => { close(); openStanChat('run'); }, { hint: 'A tweak, a niggle, something new' }),
        app.store.mode === 'shared' && onDuty() ? menuItem('Ping', () => { close(); openWhereEveryone(); }, { hint: 'Every vehicle on the road: where it is and where it\u2019s heading' }) : null,
        menuItem('Note on a stop\u2026', () => { close(); whichStop('Note for which stop?', (t) => openTileNote(t)); }, { hint: 'Everyone sees it on that tile, every day' }),
        menuItem('Text a link to this run', () => { close(); shareRuns(ids, `${label} ${fmtDate(date)}`); }, { hint: 'Anyone in the family can open it and help' }),
        hasLayout ? menuItem('Door codes…', () => { close(); const d = S.data.find((x) => layoutFor(x.run.route) && (S.show === 'all' || x.run.id === S.show)) || S.data.find((x) => layoutFor(x.run.route)); if (d) openCodes(d); }) : null,
        menuItem('Refresh', async () => { close(); S.events = await app.store.loadEvents(ids); S.seq = await app.store.loadSequences(Object.keys(S.seq)); render(); toast('Up to date.'); }),
        menuItem('How to move tiles', () => { close(); toast('Hold a tile or a street name, drag it, let go. Quick taps still tick.'); }),
        menuItem('Sheet checks', () => { close(); openSheet('Sheet checks', h('div', { class: 'checks-list' }, S.data.map((d) => h('div', { class: 'card' },
          h('b', null, shortRoute(d.run.route)),
          h('ul', { class: 'checks' }, (d.run.checks || []).map((c) => h('li', { class: c.ok ? 'ok' : 'fail' }, `${c.ok ? '✓' : '✗'} ${c.label}: ${c.got}/${c.expected}`))),
          (d.run.warnings || []).length ? h('ul', { class: 'warnings' }, d.run.warnings.map((w) => h('li', null, w))) : null)))); })),
      (close) => h('div', { class: 'menu-group' },
        visibleData().some((d) => S.seq[d.run.route]?.mine) ? menuItem('Use the usual order again (drop my own)…', () => {
          close();
          const runs = visibleData().filter((d) => S.seq[d.run.route]?.mine);
          if (!confirm(`Drop your own order for ${runs.map((d) => shortRoute(d.run.route)).join(' + ')} and use the usual one again? Only your phone changes.`)) return;
          for (const d of runs) { if (app.store.personalOrders) { app.store.saveSequence(d.run.route, null, app.me.name); S.seq[d.run.route] = app.store.sharedSequence(d.run.route); } else S.seq[d.run.route] = app.store.dropOwnOrder(d.run.route); }
          render(); toast('Back on the usual order.');
        }) : null,
        app.store.mode === 'shared' && app.me.role === 'dispatcher' && visibleData().some((d) => S.seq[d.run.route]?.mine) ? menuItem('Make my order the usual order…', async () => {
          close();
          const runs = visibleData().filter((d) => S.seq[d.run.route]?.mine);
          if (!confirm(`Make your order the usual order for ${runs.map((d) => shortRoute(d.run.route)).join(', ')}?\n\nEveryone who hasn’t made their own order will see it from their next run. People with their own order keep theirs.`)) return;
          try { for (const d of runs) await app.store.makeUsualOrder(d.run.route, S.seq[d.run.route].keys, app.me.name); toast('Done. Your order is now the usual one. Yours stays as it is.'); } catch { toast('Couldn’t save that just now. Try again when there’s signal.'); }
        }, { hint: 'For everyone who hasn’t made their own' }) : null,
        Object.values(same).some((v) => visibleData().some((d) => d.lines.some((l) => l.address_key === v.into))) && isBoss() ? menuItem('Split a combined letterbox…', () => {
          close();
          const pairs = Object.entries(same).filter(([, v]) => visibleData().some((d) => d.lines.some((l) => l.address_key === v.into)));
          const shut = openSheet('Combined letterboxes', h('p', { class: 'small muted' }, 'These two sheet addresses are shown as one tile. Tap one to show them separately again, from the next sheet.'), h('div', { class: 'menu-group' }, pairs.map(([k, v]) => menuItem(`${k.split('|').slice(1).reverse().join(' ')} → ${v.into.split('|')[2]}`, async () => { try { const all = { ...((await app.store.getSetting('address_same')) || {}) }; delete all[k]; await app.store.setSetting('address_same', all, app.me.name); same = all; shut(); toast('Two tiles again, from the next sheet.'); } catch { toast('Couldn’t save that just now.'); } }))));
        }) : null,
        Object.keys(labels).some((k) => visibleData().some((d) => d.lines.some((l) => l.address_key === k && l.sheetNumber))) && isBoss() ? menuItem('Undo an address correction…', () => {
          close();
          const fixed = visibleData().flatMap((d) => d.lines.filter((l) => l.sheetNumber));
          const shut = openSheet('Address corrections', h('p', { class: 'small muted' }, 'These are shown differently from the sheet. Tap one to go back to what the sheet says.'), h('div', { class: 'menu-group' }, fixed.map((l) => menuItem(`${addrText(l)} (sheet says ${String(l.sheetNumber).replace(/\s+/g, '')})`, async () => { try { const all = { ...((await app.store.getSetting('address_labels')) || {}) }; delete all[l.address_key]; await app.store.setSetting('address_labels', all, app.me.name); labels = all; applyLabels(); shut(); render(); toast('Back to what the sheet says.'); } catch { toast('Couldn’t save that just now.'); } }))));
        }) : null,
        false && visibleData().some((d) => !S.seq[d.run.route]?.mine) ? menuItem('Keep my own order…', () => { close(); keepMyOrder(); }, { hint: 'So nobody else\u2019s changes move your tiles' }) : null,
        app.store.mode === 'shared' ? null : menuItem('Put back in the sheet’s order…', () => {
          close();
          const runs = visibleData().filter((d) => hasCustom(d) && !S.seq[d.run.route]?.mine);
          if (!runs.length) return toast(visibleData().some((d) => S.seq[d.run.route]?.mine) ? 'You\u2019re on your own order. Drop it first to change the usual one.' : 'Already in sheet order.');
          if (!confirm(`Put ${runs.map((d) => shortRoute(d.run.route)).join(' + ')} back in the sheet's order? This changes it for everyone, for future runs too.`)) return;
          for (const d of runs) { S.seq[d.run.route] = null; app.store.saveSequence(d.run.route, null, app.me.name); }
          render();
        }, { danger: true }),
        menuItem('📷 Add a photo to an address…', () => { close(); addPhotoLater(); }),
        menuItem('Untick everything…', () => {
          close();
          const st = status();
          const done = visibleData().flatMap((d) => d.lines.map((l) => ({ ...l, route: d.run.route }))).filter((l) => st[`${l.run_id}::${l.line_key}`]?.done);
          if (!done.length) return toast('Nothing is ticked.');
          if (!confirm(`Untick all ${done.length} completed deliveries? Everyone sharing this run will see it.`)) return;
          for (const l of done) {
            const ev = { id: uuid(), run_id: l.run_id, line_key: l.line_key, address_key: l.address_key, route: l.route, done: false, outcome: 'undone', user_name: app.me.name, device_time: new Date().toISOString(), device: deviceLabel() };
            S.events.push(ev); app.store.addEvent(ev);
          }
          S.last = null; render();
        }, { danger: true })));
  }

  mount(
    h('header', { class: slimOn ? 'rh slim' : 'rh', onpointerdown: onHdrTouch, onkeydown: onHdrTouch },
      h('div', { class: 'rh-row' },
        h('a', { class: 'icon-btn', href: '#/', 'aria-label': 'Back to runs' }, '‹'),
        h('div', { class: 'rh-title', onclick: () => { if (hdr.open) setHdr(false); } },
          h('h1', null, h('span', { class: 'rh-name' }, data.map((d) => shortRoute(d.run.route)).join(' + ')), h('span', { class: 'rh-date' }, fmtDate(date))),
          h('div', { class: 'rh-status' }, withChip, orderChip, gpsChip, syncChip)),
        slimOn ? slimBtn : null,
        h('button', { class: 'icon-btn search-btn', 'aria-label': 'Find an address', onclick: () => { searchRow.hidden = !searchRow.hidden; if (!searchRow.hidden) search.focus(); } }, icon('search')),
        app.store.mode === 'shared' && onDuty() ? h('button', { class: 'btn small ping-btn', 'aria-label': 'Ping: where is every vehicle on the road?', onclick: openWhereEveryone }, 'Ping') : null,
        h('button', { class: 'icon-btn', 'aria-label': 'Run options', onclick: openMenu }, '⋯')),
      floatbar,
      seg ? h('div', { class: 'rh-row rh-fold' }, seg) : null,
      orderRow,
      searchRow,
      walk?.el,
      fbFill),
    shareSlot,
    checkSlot,
    body,
    daPanel,
    actionbar);

  // Street banners stick just under the header, so the street is always in view.
  const rhEl = document.querySelector('.rh');
  const setRh = () => document.documentElement.style.setProperty('--rh-h', `${Math.round(rhEl.getBoundingClientRect().height)}px`);
  setRh();
  const rhWatch = 'ResizeObserver' in window ? new ResizeObserver(setRh) : null;
  rhWatch?.observe(rhEl);

  // ------------------------------------------------------------ hold to move
  // Hold a tile (or a street name) ~half a second: it lifts and follows your
  // finger. Let go to drop it before/after the tile underneath. A quick tap
  // still ticks; a normal swipe still scrolls.
  const HOLD_MS = 450;
  const drag = { timer: null, active: null, suppressClick: false, x: 0, y: 0, raf: null, target: null };

  function clearMarks() {
    body.querySelectorAll('.drop-before, .drop-after').forEach((n) => n.classList.remove('drop-before', 'drop-after'));
  }
  function startDrag(el, kind, x, y) {
    drag.timer = null;
    // A long hold is never a tap, even if moving isn't allowed here.
    drag.suppressClick = true;
    clearTimeout(drag.sTimer);
    const from = S.data.find((d) => d.run.id === el.closest('[data-run]')?.dataset.run); const theirs = from && S.useCustom ? pickOf(from) : null;
    if (theirs) { toast(`You’re on ${pickWords(theirs)}, so tiles stay put. Go back to your own order at the top to move them.`); return; }
    if (!S.useCustom && S.data.some(hasCustom)) { toast('Switch to “Our order” at the top to move tiles.'); return; }
    if (S.todoOnly || S.query) { toast('Show all stops and close search (⋯ menu) to move tiles, so you can see where they land.'); return; }
    if (el.closest('[data-fixed]')) { toast('This run follows its own layout rules (building order, banks), so tiles can’t be moved here.'); return; }
    const src = kind === 'tile' ? el : el.closest('.street');
    const runId = src.dataset.run;
    const keys = kind === 'tile' ? [el.dataset.addr] : S.blocks[src.dataset.block].keys;
    const r = (kind === 'tile' ? el : el).getBoundingClientRect();
    const ghost = (kind === 'tile' ? el : el).cloneNode(true);
    ghost.classList.add('ghost');
    Object.assign(ghost.style, { width: `${r.width}px`, left: '0px', top: '0px' });
    document.body.append(ghost);
    src.classList.add('drag-src');
    document.body.classList.add('is-dragging');
    drag.active = { kind, runId, keys, src, ghost, offX: x - r.left, offY: y - r.top, label: kind === 'tile' ? el.querySelector('.num')?.firstChild?.textContent : S.blocks[src.dataset.block].label };
    if (navigator.vibrate) navigator.vibrate(30);
    moveGhost(x, y);
    autoScroll();
  }
  function moveGhost(x, y) {
    const a = drag.active;
    drag.x = x; drag.y = y;
    a.ghost.style.transform = `translate(${x - a.offX}px, ${y - a.offY}px) rotate(-1.5deg) scale(1.03)`;
    clearMarks();
    drag.target = null;
    const under = document.elementFromPoint(x, y);
    if (!under) return;
    if (a.kind === 'tile') {
      let t = under.closest('.tile');
      let after = false;
      if (t && t.dataset.run === a.runId && t !== a.src) {
        const rc = t.getBoundingClientRect();
        after = y > rc.bottom - rc.height * 0.25 || (y >= rc.top + rc.height * 0.25 && x > rc.left + rc.width / 2);
      } else {
        const head = under.closest('.street');
        if (!head || head.dataset.run !== a.runId) return;
        const tiles = [...head.querySelectorAll('.tile')].filter((n) => n !== a.src);
        if (!tiles.length) return;
        // over a street name: drop at the start; over the gap below the tiles: drop at the end
        const first = tiles[0].getBoundingClientRect();
        if (y < first.top) { t = tiles[0]; after = false; } else { t = tiles[tiles.length - 1]; after = true; }
      }
      t.classList.add(after ? 'drop-after' : 'drop-before');
      drag.target = { anchor: t.dataset.addr, after };
    } else {
      const sec = under.closest('.street');
      if (!sec || sec.dataset.run !== a.runId || sec === a.src) return;
      const rc = sec.getBoundingClientRect();
      const after = y > rc.top + rc.height / 2;
      sec.classList.add(after ? 'drop-after' : 'drop-before');
      const keys = S.blocks[sec.dataset.block].keys;
      drag.target = { anchor: after ? keys[keys.length - 1] : keys[0], after };
    }
  }
  // While a tile or street is lifted, hold it near the top or bottom of the
  // screen and the list scrolls that way: faster the closer to the edge, and
  // speeding up the longer it's held there, until you let go or move away.
  function autoScroll() {
    if (!drag.active) return;
    const top = Math.max(0, document.querySelector('.rh')?.getBoundingClientRect().bottom || 0);
    const bottom = (window.visualViewport ? window.visualViewport.height : innerHeight) - (document.querySelector('.actionbar')?.getBoundingClientRect().height || 0);
    const zone = Math.max(90, (bottom - top) * 0.18);
    let dir = 0, depth = 0;
    if (drag.y < top + zone) { dir = -1; depth = (top + zone - drag.y) / zone; }
    else if (drag.y > bottom - zone) { dir = 1; depth = (drag.y - (bottom - zone)) / zone; }
    if (dir) {
      drag.edgeSince ||= performance.now();
      const held = Math.min(2, 1 + (performance.now() - drag.edgeSince) / 1500);
      const step = Math.round((3 + 22 * Math.min(1, depth) ** 2) * held);
      const before = window.scrollY;
      window.scrollBy(0, dir * step);
      if (window.scrollY !== before) moveGhost(drag.x, drag.y);
    } else drag.edgeSince = 0;
    drag.raf = requestAnimationFrame(autoScroll);
  }
  function endDrag(drop) {
    const a = drag.active;
    if (!a) return;
    cancelAnimationFrame(drag.raf);
    drag.edgeSince = 0;
    a.ghost.remove();
    a.src.classList.remove('drag-src');
    document.body.classList.remove('is-dragging');
    clearMarks();
    drag.active = null;
    drag.suppressClick = true;
    setTimeout(() => { drag.suppressClick = false; }, 350);
    const tgt = drag.target;
    drag.target = null;
    if (!drop || !tgt) { render(); return; }
    const d = S.data.find((x) => x.run.id === a.runId);
    const route = d.run.route;
    const before = S.seq[route] || null;
    const current = orderedLines(d).map((l) => l.address_key);
    const next = moveKeys(current, a.keys, tgt.anchor, tgt.after);
    if (next.join() === current.join()) { render(); return; }
    const merged = mergeOrder(before?.keys, next);
    const own = app.store.personalOrders || !!before?.mine;
    S.seq[route] = { keys: merged, by: app.me.name, at: new Date().toISOString(), mine: own };
    S.useCustom = true;
    app.store.saveSequence(route, merged, app.me.name, { own });
    render();
    const usual = app.store.sharedSequence(route);
    toast(own ? `Moved ${a.label || 'it'}. Saved as your own order for ${shortRoute(route)}${before?.mine ? '' : `; ${usual?.by || 'the usual'}${usual?.by ? '\u2019s' : ''} order is unchanged`}.`
      : `Moved ${a.label || 'it'}. Saved for future ${shortRoute(route)} runs.`, {
      label: 'Undo',
      // Undoing a driver's first move drops their own order again, back to the usual one.
      fn: () => { S.seq[route] = before; app.store.saveSequence(route, own && !before?.mine ? null : before?.keys || null, app.me.name, { own }); render(); },
    });
  }
  body.addEventListener('pointerdown', (e) => {
    if (e.button > 0 || drag.active) return;
    const tileEl = e.target.closest('.tile');
    const headEl = tileEl ? null : e.target.closest('.street h2');
    if (!tileEl && !headEl) return;
    drag.x = e.clientX; drag.y = e.clientY;
    drag.sx = e.clientX; drag.sy = e.clientY;
    clearTimeout(drag.timer);
    drag.timer = setTimeout(() => startDrag(tileEl || headEl, tileEl ? 'tile' : 'block', drag.x, drag.y), HOLD_MS);
  });
  const onMove = (e) => {
    if (drag.active) { moveGhost(e.clientX, e.clientY); return; }
    if (drag.timer && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 10) { clearTimeout(drag.timer); drag.timer = null; }
    drag.x = e.clientX; drag.y = e.clientY;
  };
  const onUp = () => {
    clearTimeout(drag.timer); drag.timer = null;
    if (drag.active) { endDrag(true); return; }
    if (drag.suppressClick) { clearTimeout(drag.sTimer); drag.sTimer = setTimeout(() => { drag.suppressClick = false; }, 350); }
  };
  const onCancel = () => { clearTimeout(drag.timer); drag.timer = null; endDrag(false); };
  // Once a tile is lifted, stop the page scrolling under the finger.
  const blockScroll = (e) => { if (drag.active) e.preventDefault(); };
  const noMenu = (e) => { if (e.target.closest?.('.tile, .street h2')) e.preventDefault(); };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
  document.addEventListener('touchmove', blockScroll, { passive: false });
  body.addEventListener('contextmenu', noMenu);

  render();
  // Driver Assistant: on if you left it on last time, or once on a run that's new to you on this
  // phone (you haven't ticked 10 stops of it here yet). Closing it is remembered for that run.
  const newRuns = data.map((d) => d.run.route).filter((r) => pref(`stb-knows-${r}`, '') !== '1' && pref(`stb-da-offered-${r}`, '') !== '1');
  if (pref('stb-da', '') === 'on') assistant(true);
  else if (newRuns.length) {
    newRuns.forEach((r) => setPref(`stb-da-offered-${r}`, '1'));
    assistant(true);
    setTimeout(() => toast(`Driver Assistant is on: ${newRuns.map(shortRoute).join(' + ')} is new to you. Tap ✕ to turn it off.`), 600);
  }
  try {
    if (!localStorage.getItem('stb.hint.move')) {
      localStorage.setItem('stb.hint.move', '1');
      setTimeout(() => toast('Tip: hold a tile or street name to move it.'), 800);
    }
  } catch { /* no storage */ }

  // Live updates: other phones on the same run (helpers jumping in).
  const findLine = (runId, key) => S.data.find((d) => d.run.id === runId)?.lines.find((l) => l.line_key === key);
  const unsub = app.store.subscribe(ids, app.me, {
    routes: Object.keys(S.seq),
    event: (ev) => {
      if (S.events.some((e) => e.id === ev.id)) return;
      S.events.push(ev);
      const l = findLine(ev.run_id, ev.line_key);
      if (l) {
        const lay = layoutFor(l.route || S.data.find((d) => d.run.id === ev.run_id)?.run.route);
        const bundle = lay?.sections.find((sec) => sec.bundle && sec.streets.includes(l.street));
        if (ev.done) S.flash = bundle ? `bundle:${ev.run_id}:${bundle.id}` : `${ev.run_id}::${ev.line_key}`;
        showNote(`${ev.user_name || 'Someone'} ${ev.outcome === 'futile' ? `couldn't deliver (${ev.reason || '?'}):` : ev.outcome === 'short' ? `short (${ev.qty_delivered}):` : ev.done ? '✓' : 'unticked'} ${l.number} ${titleCase(l.street)}`);
      }
      if (!drag.active) render();
    },
    presence: (names) => {
      withChip.hidden = !names.length;
      withChip.textContent = names.length === 1 ? `with ${names[0]}` : `with ${names.length} others`;
      withChip.title = names.join(', ');
    },
    seq: (route, v) => {
      if (drag.active) return;
      S.seq[route] = v;
      render();
      showNote(v ? `${v.by || 'Someone'} changed the order` : 'Order reset to the sheet');
    },
    reconnect: () => refresh(),
    runChanged: async (run) => {
      if (drag.active) return;
      try {
        S.data = await app.store.loadRuns(ids);
        render();
        showNote(`${run.route || 'Run'} sheet updated ${fmtTime(run.updated_at || new Date().toISOString())}`);
      } catch { /* keep showing the old sheet; next refresh will pick it up */ }
    },
  });
  async function refresh() {
    if (document.visibilityState !== 'visible' || drag.active) return;
    S.events = await app.store.loadEvents(ids);
    S.seq = await app.store.loadSequences(Object.keys(S.seq));
    if (!drag.active) render();
  }
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('online', refresh);
  window.addEventListener('pagehide', unsub); // closing the app: drop off "who's on this run" straight away
  const poll = app.store.mode === 'shared' ? setInterval(refresh, 30000) : null;

  // keep the screen awake while a run is open
  let lock = null;
  const wake = async () => { try { if ('wakeLock' in navigator && document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen'); } catch { /* not allowed */ } };
  wake();
  document.addEventListener('visibilitychange', wake);

  app.cleanup = () => {
    camInput.remove(); galleryInput.remove();
    da.off?.(); document.removeEventListener('pointerdown', primeVoice, true); document.body.classList.remove('da-on');
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    endDrag(false);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    document.removeEventListener('touchmove', blockScroll);
    geo.stop(); offMotion(); unsub(); offSync(); clearInterval(poll); clearInterval(clock); clearTimeout(noteTimer); rhWatch?.disconnect(); clearTimeout(hdr.timer); window.removeEventListener('scroll', onHdrScroll);
    window.removeEventListener('online', refresh);
    window.removeEventListener('pagehide', unsub);
    document.removeEventListener('visibilitychange', refresh);
    document.removeEventListener('visibilitychange', wake);
    if (lock) lock.release().catch(() => {});
  };
}

const titleCase = (s) => s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\bMc([a-z])/g, (m, c) => `Mc${c.toUpperCase()}`);

boot().catch((e) => {
  console.error(e);
  mount(h('div', { class: 'page' }, h('div', { class: 'banner bad' }, `Something went wrong starting the app: ${e.message}`)));
});
