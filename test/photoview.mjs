// Tapping a ticked delivery's photo shows the photos already taken there (decision 0099).
import assert from 'node:assert/strict';
import { photosForAddress, photoWhen, photoCaption, photoFileName } from '../js/photoview.js';

const A = { run_id: 'r11', address_key: '15a pajaro place' };
const photos = [
  { run_id: 'r11', address_key: '15a pajaro place', taken_at: '2026-12-03T15:54:03Z', user_name: 'Lisa', path: 'a' },
  { run_id: 'r11', address_key: '15b pajaro place', taken_at: '2026-12-03T15:55:00Z', path: 'b' },
  { run_id: 'r12', address_key: '15a pajaro place', taken_at: '2026-12-03T15:56:00Z', path: 'c' },
  { run_id: 'r11', address_key: '15a pajaro place', taken_at: '2026-12-03T15:50:00Z', added_later: true, path: 'd' },
];
// Only that address on that run, oldest first: never the neighbour 15B
assert.deepEqual(photosForAddress(photos, A).map((p) => p.path), ['d', 'a']);
assert.deepEqual(photosForAddress(photos, { run_id: 'r11', address_key: '15b pajaro place' }).map((p) => p.path), ['b']);
assert.deepEqual(photosForAddress([], A), []);
assert.deepEqual(photosForAddress(null, A), []);

// Date and time in NZ time, seconds included (4:54:03 am on 4 Dec NZ is 15:54:03Z on 3 Dec)
assert.match(photoWhen('2026-12-03T15:54:03Z'), /^Fri 4 Dec, 4:54:03 am$/);
assert.match(photoCaption(photos[0]), /^Taken .*4:54:03 am by Lisa$/);
assert.match(photoCaption(photos[3]), /^Added later /);
assert.equal(photoFileName('15A Pajaro Place', photos[0]), '15A-Pajaro-Place-20261203-155403.jpg');
console.log('photoview ok');
