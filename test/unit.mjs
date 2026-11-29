import { weekdayConflict, weekdayRule, parseReport, normNumber } from '../js/parser.js';
import assert from 'assert';
const t = (n, f) => { try { f(); console.log('✓', n); } catch (e) { console.log('✗', n, e.message); process.exitCode = 1; } };
t('FRI only on Saturday conflicts', () => assert.ok(weekdayConflict('FRI only', '2026-11-07')));
t('FRI only on Friday ok', () => assert.equal(weekdayConflict('FRI only', '2026-11-06'), null));
t('Friday Saturday only on Sat ok', () => assert.equal(weekdayConflict('Friday Saturday only', '2026-11-07'), null));
t('Friday Saturday only on Sunday conflicts', () => assert.ok(weekdayConflict('Friday Saturday only', '2026-11-08')));
t('7 days MonSun never conflicts', () => { for (let d = 1; d <= 7; d++) assert.equal(weekdayConflict('Del inside Mbx 7 days MonSun', `2026-11-0${d}`), null); });
t('Mon-Fri only on Sat conflicts', () => assert.ok(weekdayConflict('Mon-Fri only', '2026-11-07')));
t('No Sat on Sat conflicts', () => assert.ok(weekdayConflict('No Sat please', '2026-11-07')));
t('Plain note no rule', () => assert.equal(weekdayRule('Sushi shop, Monitor box').days, null));
t('Wades/Sushi not days', () => assert.equal(weekdayConflict('Wades Sushi only', '2026-11-07'), null));
t('normNumber', () => { assert.equal(normNumber('Suite 1/ 87'), 'SUITE 1/87'); assert.equal(normNumber('4c/ 12'), '4C/12'); });

