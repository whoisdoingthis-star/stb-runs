// Stan: STB's little robot. His official look (Mike approved, 29 Nov 2026): docs/decisions/0084-stans-official-look.md
// (earlier looks: 0033, 0032, 0021). Drawn from the Fellowship asset suite's SVGs (assets/stan/), not redrawn.
// He is the face of help and good news, never something you need in order to understand a screen:
// he always comes with words, keeps still for "reduce motion", and Settings -> Stan turns him off.
//
//   stan({ pose, size, head, label })  an element; pose = idle | talk | wave | hop | point | bored
//   stanState(el, state)               voice lights on his grille: route (blue) | point (amber) | wait (grey)
//   stanOn()                           the family's Settings switch (on unless turned off)

// The suite's colours (assets/stan/svg/*.svg).
const Y = '#ffc400'; const INK = '#252525'; const LIMB = '#34383b'; const LIMB_EDGE = '#202124'; const CY = '#49f3ff'; const SCREEN = '#171c20';
const FONT = 'font-family="Arial, system-ui, sans-serif" font-weight="900" font-style="italic"';

// No shared paints any more: the official look is flat colour. Kept so older callers still work.
const DEFS = '';
export const STAN_DEFS = DEFS;

// What's written on his belly: his own name (the official look), the business name, or nothing.
const BAND = {
  none: '',
  stan: `<g class="st-name"><text x="218" y="331" text-anchor="middle" ${FONT} font-size="55" fill="${Y}">Stan</text><path d="M163 344l109-10" stroke="${Y}" stroke-width="8" stroke-linecap="round"/></g>`,
  stb: `<g class="st-name"><text x="218" y="327" text-anchor="middle" ${FONT} font-size="31"><tspan fill="#fff">Send </tspan><tspan fill="${Y}">The Boy</tspan></text><path d="M140 342l150-10" stroke="${Y}" stroke-width="7" stroke-linecap="round"/></g>`,
};
const ARC = (x) => `M${x} 187q20-34 40 0`;


// Seasonal costumes (Mike, 6 Dec 2026; decision 0091): from 1 to 26 Dec, NZ time, Stan wears the Fellowship's
// Kiwi summer Christmas look: a Santa cap over his pin, a pōhutukawa flower and jandals. It goes by itself after
// Boxing Day. localStorage fs-season = off turns it off on one phone; = christmas shows it out of season (testing).
export function stanSeason(date = new Date()) {
  let o = null; try { o = localStorage.getItem('fs-season'); } catch { /* private mode */ }
  if (o === 'off') return null;
  if (o === 'christmas') return 'christmas';
  const p = {}; for (const x of new Intl.DateTimeFormat('en-NZ', { timeZone: 'Pacific/Auckland', month: '2-digit', day: '2-digit' }).formatToParts(date)) p[x.type] = x.value;
  return p.month === '12' && +p.day <= 26 ? 'christmas' : null;
}
const XMAS_CAP = `<g class="st-cap">
  <path d="M100 124C104 50 160 4 236 4C304 4 342 46 330 100C318 76 296 66 274 70C290 88 302 106 320 124Z" fill="#d62f2f" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>
  <path d="M136 112C146 66 178 32 226 22" stroke="#ff8a80" stroke-width="9" fill="none" stroke-linecap="round" opacity=".5"/>
  <rect x="86" y="108" width="264" height="42" rx="21" fill="#f4f5f8" stroke="${INK}" stroke-width="5"/>
  <circle cx="330" cy="102" r="24" fill="#f4f5f8" stroke="${INK}" stroke-width="5"/></g>`;
