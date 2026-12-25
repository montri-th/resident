// The point pack's reader gives the page's own circles. The pack itself is checked by scripts/point-pack/check_pack.py after a build.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {peopleWithin} from '../js/model.js';
import {filesFor, sayPeople, within} from '../scripts/point-pack/reader.mjs';

const varints = list => list.flatMap(v => { const out = []; while (v > 127) { out.push((v % 128) + 128); v = Math.floor(v / 128); } return [...out, v]; });
// two subdistricts in one block near 16.43°N 102.83°E; the second has no building table and lost a fifth of its people in five years
const ROW = 45, COLUMN = 58, ages = first => [first, ...new Array(20).fill(0)];
const list = seed => Array.from({length: 900}, (_, i) => ({k: i * 16 + (seed ? 7 : 0), tenths: ((i * 37 + seed) % 90) + 1}));
const groups = [{code: 400101, even: 0, cells: list(0), ages: ages(700)}, {code: 400102, even: 1, cells: list(5), ages: [...new Array(20).fill(0), 90]}];
const total = g => g.cells.reduce((a, c) => a + c.tenths, 0) / 10;
const block = varints([2, ...groups.flatMap((g, i) => [i, g.cells.length, ...g.cells.flatMap((c, j) => [c.k - (j ? g.cells[j - 1].k : 0), c.tenths])])]);
const table = groups.flatMap(g => [g.code, Math.round(total(g)), Math.round(total(g) * (g.even ? 1.25 : 1)), g.even, ...g.ages, 0]);
const file = Uint8Array.from([...Buffer.from('RSP1'), ...varints([2, ...table, 1, ROW, COLUMN, block.length]), ...block]);
const page = groups.map(g => ({code: String(g.code), cell: g.cells.map(c => (ROW * 120 + Math.floor(c.k / 120)) * 10800 + COLUMN * 120 + (c.k % 120)), people: g.cells.map(c => c.tenths / 10)}));

test('the pack’s reader counts a circle as the page does', () => {
  for (const radiusM of [400, 1000, 3000, 5000]) {
    const at = {lat: 16.4472, lon: 102.8513, radiusM}, got = within(at, [file]), want = peopleWithin(page, [at.lon, at.lat], radiusM);
    assert.ok(want.people > 0);
    assert.ok(Math.abs(got.people - want.people) < 1e-6, `${radiusM} m: ${got.people} and ${want.people}`);
    for (const {code, people} of got.subdistricts) assert.ok(Math.abs(people - want.bySub.get(code)) < 1e-6);
    const [a, b] = ['400101', '400102'].map(c => want.bySub.get(c));
    assert.ok(Math.abs(got.spreadEvenly - b) < 1e-6);
    assert.ok(Math.abs(got.ages[0] - a / (a + b)) < 1e-9 && Math.abs(got.ages[2] - b / (a + b)) < 1e-9);
    assert.ok(Math.abs(got.people5yAgo - (a + 1.25 * b)) / want.people < 1e-3);
  }
});

test('a circle names the squares it touches, at most four, and none outside the pack', () => {
  const known = new Set(['N13E100', 'N14E100', 'N13E099', 'N14E099']);
  assert.deepEqual(filesFor({lat: 13.5, lon: 100.5, radiusM: 5000}, known), ['N13E100']);
  assert.deepEqual(filesFor({lat: 14, lon: 100, radiusM: 400}, known).sort(), [...known].sort());
  assert.deepEqual(filesFor({lat: 11.5, lon: 101, radiusM: 5000}, known), []);
  assert.throws(() => filesFor({lat: 13.5, lon: 100.5, radiusM: 5001}, known), RangeError);
  assert.throws(() => within({lat: 13.5, lon: 100.5, radiusM: 1000}, [Uint8Array.from([1, 2, 3, 4])]), /not a file/);
});

test('an answer is rounded, and nobody is not the same as a few', () => {
  assert.deepEqual([0, 7.3, 43, 671, 9103, 17362, 219560].map(sayPeople), ['ไม่พบบ้านในวงนี้', 'น้อยกว่า 10 คน', 'ราว 40 คน', 'ราว 650 คน', 'ราว 9,100 คน', 'ราว 17,500 คน', 'ราว 220,000 คน']);
});

test('the bytes the pack must have are on record: 75 squares and the files beside them', () => {
  const lines = readFileSync(new URL('../scripts/point-pack/SHA256SUMS', import.meta.url), 'utf8').trim().split('\n');
  assert.equal(lines.filter(l => /^[0-9a-f]{64} {2}cells\/N\d\dE\d{3}\.rsp1$/.test(l)).length, 75);
  assert.equal(lines.length, 83);
});
