// The files of the release: receipts, closure on the register at every level, the cells and the files of the buildings.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readdirSync, statSync} from 'node:fs';
import {KINDS, LABELS, peopleWithin, readCells, readCountryCells, readHomes, RULES, SHOPS_FROM, COUNTRY_CELLS} from '../js/model.js';
import {bytes, read} from './helpers.js';

const method = read('data/method.json'), areas = read('data/areas.json'), subs = read('data/subdistricts.json'), root = new URL('../', import.meta.url);
const provinces = Object.keys(areas.areas).filter(id => id !== 'TH' && !id.includes('/')), at = (row, name, columns) => row[columns.indexOf(name)];
const cells = new Map(provinces.map(p => [p, readCells(bytes(`data/cells/${p}.bin`))]));

test('every data file is in the record with its size and SHA-256, and nothing else is', () => {
  const found = [];
  for (const d of ['', 'cells/', 'homes/']) for (const f of readdirSync(new URL(`data/${d}`, root))) if (statSync(new URL(`data/${d}${f}`, root)).isFile() && !['method.json', 'LICENSE.md', 'freshness.json'].includes(f)) found.push(`${d}${f}`);
  assert.deepEqual(Object.keys(method.files).sort(), found.sort());
  for (const [name, r] of Object.entries(method.files)) {
    const b = Buffer.from(bytes(`data/${name}`));
    assert.equal(b.length, r.bytes, name);
    assert.equal(createHash('sha256').update(b).digest('hex'), r.sha256, name);
  }
});

test('77 provinces, 928 districts and 7,436 subdistricts add up to the register, one level to the next', () => {
  assert.equal(provinces.length, 77);
  const people = id => at(areas.areas[id], 'people', areas.columns), sum = ids => ids.reduce((s, id) => s + people(id), 0), districts = Object.keys(areas.areas).filter(id => id.includes('/D/'));
  assert.equal(districts.length, 928);
  assert.equal(Object.keys(subs.rows).length, 7436);
  assert.equal(sum(provinces), people('TH'));
  assert.equal(people('TH'), 65627487);
  for (const p of provinces) assert.equal(sum(districts.filter(d => d.startsWith(`${p}/`))), people(p), p);
  const byDistrict = {};
  for (const [code, row] of Object.entries(subs.rows)) byDistrict[`${row[2]}/D/${code.slice(0, 4)}`] = (byDistrict[`${row[2]}/D/${code.slice(0, 4)}`] || 0) + at(row, 'people', subs.columns);
  for (const d of districts) assert.equal(byDistrict[d], people(d), d);
});

test('homes and the buildings left out are all the buildings read, except where a subdistrict has too few to use', () => {
  for (const [id, row] of Object.entries(areas.areas)) {
    const out = at(row, 'out', areas.columns).reduce((a, b) => a + b, 0), homes = at(row, 'homes', areas.columns), all = at(row, 'buildings', areas.columns);
    if (!at(row, 'gap', areas.columns)) assert.equal(homes + out, all, id); else assert.ok(homes + out <= all, id);
  }
});

test('the four labels say every building once, in every area, and people live in the first two only', () => {
  const sum = v => v.reduce((a, b) => a + b, 0), every = [...Object.entries(areas.areas).map(e => [...e, areas.columns]), ...Object.entries(subs.rows).map(e => [...e, subs.columns])];
  for (const [id, row, columns] of every) {
    const labels = at(row, 'labels', columns), over = at(row, 'overShops', columns), homes = at(row, 'homes', columns);
    assert.equal(labels.length, LABELS.length); assert.equal(sum(labels), at(row, 'buildings', columns), id);
    if (!at(row, 'gap', columns)) assert.equal(labels[0] + labels[1], homes, id);
    assert.ok(over >= 0 && over <= at(row, 'people', columns) && (labels[1] > 0 || over === 0), id);
  }
  const inside = {}; for (const row of Object.values(subs.rows)) { const v = inside[row[2]] ||= [0, 0, 0, 0]; at(row, 'labels', subs.columns).forEach((n, i) => { v[i] += n; }); }
  for (const p of provinces) assert.deepEqual(inside[p], at(areas.areas[p], 'labels', areas.columns), p);
  assert.equal(method.round.on, '2026-12-31'); assert.ok(Object.values(method.round.places).every(p => p.n > 0 && /^[0-9a-f]{7}$/.test(p.commit)));
});