// Synthetic page reproducing the old "TIMES" defect: an upper-case wrapped note line.
const hdr = (y) => [
  { s: 'Delivery List by Sequence for Saturday', x: 14.9, y: 805 }, { s: 'Route:', x: 14.9, y: 773.8 }, { s: 'HOWICK06', x: 72, y: 775.4 },
  { s: 'Delivery Date:', x: 371.9, y: 770 }, { s: '07-Nov-2026', x: 445.4, y: 770.3 },
  { s: 'ADDRESS', x: 14.9, y: 748.8 }, { s: 'PUB', x: 176.3, y: 748.8 }, { s: 'QTY', x: 242.4, y: 748.8 }, { s: 'DELIVERY INSTRUCTIONS', x: 293.9, y: 748.8 },
];
const row = (y, num, x, pub, qty, note) => [{ s: num, x, y }, { s: pub, x: 188.3, y }, { s: String(qty), x: 251.1, y }, ...(note ? [{ s: note, x: 287.9, y }] : [])];
const page = { number: 1, items: [
  ...hdr(), { s: 'UXBRIDGE ROAD', x: 14.9, y: 700 },
  ...row(685, '92', 98.3, 'NZH', 1, 'Deliver to the back of box at all'),
  { s: 'TIMES', x: 287.9, y: 671 },
  ...row(652, '95', 14.9, 'NZH', 1), ...row(634, '99A', 14.9, 'NZH', 1, 'FRI only'),
  ...row(616, '25', 14.9, 'NZH', 1), ...row(598, '25', 14.9, 'NZH', 3), ...row(580, '7', 14.9, 'WW', 1), ...row(562, '7', 14.9, 'NZH', 1),
  { s: 'Total Draw:', x: 41.5, y: 540 }, { s: '9', x: 108.5, y: 539 }, { s: 'TOTAL BY SERVICE:', x: 37, y: 530 }, { s: 'NZH', x: 37, y: 510 }, { s: '8', x: 165, y: 510 }, { s: 'WW', x: 37, y: 495 }, { s: '1', x: 165, y: 495 },
] };
const res = parseReport([page]).routes[0];
t('TIMES stays in the note, not a street', () => { assert.deepEqual([...new Set(res.lines.map((l) => l.street))], ['UXBRIDGE ROAD']); assert.match(res.lines[0].note, /all TIMES$/); });
t('Weekday conflict flagged but kept', () => assert.ok(res.lines.find((l) => l.number === '99A').flags.some((f) => f.type === 'weekday')));
t('Two rows at 25 combined into one tile of 4', () => { const k = res.lines.filter((l) => l.number === '25'); assert.equal(k.length, 1); assert.equal(k[0].qty, 4); assert.equal(k[0].sources.length, 2); assert.deepEqual(k[0].parts, [{ pub: 'NZH', qty: 4, lines: 2 }]); assert.ok(k[0].flags.some((f) => f.type === 'combined')); });
t('two sheet addresses a dispatcher has called one letterbox become one tile, under the plainer one, and the tile says so', () => {
  const k = (n) => res.lines.find((l) => l.number === n).addressKey; const r2 = parseReport([page], { same: { [k('92')]: { into: k('95') } } }).routes[0];
  assert.equal(r2.lines.length, res.lines.length - 1); const tile = r2.lines.find((l) => l.addressKey === k('95')); assert.equal(tile.number, '95'); assert.equal(tile.qty, 2); assert.equal(tile.sources.length, 2);
  assert.ok(tile.flags.some((f) => f.type === 'combined' && /Also on the sheet as 92/.test(f.text))); assert.ok(!r2.lines.some((l) => l.number === '92')); assert.match(tile.note, /back of box/);
});
t('RB-001 every sheet line is traceable: page, row and the raw text', () => { const k = res.lines.find((l) => l.number === '25'); assert.deepEqual(k.sources.map((x) => [x.page, x.qty]), [[k.sources[0].page, 1], [k.sources[0].page, 3]]); assert.ok(k.sources.every((x) => /^25\b/.test(x.raw) && Number.isInteger(x.seq)), JSON.stringify(k.sources)); });
t('Totals reconcile', () => assert.ok(res.checks.every((c) => c.ok), JSON.stringify(res.checks)));
t('Column side', () => { assert.equal(res.lines[0].column, 'indent'); assert.equal(res.lines[1].column, 'left'); });
t('Different publications at one address share a tile, NZH first', () => { const k = res.lines.filter((l) => l.number === '7'); assert.equal(k.length, 1); assert.deepEqual(k[0].parts.map((p) => p.pub), ['NZH', 'WW']); assert.equal(k[0].qty, 2); assert.equal(k[0].lineKey, 'HOWICK|UXBRIDGE ROAD|7'); });