const POHUTUKAWA = (() => {
  const tips = [[0, -42], [18, -38], [32, -26], [40, -8], [36, 12], [-18, -38], [-32, -26], [-40, -8], [-36, 12], [9, -41], [-9, -41], [26, -33], [-26, -33]];
  return `<g class="st-flower" transform="translate(142 252) rotate(-12)">
  <ellipse cx="-22" cy="22" rx="22" ry="10" transform="rotate(-25 -22 22)" fill="#2f6b3a"/><ellipse cx="24" cy="24" rx="22" ry="10" transform="rotate(25 24 24)" fill="#3d7d48"/>
  <g stroke="#e0262b" stroke-width="4" stroke-linecap="round">${tips.map(([x, y]) => `<path d="M0 0L${x} ${y}"/>`).join('')}</g>
  <g fill="#ffd34d">${tips.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.5"/>`).join('')}</g><circle r="8" fill="#b71c1c"/></g>`;
})();
const JANDALS = `<g class="st-jandals">${[160, 275].map((x) => `<ellipse cx="${x}" cy="424" rx="46" ry="14" fill="#1e88e5" stroke="#0d47a1" stroke-width="4"/><ellipse cx="${x}" cy="420" rx="38" ry="8" fill="#64b5f6"/>`).join('')}</g>`;
const JANDAL_STRAPS = `<g class="st-jandals" stroke="#ffc400" stroke-width="7" fill="none" stroke-linecap="round">${[160, 275].map((x) => `<path d="M${x - 30} 418Q${x} 396 ${x + 30} 418"/>`).join('')}</g>`;
/**
 * His round body is also his head (the official look): yellow ball, dark belly with his name, a dark screen face
 * with cyan eyes, a three-line grille, and the map-pin antenna. `band`: none | stan | stb.
 * Eyes: both open; .st-eye-wink and .st-eye-happy are drawn too and shown by CSS or by the opening animation.
 * The grille lights (.st-mouth) show while he talks or guides.
 */
export const stanHead = (band = 'stan') => `
  <ellipse cx="218" cy="245" rx="139" ry="135" fill="${Y}" stroke="${INK}" stroke-width="7"/>
  <path d="M103 286Q218 244 333 286Q341 373 218 380Q95 373 103 286Z" fill="${LIMB}" stroke="${INK}" stroke-width="5"/>
  <rect x="194" y="103" width="48" height="20" rx="8" fill="${LIMB}"/>
  <g class="st-pin"><path d="M218 108C203 88 179 66 179 42a39 39 0 1 1 78 0c0 24-24 46-39 66Z M218 24a17 17 0 1 0 0 34a17 17 0 1 0 0-34Z" fill="${Y}" fill-rule="evenodd" stroke="${INK}" stroke-width="6"/></g>
  <rect x="121" y="138" width="194" height="86" rx="35" fill="${SCREEN}" stroke="${INK}" stroke-width="5"/>
  <g class="st-eyes" fill="${CY}" stroke="${CY}" stroke-width="12" stroke-linecap="round">
    <rect class="st-eye-l" x="166" y="157" width="24" height="48" rx="12" stroke="none"/>
    <rect class="st-eye-open" x="246" y="157" width="24" height="48" rx="12" stroke="none"/>
    <path class="st-eye-wink" d="${ARC(238)}" fill="none"/>
    <path class="st-eye-happy" d="${ARC(158)} ${ARC(238)}" fill="none"/></g>
  <path d="M207 239v16m12-16v16m12-16v16" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>
  <g class="st-mouth">${[204, 216, 228].map((x) => `<rect x="${x}" y="237" width="6" height="20" rx="3"/>`).join('')}</g>
  ${BAND[band] || ''}${stanSeason() === 'christmas' ? POHUTUKAWA + XMAS_CAP : ''}`;

// Arms and legs as the suite draws them: each turned about its shoulder or hip, glowing cyan at the end.
const ARM = (side, rot) => {
  const x = side === 'L' ? 105 : 331;
  return `<g class="st-arm${side}"><g transform="translate(${x} 260) rotate(${rot})"><rect x="-25" y="-15" width="50" height="100" rx="25" fill="${LIMB}" stroke="${LIMB_EDGE}" stroke-width="5"/><path d="M-23 25h46" stroke="${Y}" stroke-width="5"/><ellipse cy="70" rx="22" ry="16" fill="${CY}"/></g></g>`;
};
const LEG = (x, r) => `<g class="st-leg"><g transform="translate(${x} 350) rotate(${r})"><rect x="-30" width="60" height="75" rx="23" fill="${LIMB}" stroke="${LIMB_EDGE}" stroke-width="5"/><path d="M-28 35h56" stroke="${Y}" stroke-width="5"/><ellipse cy="62" rx="25" ry="12" fill="${CY}"/></g></g>`;
// Arm angles per pose, from the suite's states: idle = neutral, wave = greeting, point = pointing, hop = celebrating, bored = sleepy.
const ARMS = { idle: [30, -30], talk: [30, -30], wave: [30, -145], point: [30, -95], hop: [145, -145], bored: [20, -20] };
const LIMBS = (pose = 'idle') => { const [l, r] = ARMS[pose] || ARMS.idle; const x = stanSeason() === 'christmas'; return `${x ? JANDALS : ''}${LEG(160, 10)}${LEG(275, -10)}${x ? JANDAL_STRAPS : ''}${ARM('L', l)}${ARM('R', r)}`; };

const BODY = (pose) => `
  <ellipse class="st-floor" cx="218" cy="430" rx="120" ry="9" fill="${CY}" opacity=".3"/>
  <g class="st-bob">${LIMBS(pose)}${stanHead('stan')}</g>`;
const HEAD = stanHead('stan');
/** All of Stan as SVG markup (legs, arms, body), in the suite's own units (436 x 450). Legs are .st-leg, arms .st-armL / .st-armR. */
export const stanFigure = (band = 'stan', pose = 'idle') => `${LIMBS(pose)}${stanHead(band)}`;
// The parts of the drawing each element shows (viewBox): all of him, or the top of him for the small head.
export const VIEW_FULL = '30 0 376 440'; export const VIEW_HEAD = '75 0 286 270';

/** The logo: Stan beside the name (decision 0033). `ink`: colour of "Send" (white on dark, near-black on light). */
export function stbLogo({ height = 64, ink = 'currentColor', outline = false, label = 'Send The Boy' } = {}) {
  const el = document.createElement('span');
  el.className = 'stb-logo'; el.style.height = `${height}px`; el.setAttribute('role', 'img'); el.setAttribute('aria-label', label);
  el.innerHTML = `<svg viewBox="0 -24 560 204" focusable="false" style="height:100%;width:auto;overflow:visible">${DEFS}
    <g class="st-logo-stan" transform="translate(-14 -28) scale(.52)">${stanHead('stan')}</g>
    <g transform="rotate(-4 380 90)"><text x="208" y="74" ${FONT} font-size="76" fill="${ink}">Send</text><text x="208" y="146" ${FONT} font-size="76" fill="#ffc400"${outline ? ` stroke="#c77700" stroke-width="1.2"` : ''}>The Boy</text>
      <path d="M210 176q170-20 330-10" fill="none" stroke="#ffc400" stroke-width="9" stroke-linecap="round"/></g></svg>`;
  return el;
}

export function stanOn() { try { return localStorage.getItem('stb-stan') !== 'off'; } catch { return true; } }
export function setStan(on) { try { localStorage.setItem('stb-stan', on ? 'on' : 'off'); } catch { /* private mode */ } }

/** Stan as an element. `head` = just his head (the Assistant button). Decorative unless given a label. */
export function stan({ pose = 'idle', size = 48, head = false, label = '' } = {}) {
  const el = document.createElement('span');
  el.className = `stan st-${pose}${head ? ' st-head' : ''}`;
  el.style.setProperty('--stan', `${size}px`);
  if (label) { el.setAttribute('role', 'img'); el.setAttribute('aria-label', label); } else el.setAttribute('aria-hidden', 'true');
  el.innerHTML = head
    ? `<svg viewBox="${VIEW_HEAD}" focusable="false">${DEFS}${HEAD}</svg>`
    : `<svg viewBox="${VIEW_FULL}" focusable="false">${DEFS}${BODY(pose)}</svg>`;
  return el;
}

/** Mouth lights say how he's guiding: route = turn by turn (blue), point = pointing at the stop (amber), wait = no GPS (grey). */
export function stanState(el, state) { if (el) el.dataset.state = state || ''; }

/** Talking while the phone speaks (mouth lights blink, antenna pin pulses). */
export function stanTalk(el, on) { el?.classList.toggle('st-talking', !!on); }

/**
 * An empty screen or a calm message, said by Stan: him beside the words. With Stan hidden, just the words.
 * `text` may be a string or an element.
 */
export function stanSays(text, { pose = 'idle', size = 56, cls = '' } = {}) {
  const box = document.createElement('div');
  box.className = `stan-says ${cls}`.trim();
  const words = typeof text === 'string' ? Object.assign(document.createElement('p'), { textContent: text }) : text;
  if (stanOn()) box.append(stan({ pose, size }));
  box.append(words);
  return box;
}

/**
 * A big still picture of Stan for an empty screen (decision 0103): Codex's scenes from 16 Dec 2026, made from the
 * Fellowship masters. `name` is one of SCENES. Same contract as stanSays (picture beside/above the words, words only
 * with Stan hidden), so boredStan's yawn and game button still work on it.
 */
export const SCENES = ['no-runs', 'run-complete', 'offline'];
export function stanScene(name, text, { cls = '' } = {}) {
  const box = document.createElement('div');
  box.className = `stan-says stan-scene ${cls}`.trim();
  const words = typeof text === 'string' ? Object.assign(document.createElement('p'), { textContent: text }) : text;
  if (stanOn() && SCENES.includes(name)) {
    box.append(Object.assign(document.createElement('img'), { src: `assets/stan/scenes/${name}.webp`, alt: '', width: 300, height: 225, decoding: 'async', className: 'stan-scene-pic' }));
  }
  box.append(words);
  return box;
}

/** Stan's tips for Dispatch: one a day (same tip all day), plus a link to the full guide. */
export const DISPATCH_TIPS = [
  'Paper run today? Close it from Runs with the driver, so it drops to History and counts for them.',
  'Drag a tile in a run to change the order for everyone. Drivers’ own drags only change their phone.',
  'A tick in the wrong place? Undo it on the phone, or see the runbook to remove it here.',
  'Shifts: hover a piece of the bar to see what it was and how long it took.',
  'STOPNA on a sheet becomes a stop, not a complaint. Check Needs attention after loading.',
  'Set the depot once (Overview, Depot) and phones will tell drivers when they’ve arrived.',
  'Two rules that disagree are refused: change the dates on the old one first.',
];
export function tipOfDay(date = new Date()) {
  const day = Math.floor((date.getTime() + 13 * 3600e3) / 864e5);
  return DISPATCH_TIPS[day % DISPATCH_TIPS.length];
}
