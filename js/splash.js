// Opening animation (Mike's design, 21 Nov 2026; decision 0056): Stan runs in with his newspaper satchel in his hand,
// each little footstep a soft note, then jumps and pumps his fist: "Stan-tastic!". About two and a quarter seconds,
// over the top of the app while it loads (it never holds the app up), and a tap skips it.
// (Before this: he popped up, winked, spun and cheered; decision 0033.)
//  - Shown every time the app is opened or brought back to the front, and after signing in
//    (app.js decides when; not while a run is on screen).
//  - Sound (a soft note per beat) is OFF unless switched on in Settings: runs start around 5am.
//    Phones only allow sound after a touch, so on a cold open it may stay silent anyway.
// See docs/decisions/0033-brand.md (and 0016 for the first opening); his look since 29 Nov 2026 is decision 0084.
// Since 18 Dec 2026 the picture is Codex's rendered clip (job DEF6D0, Mike's ask a4d5645e, Alf ruled USE in 29ec0bc0):
// an animated WebP that plays once, or its still when the phone asks for reduced motion. Same beats as before, so the
// notes below still land on his steps and his jump. The clip keeps its bottom strip clear for the word.

const DAY_KEY = 'stb-splash-day';
const SOUND_KEY = 'stb-sound';
const get = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Pacific/Auckland' }).format(new Date());

export const soundOn = () => get(SOUND_KEY) !== 'off';   // on unless switched off (Mike, 21 Nov 2026; it was off unless switched on)
export const setSound = (on) => set(SOUND_KEY, on ? 'on' : 'off');
/** True once per day per phone. */
export const splashDue = () => get(DAY_KEY) !== today();

let ctx = null;
/**
 * Soft bell notes. `notes` is a list of [ms from now, frequency in Hz]; each is one quiet note
 * with a faint shimmer an octave up. Silent if the phone won't allow sound yet.
 */
export function chimes(notes) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = ctx || new AC();
    const asked = performance.now();
    const go = () => {
      if (ctx.state !== 'running') return;
      const late = performance.now() - asked; // time spent waiting for the phone to allow sound
      // Damped (Mike, 10 Nov 2026, twice): a soft start, a short ring, and the bright edge taken off.
      const out = ctx.createBiquadFilter(); out.type = 'lowpass'; out.frequency.value = 2600; out.Q.value = 0.5; out.connect(ctx.destination);
      const tone = (f, t, d, v, type = 'sine') => {
        const o = ctx.createOscillator(); const g = ctx.createGain();
        o.type = type; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g); g.connect(out); o.start(t); o.stop(t + d + 0.05);
      };
      for (const [ms, f, d = 0.42, v = 0.065] of notes) {   // [ms from now, Hz, seconds long, loudness]
        if (ms - late < -150) continue; // too late to match its stop: leave it out
        const t = ctx.currentTime + Math.max(0, ms - late) / 1000;
        tone(f, t, d, v); if (d > 0.2) tone(f * 2.01, t, 0.18, 0.006, 'triangle');
      }
    };
    if (ctx.state === 'running') go(); else ctx.resume().then(go).catch(() => {});
  } catch { /* no sound on this phone */ }
}

// The beats (ms). Four footsteps as he runs in, each a short note a step higher; then the jump, three quick notes up.
export const STEP_MS = 200; export const STEPS = [110, 310, 510, 710]; export const STOP_AT = 880; export const JUMP_AT = 980; export const END_AT = 2050;
export const STEP_NOTES = STEPS.map((ms, i) => [ms, [261.63, 293.66, 329.63, 392][i], 0.09, 0.075]);
export const JUMP_NOTES = [[JUMP_AT, 523.25], [JUMP_AT + 90, 783.99], [JUMP_AT + 180, 1046.5]];
export const CLIP = 'assets/stan/animations/stan-splash.webp';
export const STILL = 'assets/stan/animations/stan-splash-still.png';
export const STILL_MS = 1400;   // how long the reduced-motion still stays up
const GIVE_UP_MS = 3500;        // if the picture never loads, the overlay still goes

let showing = null;
/**
 * Play the opening. `sound`: play the notes too (only if the phone allows it). `onCheer`: called as he jumps, so the
 * app can play his recorded "Stan-tastic!" if he's allowed to talk. Returns straight away; the overlay removes itself.
 * Does nothing if one is already showing.
 */
export function playSplash({ sound = false, onCheer } = {}) {
  set(DAY_KEY, today());
  if (showing || !document.body.animate) return;
  const still = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const el = document.createElement('div');
  el.className = 'splash';
  el.setAttribute('aria-hidden', 'true');
  const stage = document.createElement('div'); stage.className = 'sp-stage';
  const word = document.createElement('div'); word.className = 'sp-word'; word.textContent = 'Stan-tastic!';
  stage.append(word); el.append(stage);
  let cheer = null, giveUp = null;
  const done = () => { if (showing !== el) return; showing = null; clearTimeout(cheer); clearTimeout(giveUp); el.remove(); };
  el.addEventListener('click', done); // click, not pointerdown: the tap must not fall through to a run card underneath
  document.body.append(el);
  showing = el;
  giveUp = setTimeout(() => { if (!el.querySelector('img')) done(); }, GIVE_UP_MS);

  const img = new Image(); img.className = 'sp-clip'; img.alt = ''; img.decoding = 'async'; img.src = still ? STILL : CLIP;
  // Start the clock when the picture is ready, so his steps and the notes stay together. An animated WebP starts
  // playing when it goes on the page, so it is added only once decoded.
  const start = () => {
    if (showing !== el) return;
    clearTimeout(giveUp);
    stage.prepend(img);
    const end = still ? STILL_MS : END_AT, wordAt = still ? 0 : JUMP_AT + 100;
    const O = 'cubic-bezier(.2,1.5,.4,1)';
    word.animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'scale(1)' }], { duration: still ? 1 : 240, delay: wordAt, easing: O, fill: 'both' });
    if (sound) chimes(still ? [[0, 1046.5]] : [...STEP_NOTES, ...JUMP_NOTES]);
    if (onCheer && !still) cheer = setTimeout(() => { try { onCheer(); } catch { /* quiet */ } }, JUMP_AT + 60);
    el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, delay: end, easing: 'ease-in', fill: 'both' }).finished.then(done, done);
  };
  (img.decode ? img.decode() : Promise.resolve()).then(start, () => (img.complete && img.naturalWidth ? start() : done()));
}