// A temporary stop printed under Complaints (21 Gillett Place, 11 Nov 2026) is a stop, not a complaint.
{
  const { temporaryStop } = await import('../js/parser.js');
  const s = temporaryStop({ type: 'STOPNA', comments: '1011 stop till 18112026', publication: 'NZH' }, '2026-11-11');
  t('STOPNA "stop till 18112026" is a stop until Wed 18 Nov, not a complaint', () => { assert.equal(s?.until, '2026-11-18'); assert.match(s.text, /STOP until Wed,? 18 Nov: don't deliver/); });
  t('a real complaint is not a stop', () => assert.equal(temporaryStop({ type: 'WET', comments: '1011' }, '2026-11-11'), null));
  t('a stop that has ended says deliver again', () => assert.match(temporaryStop({ type: 'STOPNA', comments: '0111 stop till 05112026' }, '2026-11-11').text, /deliver again/));
}

// ---- Stan's tip of the day (Dispatch) ----
{
  const { tipOfDay, DISPATCH_TIPS } = await import('../js/stan.js');
  t('Stan’s tip stays the same all day (NZ time)', () => assert.equal(tipOfDay(new Date('2026-11-12T11:30:00Z')), tipOfDay(new Date('2026-11-12T22:00:00Z'))));
  t('Stan’s tip changes the next day', () => assert.notEqual(tipOfDay(new Date('2026-11-12T00:00:00Z')), tipOfDay(new Date('2026-11-13T00:00:00Z'))));
  t('Stan’s tips are short', () => assert.ok(DISPATCH_TIPS.every((x) => x.length <= 120)));
}

// ---- Stan's own voice: how a line is split and said (decision 0023) ----
{
  const { speakable, STAN } = await import('../js/stanvoice.js');
  const parts = speakable('In 200 m, turn left onto Moore St. Then, 2 papers: Herald box.');
  t('Stan pauses at commas and full stops', () => assert.deepEqual(parts.map((p) => p.text), ['In 200 metres,', 'turn left onto Moore Street.', 'Then,', '2 papers:', 'Herald box.']));
  t('a full stop is a longer pause than a comma', () => assert.ok(parts[1].pause > parts[0].pause));
  t('Stan says road names in full', () => assert.equal(speakable('27 Luplau Cres').map((p) => p.text).join(' '), '27 Luplau Crescent'));
  t('Stan says kilometres in full', () => assert.equal(speakable('1.2 km').map((p) => p.text).join(' '), '1.2 kilometres'));
  t('St Heliers keeps its Saint-style St (only "Name St" becomes Street)', () => assert.equal(speakable('St Heliers Bay Rd')[0].text, 'St Heliers Bay Road'));
  t('nothing to say is nothing', () => assert.deepEqual(speakable('  ... '), []));
  t('Stan’s chosen voice is recorded', () => assert.deepEqual([STAN.voice, STAN.speaker], ['vctk', 'p316']));
}

// ---- an app update must not delete Stan's voice (decision 0023) ----
{
  const fs = await import('fs');
  const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  t('updating the app only clears old app versions, never Stan’s voice', () => { assert.match(sw, /k\.startsWith\('stb-runs-v'\) && k !== VERSION/); assert.doesNotMatch(sw, /filter\(\(k\) => k !== VERSION\)/); });
}

// ---- Chat with Stan: his replies (decision 0024) ----
{
  const { stanReply, STAN_EMPTY } = await import('../js/stanchat.js');
  t('Stan asks for a few words when nothing was typed', () => assert.equal(stanReply('   ').text, STAN_EMPTY));
  t('Stan answers by what the message is about', () => { assert.equal(stanReply('The app crashed when I ticked').topic, 'bug'); assert.equal(stanReply('Can your voice be louder').topic, 'voice'); assert.equal(stanReply('Thanks Stan, love it').topic, 'thanks'); assert.equal(stanReply('Purple unicorns').topic, 'idea'); });
  t('an idea that only says "saying" isn\u2019t filed under voice', () => { assert.equal(stanReply('On the dispatch screen a little button saying Ping').topic, 'dispatch'); assert.equal(stanReply('Can you say how many stops are left').topic, 'runs'); });
  t('the same message gets the same reply, and a next one can differ', () => { assert.equal(stanReply('Rain colours', 0).text, stanReply('Rain colours', 0).text); assert.ok(new Set([0, 1, 2, 3, 4].map((n) => stanReply('Rain colours', n).text)).size > 1); });
  t('Stan never promises an idea will be built', () => { for (const m of ['add maps', 'it broke', 'be faster', 'new colours', 'reorder runs', 'hey stan', 'xyz']) for (let n = 0; n < 6; n++) assert.doesNotMatch(stanReply(m, n).text, /\b(will be (built|added|fixed)|I promise it|definitely)\b/i); });
}

// ---- people's icons (decision 0025) ----
{
  const { ICONS, iconSvg, initials, okPhoto } = await import('../js/avatars.js');
  t('there are a dozen ready-made icons, each drawable', () => { assert.equal(Object.keys(ICONS).length, 12); for (const id of Object.keys(ICONS)) assert.match(iconSvg(id), /^<svg/); });
  t('no icon chosen: initials', () => { assert.equal(initials('Mike'), 'M'); assert.equal(initials('Mary Jane Smith'), 'MJ'); assert.equal(initials(''), '?'); });
  t('only a small image made by the app counts as a photo', () => { assert.ok(okPhoto('data:image/jpeg;base64,AAAA')); assert.ok(!okPhoto('javascript:alert(1)')); assert.ok(!okPhoto('https://example.com/x.jpg')); assert.ok(!okPhoto('data:image/svg+xml;base64,AAAA')); assert.ok(!okPhoto('data:image/jpeg;base64,' + 'A'.repeat(70000))); });
}
// The size watch banner in Dispatch (decision 0080): only when something needs doing, and it says what to do.
{
  const { usageWarning } = await import('../js/dispatch.js');
  const h = (t, a, ...c) => ({ t, a, c: c.flat() });
  const row = (what, pct) => ({ what, pct: String(pct), used_bytes: 7.5e8, limit_bytes: what === 'photos' ? 1073741824 : 524288000, photos_total: 3000, photos_in_drive: 2990 });
  t('size watch: no banner under 70%', () => assert.equal(usageWarning([row('photos', 45), row('database', 10)], h), null));
  t('size watch: at 70% it says how full and what to do', () => { const w = usageWarning([row('photos', 72.5)], h); assert.match(w.c[0].c[0], /72\.5% full.*2990 of 3000 photos are copied to Google Drive.*older than 60 days/); });
}

// 30 Nov 2026 sheet: the route number printed alone at a key report page's foot was read as a start with no
// address ("Cannot read properties of undefined (reading 'toUpperCase')"), and the continuation page has no "Route Number:".
{
  const kr1 = { number: 2, items: [
    { s: 'Key Report', x: 20, y: 790 }, { s: 'Saturday, November 7, 2026', x: 380, y: 790 },
    { s: 'Truck:', x: 90, y: 760 }, { s: 'N/A', x: 130, y: 760 }, { s: 'Route Number:', x: 70, y: 700 }, { s: 'HOWICK06', x: 160, y: 700 },
    { s: 'Publication:', x: 10, y: 670 }, { s: 'NZH', x: 110, y: 670 }, { s: 'Bundles:', x: 180, y: 670 }, { s: '0 with 150', x: 230, y: 670 }, { s: 'ODD:', x: 340, y: 670 }, { s: '8', x: 380, y: 670 }, { s: 'DRAW:', x: 440, y: 670 }, { s: '8', x: 490, y: 670 },
    { s: 'Starts', x: 36, y: 620 }, { s: 'Service', x: 282, y: 620 }, { s: 'Draw', x: 396, y: 620 }, { s: 'Publication', x: 504, y: 620 },
    { s: '95 Uxbridge Road', x: 36, y: 600 }, { s: 'WKLY6', x: 282, y: 600 }, { s: '1', x: 396, y: 600 }, { s: 'NZH', x: 504, y: 600 },
    { s: 'HOWICK06', x: 530, y: 40 },
  ] };
  const kr2 = { number: 3, items: [
    { s: 'Key Report', x: 20, y: 790 }, { s: 'Saturday, November 7, 2026', x: 380, y: 790 },
    { s: 'Stops', x: 36, y: 740 }, { s: 'Service', x: 282, y: 740 }, { s: 'Draw', x: 396, y: 740 }, { s: 'Publication', x: 504, y: 740 },
    { s: '7 Uxbridge Road', x: 36, y: 720 }, { s: 'WKLY6', x: 282, y: 720 }, { s: '0', x: 396, y: 720 }, { s: 'NZH', x: 504, y: 720 },
    { s: 'HOWICK06', x: 530, y: 40 },
  ] };
  t('Key report: page-foot route is not a start, continuation page keeps its stops', () => {
    const out = parseReport([page, kr1, kr2]);
    assert.deepEqual(out.problems, []);
    const kr = out.routes[0].keyReport;
    assert.deepEqual(kr.starts.map((s) => s.address), ['95 Uxbridge Road']);
    assert.deepEqual(kr.stops.map((s) => s.address), ['7 Uxbridge Road']);
  });
}
