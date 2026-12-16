import assert from 'node:assert/strict';
import { LATE_REASONS, MISS_ACTIONS, partDelivery, mergeIntoRun, takeOutOfRun, applyLate, adjustSummary, magazinesOn, makeLateItem, specialRunLines, specialSummary, nextSpecialRoute, isMagazine, specialName, describeLate } from '../js/late.js';
let failed = 0;
const t = (name, fn) => { try { fn(); console.log('✓', name); } catch (e) { failed++; console.log('✗', name, '\n ', e.message); } };

const line = (street, number, seq, ...parts) => ({ line_key: `HOWICK|${street}|${number}`, address_key: `HOWICK|${street}|${number}`, street, number: String(number), seq, block: seq,
  parts: parts.map(([pub, qty]) => ({ pub, qty, lines: 1 })), pub: parts.map((p) => p[0]).join('+'), qty: parts.reduce((t2, p) => t2 + p[1], 0), flags: [] });
// Monday 14 Dec: Woman's Day on Runs 6 and 10.
const run6 = { run: { id: 'r6mon', route: 'HOWICK06', delivery_date: '2026-12-14', summary: { byPub: { NZH: 3, WD: 2 }, copies: 5 } }, lines: [
  line('COOK STREET', 5, 1, ['NZH', 1]), line('COOK STREET', 9, 2, ['NZH', 1], ['WD', 1]), line('COOK STREET', 13, 3, ['WD', 1]), line('ARK ROAD', 2, 4, ['NZH', 1])] };
const run10 = { run: { id: 'r10mon', route: 'HOWICK10', delivery_date: '2026-12-14', summary: { byPub: { NZH: 1, WD: 2 }, copies: 3 } }, lines: [
  line('BEACH ROAD', 1, 1, ['NZH', 1], ['WD', 1]), line('BEACH ROAD', 3, 2, ['WD', 1])] };
const mon = [run6, run10];

t('magazines are everything but the Herald and the Sunday Star-Times, retail copies included', () => { assert.equal(isMagazine('WD'), true); assert.equal(isMagazine('TVG'), true); for (const p of ['NZH', 'NZHR', 'SST', 'SSTR']) assert.equal(isMagazine(p), false); });
t('the day’s magazines are listed with copies and stops per run', () => { const m = magazinesOn(mon); assert.equal(m.length, 1); assert.equal(m[0].pub, 'WD'); assert.equal(m[0].copies, 4); assert.deepEqual(m[0].byRoute.HOWICK06, { copies: 2, stops: 2 }); });