test('the cells of every subdistrict hold its people exactly, in order, inside Thailand', () => {
  let total = 0, n = 0;
  for (const [p, list] of cells) for (const c of list) {
    const row = subs.rows[c.code], sum = c.people.reduce((a, b) => a + b, 0);
    assert.equal(row[2], p);
    assert.ok(Math.abs(sum - at(row, 'people', subs.columns)) < 0.051, `${c.code} ${sum}`);
    for (let i = 1; i < c.cell.length; i++) assert.ok(c.cell[i] > c.cell[i - 1]);
    assert.ok([...c.people].every(v => v > 0), c.code);
    total += sum; n += c.cell.length;
  }
  assert.ok(Math.abs(total - 65627487) < 1);
  assert.ok(n > 5e6);
  const th = readCountryCells(bytes('data/cells/TH.bin'));
  assert.ok(Math.abs(th.people.reduce((a, b) => a + b, 0) - 65627487) < 1000);
  assert.ok(th.cell.every(c => c < COUNTRY_CELLS.cols * COUNTRY_CELLS.rows));
});

test('the files of the buildings carry the register, a tile id and records the page can read', () => {
  const gaps = new Set();
  for (const p of provinces) for (const [code, h] of readHomes(bytes(`data/homes/${p}.bin`))) {
    const row = subs.rows[code];
    assert.equal(h.people, at(row, 'people', subs.columns), code);
    if (h.gap) gaps.add(code); else assert.ok(h.weight > 0 && h.gfa > 0, code);
    assert.match(h.id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    const r = h.records();
    assert.equal(r.n, h.count);
    for (let i = 0; i < r.n; i++) assert.ok((r.code[i] >= SHOPS_FROM || r.code[i] < KINDS.length) && r.x[i] > 97 && r.x[i] < 106 && r.y[i] > 5.5 && r.y[i] < 20.6, `${code} ${i}`);
  }
  assert.deepEqual([...gaps].sort(), Object.keys(method.gaps).sort());
});

test('the page judges a building with the parameters of the national run', () => {
  const p = method.parameters;
  assert.deepEqual(RULES.caps.map(c => [...c]), p.floorsCap);
  assert.deepEqual([RULES.smallM2, RULES.wideM, RULES.shopM2, RULES.oneFloorShopM2, RULES.gamma, RULES.kappa, RULES.podiumFloors, RULES.towerM2, RULES.tallFloors, RULES.tallShare], [p.smallM2, p.wideM, p.shopM2, p.oneFloorShopM2, p.gamma, p.kappa, p.podiumFloors, p.towerM2, p.tallFloors, p.tallShare]);
});

// people of the buildings whose centre lies in the circle, added one by one by the national run (scripts/model/11_compute.py)
const CIRCLES = [['CentralWorld', [100.538875, 13.747001], 'BKK', {1000: 17553, 3000: 219516, 5000: 617194}], ['Fashion Island', [100.678622, 13.825925], 'BKK', {1000: 8121, 3000: 116229, 5000: 360863}], ['Central Khon Kaen', [102.825411, 16.432822], 'KKN', {1000: 9066, 3000: 75815, 5000: 151224}]];
test('a circle counted on the cells agrees with the buildings one by one', () => {
  for (const [name, point, p, want] of CIRCLES) for (const [r, people] of Object.entries(want)) {
    const got = peopleWithin(cells.get(p), point, Number(r)).people;
    assert.ok(Math.abs(got / people - 1) < (r === '1000' ? 0.02 : 0.005), `${name} ${r} m: ${got.toFixed(0)} against ${people}`);
  }
});

test('the test of the method: better than plain floor area in the country, in the provinces it was set on and in the others', () => {
  for (const set of ['all', 'tuned', 'untouched']) assert.ok(method.test[set].homes.misplaced < method.test[set].area.misplaced - 5, set);
  assert.equal(method.test.all.homes.misplaced, 7.39);
  assert.equal(method.test.all.area.misplaced, 13.23);
  assert.equal(Object.values(method.test.provinces).filter(([a, b]) => b < a).length, 74);
});

test('the demo stays inside the portal’s file budget', () => {
  const walk = d => readdirSync(new URL(d, root), {withFileTypes: true}).flatMap(e => (e.isDirectory() ? walk(`${d}${e.name}/`) : [`${d}${e.name}`]));
  const once = ['index.html', 'site.webmanifest', 'DATA_METHOD.md', 'PRODUCT_STATEMENT.md', 'design-intent.json'].length + walk('data/').length, twice = [...walk('assets/'), ...walk('js/')].filter(f => !f.startsWith('js/shell/') && !f.startsWith('assets/lds/')).length + readdirSync(root).filter(f => f.endsWith('.css')).length;
  assert.ok(once + twice * 2 <= 250 + 4 + 1,   // js/look.js and market.css, twice each, came with the family’s shell 0.9.0; data/freshness.json
    `${once + twice * 2} files`);
});
