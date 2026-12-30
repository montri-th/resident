// One real subdistrict (แขวงสีลม, Building V4 tiles read on 25 Dec 2026): the page gives the buildings the people of the national run.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {judge, KINDS, labelOf, readHomes, widthOf} from '../js/model.js';
import {paintPeople, readUnits} from '../js/buildings.js';
import {shapeCmTile} from '../js/massing.js';
import {parseVectorTile} from '../js/shell/mvt.js';
import {PEOPLE} from '../js/scales.js';
import {bytes, read} from './helpers.js';

const sub = readHomes(bytes('data/homes/BKK.bin')).get('100402'), outline = read('tests/fixtures/silom-outline.json'), want = read('tests/fixtures/silom-buildings.json');
const entries = [[12766, 7561], [12767, 7561]].map(([x, y]) => ({tile: {x, y, z: 14}, tileUnit: sub.id, layer: parseVectorTile(bytes(`tests/fixtures/100402_${x}_${y}.mvt`), {only: ['building-detail']}).layers['building-detail']}));
const units = readUnits(entries, new Map([[sub.id, sub]]));

test('every building of the subdistrict is read and every record finds its building', () => {
  assert.ok(Math.abs(units.list.length - want.rows.length) <= 5, `${units.list.length} buildings`);
  assert.equal(units.missed, 0);
  assert.ok(units.records > 800);
});

test('the people of the buildings add up to the register, and each agrees with the national run', () => {
  const total = units.list.reduce((s, b) => s + (b.people || 0), 0);
  assert.ok(Math.abs(total / sub.people - 1) < 0.03, `${total}`);
  // the national run read zoom 12, the page reads zoom 14: outlines differ by a metre or so, so buildings pair as each other's nearest
  const dist = (p, q) => Math.hypot((p[0] - q[0]) * 108000, (p[1] - q[1]) * 110574);
  const nearest = (list, at, of) => list.reduce((a, v) => { const d = dist(of(v), at); return d < a[0] ? [d, v] : a; }, [10, null])[1];
  let near = 0, seen = 0, sameUse = 0;
  for (const row of want.rows) {
    const b = nearest(units.list, row, u => u.at);
    if (!b || nearest(want.rows, b.at, r => r) !== row) continue;
    const [, , people, cls] = row;
    seen++;
    if (Math.abs(b.people - people) <= Math.max(0.8, people * 0.2)) near++;
    if ((b.people > 0) === (cls < 10)) sameUse++;
  }
  assert.ok(seen > want.rows.length * 0.97, `${seen} paired`);
  assert.ok(near / seen > 0.95, `${near} of ${seen} within 20 %`);
  assert.ok(sameUse / seen > 0.985, `${sameUse} of ${seen} counted alike`);
});

test('nobody is lost between the buildings read and the pieces drawn, and each piece takes its data colour', () => {
  const rings = [outline.geometry.coordinates[0]], features = [], footprints = [], seen = new Set();
  for (const e of entries) { const s = shapeCmTile(e.tile, e.layer, {regions: rings, radiusM: 4, offsetM: 1.6, slot: 1, seen, holds: units.holds}); features.push(...s.features); footprints.push(...s.footprints); }
  const p = paintPeople(units, features, footprints, {people: v => PEOPLE.colour(v), byArea: v => PEOPLE.colour(v)});
  assert.ok(p.lost < sub.people * 0.002, `${p.lost} lost`);
  for (const f of features) { const t = p.of.get(f.id); assert.equal(Boolean(f.properties.ca), Boolean(t?.people > 0)); if (f.properties.ca) assert.ok(PEOPLE.lut.includes(f.properties.ca)); }
});

test('the rules on single buildings', () => {
  const house = judge({areaM2: 100, widthM: 8, floors: 2});
  assert.deepEqual([house.use, house.gfa, Math.round(house.weight * 100) / 100], ['home', 200, 14.14]);
  assert.equal(judge({areaM2: 400, widthM: 16, floors: 2}).weight / judge({areaM2: 100, widthM: 8, floors: 2}).weight, 2, 'four times the floor area, twice the people');
  assert.equal(judge({areaM2: 60, widthM: 6, floors: 30}).floors, 5, 'a narrow building cannot be a tower');
  assert.equal(judge({areaM2: 15, widthM: 3, floors: 1}).use, 'small');
  assert.equal(judge({areaM2: 1200, widthM: 25, floors: 1}).use, 'wide');
  assert.equal(judge({areaM2: 1200, widthM: 25, floors: 8}, 1).use, 'condo');
  assert.equal(judge({areaM2: 1500, widthM: 30, floors: 111}, 1).floors, 79, 'a tower has fewer floors than its height divided by 2.8 m');
  const tower = judge({areaM2: 4000, widthM: 40, floors: 50}, 1), box = judge({areaM2: 1500, widthM: 30, floors: 50}, 1);
  assert.ok(tower.weight < 0.015 * tower.gfa && tower.weight > box.weight * 0.9, 'a podium does not count as fifty floors');
  assert.deepEqual([judge({areaM2: 100, widthM: 8, floors: 3}, 129).home, judge({areaM2: 100, widthM: 8, floors: 3}, 3).home], [220, 200], 'one shop takes 80 m², a trade ground floor all of it');
  assert.equal(judge({areaM2: 500, widthM: 20, floors: 2}, 5 + 7 * 4).use, 'worship');
  assert.ok(Math.abs(widthOf(200, 60) - 10) < 1e-9, 'a 10 × 20 m rectangle is 10 m wide');
});

test('what a building is, in four words', () => {
  const at = kind => KINDS.findIndex(k => k[0] === kind[0] && k[1] === kind[1]), over = at(['over', 'osm']), b = {areaM2: 600, widthM: 18, floors: 8};
  const label = (building, code) => labelOf(judge(building, code));
  assert.equal(label({areaM2: 100, widthM: 8, floors: 2}), 'home'); assert.equal(label({areaM2: 100, widthM: 8, floors: 3}, 129), 'homeTrade');
  assert.equal(label({areaM2: 1200, widthM: 25, floors: 1}), 'unknown'); assert.equal(label({areaM2: 15, widthM: 3, floors: 1}), 'unknown');
  assert.equal(label({areaM2: 500, widthM: 20, floors: 2}, at([17, 'place'])), 'other'); assert.equal(label({areaM2: 500, widthM: 20, floors: 2}, at([10, 'shop'])), 'other');
  assert.equal(label(b, over), 'homeTrade'); assert.equal(judge(b, over).home, 600 * 7, 'the ground floor of flats over shops is no home');
  assert.ok(judge(b, over).weight >= judge(b, at(['ground', 'osm'])).weight, 'and the flats weigh as flats');
});