const roll = makeLateItem({ id: 'L1', fromDate: '2026-12-14', pub: 'WD', mode: 'next_day', routes: ['HOWICK06', 'HOWICK10'], runs: mon, by: 'Mike' });
t('a late item keeps a copy of each address it took the magazine from, and rolls to the next day', () => { assert.equal(roll.to_date, '2026-12-15'); assert.equal(roll.lines.length, 4); assert.deepEqual(roll.lines.map((l) => l.route), ['HOWICK06', 'HOWICK06', 'HOWICK10', 'HOWICK10']); });
t('on the day it missed, the magazine comes off its tiles; a tile left empty is not shown; nothing else changes', () => {
  const out = applyLate(run6.run, run6.lines, [roll]);
  assert.deepEqual(out.map((l) => l.number), ['5', '9', '2']);
  const nine = out.find((l) => l.number === '9'); assert.deepEqual(nine.parts.map((p) => p.pub), ['NZH']); assert.equal(nine.qty, 1); assert.equal(nine.pub, 'NZH');
  assert.match(nine.flags[0].text, /WD is late: it goes tomorrow \(Tue/);
  assert.equal(run6.lines[1].parts.length, 2, 'the loaded sheet is never changed');
});
t('the magazine already marked late is not offered again', () => assert.equal(magazinesOn(mon, [roll]).length, 0));
t('a cancelled late item changes nothing', () => { const out = applyLate(run6.run, run6.lines, [{ ...roll, cancelled_at: '2026-12-14T00:00:00Z' }]); assert.equal(out, run6.lines); });

// Tuesday 15 Dec: Run 6 has 9 Cook Street again (Herald) but not 13.
const tue6 = { run: { id: 'r6tue', route: 'HOWICK06', delivery_date: '2026-12-15', summary: { byPub: { NZH: 3 }, copies: 3 } }, lines: [
  line('COOK STREET', 5, 1, ['NZH', 1]), line('COOK STREET', 9, 2, ['NZH', 1]), line('ARK ROAD', 2, 3, ['NZH', 1])] };
t('next day: the magazine drops into the same run, on the address’s tile, marked as held over', () => {
  const out = applyLate(tue6.run, tue6.lines, [roll]);
  const nine = out.find((l) => l.number === '9'); assert.deepEqual(nine.parts.map((p) => [p.pub, p.qty, p.late]), [['NZH', 1, undefined], ['WD', 1, '2026-12-14']]);
  assert.equal(nine.qty, 2); assert.match(nine.flags[0].text, /WD ×1 held over from Mon/);
});
t('next day: an address not on the day’s sheet becomes its own tile, with its street, so the usual order places it', () => {
  const out = applyLate(tue6.run, tue6.lines, [roll]);
  assert.deepEqual(out.map((l) => l.number), ['5', '9', '13', '2']);
  const tile = out[2]; assert.equal(tile.run_id, 'r6tue'); assert.equal(tile.line_key, 'HOWICK|COOK STREET|13'); assert.equal(tile.qty, 1);
});
t('next day: only that run’s addresses come in; Run 10’s go to Run 10', () => assert.equal(applyLate(tue6.run, tue6.lines, [roll]).length, 4));
t('next day: the late copies are not taken off again on the day they arrive', () => { const out = applyLate(tue6.run, tue6.lines, [roll, { ...roll, id: 'L2', from_date: '2026-12-15', to_date: '2026-12-16' }]); assert.ok(out.find((l) => l.number === '9').parts.some((p) => p.late)); });
t('items to collect: the late magazine is taken off the day it missed and added to the next day', () => {
  assert.deepEqual(adjustSummary(run6.run, [roll]).byPub, { NZH: 3 }); assert.equal(adjustSummary(run6.run, [roll]).copies, 3);
  assert.equal(adjustSummary({ ...run6.run, summary: { ...run6.run.summary, lines: 4 } }, [roll]).lines, 3, 'the tile that only had the magazine is one stop fewer');
  assert.deepEqual(adjustSummary(tue6.run, [roll]).byPub, { NZH: 3, WD: 2 }); assert.equal(adjustSummary(tue6.run, [roll]).copies, 5);
  assert.equal(adjustSummary(tue6.run, []), tue6.run.summary);
});

// Same day: a Special run with Woman's Day from both runs.
const sp = makeLateItem({ id: 'L3', fromDate: '2026-12-14', pub: 'WD', mode: 'special', routes: ['HOWICK10', 'HOWICK06'], runs: mon, by: 'Mike', specialRoute: 'SPECIAL1' });
t('special: it stays on the same day and names its run', () => { assert.equal(sp.to_date, '2026-12-14'); assert.equal(sp.special_route, 'SPECIAL1'); assert.equal(specialName('SPECIAL1'), 'Special run'); assert.equal(specialName('SPECIAL2'), 'Special run 2'); });
t('special: the morning runs lose the magazine and say it goes on the Special run', () => assert.match(applyLate(run6.run, run6.lines, [sp])[1].flags[0].text, /goes the Special run later today/));
t('special: one run of its own, runs in the order picked, each in its usual order', () => {
  const lines = specialRunLines(sp, 'sp1', { HOWICK06: { keys: ['HOWICK|COOK STREET|13', 'HOWICK|COOK STREET|9'] } });
  assert.deepEqual(lines.map((l) => l.number), ['1', '3', '13', '9']);
  assert.deepEqual(lines.map((l) => l.seq), [1, 2, 3, 4]);
  assert.ok(lines.every((l) => l.run_id === 'sp1' && l.pub === 'WD' && l.parts.length === 1));
  assert.match(lines[2].flags[0].text, /from Run 6/);
  assert.deepEqual(specialSummary(lines, 'WD'), { byPub: { WD: 4 }, lines: 4, copies: 4, dockets: 0, streets: 2, multiPub: 0, sheetLines: 4, special: true });
});
t('special: the Special run itself is never stripped of its magazine', () => { const lines = specialRunLines(sp, 'sp1'); assert.equal(applyLate({ id: 'sp1', route: 'SPECIAL1', delivery_date: '2026-12-14' }, lines, [sp]), lines); });
t('special: the next free name is used when there is already one that day', () => { assert.equal(nextSpecialRoute(['HOWICK06']), 'SPECIAL1'); assert.equal(nextSpecialRoute(['HOWICK06', 'SPECIAL1']), 'SPECIAL2'); });
t('special runs are not offered as a source of late magazines', () => assert.equal(magazinesOn([{ run: { route: 'SPECIAL1', delivery_date: '2026-12-14' }, lines: specialRunLines(sp, 'x') }]).length, 0));
t('each late item reads in plain words', () => { assert.match(describeLate(roll), /^WD: 4 copies to 4 addresses from Run 6, Run 10, rolled to Tue/); assert.match(describeLate(sp), /on Special run today/); });

t('a driver can roll just some stops, with a reason code like a couldn’t-deliver reason', () => {
  const keys = new Set(['HOWICK|COOK STREET|13']);
  assert.deepEqual(magazinesOn([run6], [], keys)[0].byRoute.HOWICK06, { copies: 1, stops: 1 });
  const one = makeLateItem({ id: 'L9', fromDate: '2026-12-14', pub: 'WD', mode: 'next_day', routes: ['HOWICK06'], runs: mon, by: 'Gagan', reason: 'short', keys });
  assert.equal(one.lines.length, 1); assert.equal(one.reason, 'short');
  assert.deepEqual(applyLate(run6.run, run6.lines, [one]).map((l) => l.number), ['5', '9', '2'], 'the other WD stop still gets its copy today');
  assert.deepEqual(applyLate(run6.run, run6.lines, [one])[1].parts.map((p) => p.pub), ['NZH', 'WD'], '9 Cook Street keeps its WD');
  assert.equal(magazinesOn([run6], [one])[0].byRoute.HOWICK06.stops, 1, 'the rest of the run can still be rolled');
  assert.match(describeLate(one), /^WD \(not enough copies\): 1 copy/);
  assert.throws(() => makeLateItem({ fromDate: '2026-12-14', pub: 'WD', mode: 'next_day', routes: ['HOWICK06'], runs: mon, reason: 'lost' }));
  assert.ok(Object.keys(LATE_REASONS).includes('not_at_depot'));
});

// Part of a stop delivered (Mike, 17 Dec 2026): 16 Crescent Hills Court, NZH and TVG.
const both = [{ pub: 'NZH', qty: 1 }, { pub: 'TVG', qty: 1 }];
t('part delivered: every paper that didn’t go in needs a reason and what happens to it', () => {
  assert.match(partDelivery(both, new Set(['NZH'])).need, /Why wasn’t the TVG/);
  assert.match(partDelivery(both, new Set(['NZH']), { TVG: { reason: 'not_at_depot' } }).need, /What happens to the TVG/);
  assert.match(partDelivery(both, new Set(['NZH']), { TVG: { reason: 'not_at_depot', action: 'hand' } }).need, /Which driver/);
  assert.equal(partDelivery(both, new Set(['NZH', 'TVG'])).outcome, 'delivered');
});
t('part delivered: a paper left undelivered makes the stop short; one sent on leaves the rest delivered in full', () => {
  const left = partDelivery(both, new Set(['NZH']), { TVG: { reason: 'short', action: 'leave' } });
  assert.deepEqual([left.outcome, left.qtyDelivered], ['short', 1]); assert.match(left.reason, /TVG not delivered: not enough copies/);
  const sent = partDelivery(both, new Set(['NZH']), { TVG: { reason: 'not_at_depot', action: 'hand', to: 'Gagan' } });
  assert.equal(sent.outcome, 'delivered'); assert.match(sent.reason, /to Gagan today/);
  assert.equal(partDelivery(both, new Set(), { NZH: { reason: 'ran_out', action: 'next_day' }, TVG: { reason: 'ran_out', action: 'special' } }).outcome, 'futile');
  assert.ok(MISS_ACTIONS.hand && MISS_ACTIONS.next_day && MISS_ACTIONS.special && MISS_ACTIONS.leave);
});
t('any paper can be sent on, not just magazines: the Herald to another driver today', () => {
  const it = makeLateItem({ fromDate: '2026-12-14', pub: 'NZH', mode: 'special', routes: ['HOWICK06'], runs: mon, by: 'Lisa', keys: new Set(['HOWICK|COOK STREET|9']), specialRoute: 'SPECIAL1', handTo: 'Gagan', reason: 'ran_out' });
  assert.equal(it.hand_to, 'Gagan'); assert.equal(it.lines.length, 1);
  assert.match(applyLate(run6.run, run6.lines, [it])[1].flags.at(-1).text, /NZH is late: it goes to Gagan today/);
  assert.equal(specialSummary(specialRunLines(it, 'x'), 'NZH', 'Gagan').forDriver, 'Gagan');
});
t('a later stop joins the Special run already out today; undoing one takes only its copies off', () => {
  const a = makeLateItem({ id: 'A', fromDate: '2026-12-14', pub: 'WD', mode: 'special', routes: ['HOWICK06'], runs: mon, by: 'Lisa', keys: new Set(['HOWICK|COOK STREET|9']), specialRoute: 'SPECIAL1' });
  const b = makeLateItem({ id: 'B', fromDate: '2026-12-14', pub: 'NZH', mode: 'special', routes: ['HOWICK06'], runs: mon, by: 'Lisa', keys: new Set(['HOWICK|COOK STREET|9', 'HOWICK|COOK STREET|5']), specialRoute: 'SPECIAL1' });
  const first = specialRunLines(a, 'sp');
  const m = mergeIntoRun(first, specialRunLines(b, 'sp'));
  assert.deepEqual(m.lines.map((l) => [l.number, l.pub, l.seq]), [['9', 'WD+NZH', 1], ['5', 'NZH', 2]]);
  assert.equal(m.changed.length, 2);
  const t2 = takeOutOfRun(m.lines, b);
  assert.deepEqual(t2.remove, ['HOWICK|COOK STREET|5']); assert.deepEqual(t2.update[0].parts.map((p) => p.pub), ['WD']);
});

console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
