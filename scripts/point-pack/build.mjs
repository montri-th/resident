// node scripts/point-pack/build.mjs --population <clone of montri-th/population> --out <new folder>
// Builds the point pack from the public files of this repo (data/) and the ages kept by Population. The bytes depend only on those
// files: SHA256SUMS beside this script is the list the built folder must have.
import {createHash} from 'node:crypto';
import {copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {peopleWithin, readCells} from '../../js/model.js';

const here = dirname(fileURLToPath(import.meta.url)), repo = join(here, '../..');
const arg = name => { const i = process.argv.indexOf(`--${name}`); if (i < 0 || !process.argv[i + 1]) throw new Error(`--${name} <folder>`); return process.argv[i + 1]; };
const population = arg('population'), out = arg('out');
if (existsSync(join(out, 'cells'))) throw new Error('the output folder already holds a pack');
mkdirSync(join(out, 'cells'), {recursive: true});
const json = path => JSON.parse(readFileSync(path, 'utf8')), sha = bytes => createHash('sha256').update(bytes).digest('hex');
const method = json(join(repo, 'data/method.json')), areas = json(join(repo, 'data/areas.json')), subs = json(join(repo, 'data/subdistricts.json')), places = json(join(here, 'places.json'));
const row = (columns, values) => Object.fromEntries(columns.map((c, i) => [c, values[i]])), sum = list => list.reduce((a, b) => a + b, 0);
const COLS = 10800, TILE = 120, MONTHS = 167;                       // Population keeps every month from Jan 2013 to Nov 2026
const gaps = new Set(Object.keys(method.gaps ?? {}).length ? Object.keys(method.gaps) : method.gaps), BANDS = [...Array.from({length: 20}, (_, i) => `age${5 * i}-${5 * i + 4}`), 'age100plus', 'ageUnknown'];

// ---- areas: the register as Population keeps it ----
const S = new Map(), provinces = [...new Set(Object.values(subs.rows).map(r => r[subs.columns.indexOf('province')]))].sort(), read = {};
for (const p of provinces) {
  const bytes = readFileSync(join(population, `data/subdistricts/${p}.json`)); read[p] = sha(bytes);
  for (const [id, a] of Object.entries(JSON.parse(bytes).areas)) {
    if (!id.includes('/S/')) continue;
    const code = id.split('/').pop(), v = row(subs.columns, subs.rows[code]), last = a.pyr.at(-1), gap = gaps.has(code);
    if (a.tot.length !== MONTHS || a.tot.at(-1) !== v.people) throw new Error(`${code}: Population and Resident hold different months`);
    const ages = Array.from({length: 21}, (_, k) => last[k] + last[k + 21]);
    S.set(code, {...v, ago: a.tot.at(-61), gap, bands: [...ages, v.people - sum(ages)]});
  }
}
const codes = [...S.keys()].sort();
if (codes.length !== Object.keys(subs.rows).length) throw new Error('subdistricts are missing');
const inside = id => codes.filter(c => id === 'TH' || (id.length === 3 ? S.get(c).province === id : c.startsWith(id.slice(-4))));
const areaRows = Object.fromEntries(Object.entries(areas.areas).map(([id, r]) => {
  const v = row(areas.columns, r), list = inside(id).map(c => S.get(c));
  if (sum(list.map(s => s.people)) !== v.people) throw new Error(`${id} is not the sum of its subdistricts`);
  return [id, [...areas.names[id].slice(0, 2), v.people, sum(list.map(s => s.ago)), v.homes, v.buildings, v.landKm2, v.livedKm2, v.halfKm2, v.gap, ...BANDS.map((_, k) => sum(list.map(s => s.bands[k])))]];
}));

// ---- cells: one file a degree square, one block a tenth of a degree ----
const varints = (list, bytes = []) => { for (let v of list) { while (v > 127) { bytes.push((v % 128) + 128); v = Math.floor(v / 128); } bytes.push(v); } return bytes; };
const lists = [], squares = new Map();
for (const p of provinces) {
  for (const s of readCells(readFileSync(join(repo, `data/cells/${p}.bin`)))) {
    lists.push(s);
    let last = -1, block;
    for (let i = 0; i < s.cell.length; i++) {
      const y = Math.floor(s.cell[i] / COLS), x = s.cell[i] % COLS, ty = Math.floor(y / TILE), tx = Math.floor(x / TILE), key = ty * 1000 + tx;
      if (key !== last) {
        const square = Math.floor(ty / 10) * 100 + Math.floor(tx / 10), tiles = squares.get(square) ?? squares.set(square, new Map()).get(square), tile = tiles.get(key) ?? tiles.set(key, new Map()).get(key);
        block = tile.get(s.code) ?? tile.set(s.code, []).get(s.code); last = key;
      }
      block.push((y % TILE) * TILE + (x % TILE), Math.round(s.people[i] * 10));
    }
  }
}
const ascending = map => [...map].sort(([a], [b]) => (a < b ? -1 : 1)), degrees = [];
for (const [square, tiles] of ascending(squares)) {
  const here_ = [...new Set([...tiles.values()].flatMap(t => [...t.keys()]))].sort(), index = new Map(here_.map((c, i) => [c, i])), head = [], body = [];
  for (const [key, groups] of ascending(tiles)) {
    const bytes = varints([groups.size]);
    for (const [code, list] of ascending(groups)) {
      varints([index.get(code), list.length / 2], bytes);
      for (let i = 0, k = 0; i < list.length; i += 2) { varints([list[i] - k, list[i + 1]], bytes); k = list[i]; }
    }
    head.push(Math.floor(key / 1000), key % 1000, bytes.length); body.push(Uint8Array.from(bytes));
  }
  const table = here_.flatMap(c => { const s = S.get(c); return [Number(c), s.people, s.ago, s.gap ? 1 : 0, ...s.bands]; });
  const name = `N${String(20 - Math.floor(square / 100)).padStart(2, '0')}E${String(97 + (square % 100)).padStart(3, '0')}`;
  writeFileSync(join(out, `cells/${name}.rsp1`), Buffer.concat([Buffer.from('RSP1'), Buffer.from(varints([here_.length, ...table, tiles.size, ...head])), ...body])); degrees.push(name);
}

// ---- what the reader must return: the page's own circle (js/model.js), with ages worked out here ----
const answer = ({lat, lon}, radiusM) => {
  const {people, bySub} = peopleWithin(lists, [lon, lat], radiusM), list = [...bySub].map(([c, n]) => ({n, s: S.get(c)}));
  const three = [[0, 3], [3, 12], [12, 21]].map(([a, b]) => sum(list.map(({n, s}) => n * sum(s.bands.slice(a, b)) / sum(s.bands.slice(0, 21))))), aged = sum(three), to = (v, d) => Number(v.toFixed(d));
  return {people: to(people, 3), spreadEvenly: to(sum(list.filter(({s}) => s.gap).map(({n}) => n)), 3), people5yAgo: to(sum(list.map(({n, s}) => n * s.ago / s.people)), 3), ages: aged ? three.map(v => to(v / aged, 5)) : null};
};
const radiiM = [400, 800, 1000, 2000, 3000, 5000];
const circles = places.places.map(({buildings, ...p}) => ({...p, expected: Object.fromEntries(radiiM.map(r => [r, answer(p, r)])), buildings}));

const files = {
  'areas.json': {schema: 'citymeter-resident-point-pack-areas/1', asOf: '2026-11', before: '2021-11', columns: ['th', 'en', 'people', 'people5yAgo', 'homes', 'buildings', 'landKm2', 'livedKm2', 'halfKm2', 'spreadEvenly', ...BANDS], rows: areaRows},
  'subdistricts.json': {schema: 'citymeter-resident-point-pack-subdistricts/1', asOf: '2026-11', before: '2021-11', columns: ['th', 'en', 'province', 'people', 'people5yAgo', 'homes', 'buildings', 'landKm2', 'livedKm2', 'spreadEvenly', ...BANDS],
    rows: Object.fromEntries(codes.map(c => { const s = S.get(c); return [c, [s.th, s.en, s.province, s.people, s.ago, s.gap ? null : s.homes, s.buildings, s.landKm2, s.gap ? null : s.livedKm2, s.gap ? 1 : 0, ...s.bands]]; }))},
  'test-circles.json': {schema: 'citymeter-resident-point-pack-tests/1', expected: 'what the reader returns, within 0.05 people; ages are the shares aged 0–14, 15–59 and 60 or more', buildings: places.what, circles},
};
for (const [name, doc] of Object.entries(files)) writeFileSync(join(out, name), `${JSON.stringify(doc)}\n`);

const all = method.test.all, spread = codes.filter(c => S.get(c).gap);
writeFileSync(join(out, 'contract.json'), `${JSON.stringify({
  schema: 'citymeter-resident-point-pack/1', packId: 'resident-point-pack-2026-11-r2', replaces: 'resident-point-pack-2026-11-r1',
  answers: ['How many registered people live within 400 m to 5 km of a point, of which ages, and what changed in five years', 'How many registered people live in a province, a district or a subdistrict'],
  madeFrom: {resident: {rules: method.rules, methodSha256: sha(readFileSync(join(repo, 'data/method.json')))}, population: {files: provinces.length, sha256: sha(provinces.map(p => read[p]).join('\n'))}},
  people: {measure: {th: 'คนที่มีชื่อในทะเบียนบ้าน (ยอดรวม)', en: 'people in the civil register (total)'}, period: '2026-11', before: '2021-11', total: areaRows.TH[2], source: {th: 'ทะเบียนราษฎร กรมการปกครอง ผ่าน CityMETER Population', en: method.people.source}, boundary: {th: 'ตำบลและแขวงตามรหัสทะเบียน', en: 'subdistricts by register code'}},
  cells: {files: 'cells/<square>.rsp1, one a degree square, named by its south-west corner', degrees,
    encoding: 'RSP1, then LEB128 integers: subdistricts in the square; for each its code, people, people five years ago, 1 when spread evenly, 21 five-year age bands and people of unknown age; blocks; for each its row, column (tenths of a degree from 21°N 97°E) and bytes; then the blocks: subdistricts in the block; for each its place in the table, cells, and for each cell the step from the last one (120 a row) and people × 10',
    cell: '3 arc seconds, about 90 m'},
  circle: {radiiM, maxRadiusM: 5000, rule: 'a quarter of a cell is in the circle when its centre is', metresPerDegree: {lat: 110574, lon: '111320 × cos(latitude)'}, distance: 'straight line'},
  spreadEvenly: {codes: spread, people: sum(spread.map(c => S.get(c).people)), meaning: {th: 'ตำบลที่ยังไม่มีข้อมูลอาคารพอ คนกระจายเท่ากันในที่ดินอยู่อาศัย หรือทั้งตำบลเมื่อไม่มีขอบเขตที่ดิน', en: 'subdistricts without enough building data: people are spread evenly over their residential land, or over the whole subdistrict where that land is not mapped'}},
  accuracy: {circle: places.accuracy, testCircleLimit: {400: 0.15, 800: 0.03, 1000: 0.015, 2000: 0.006, 3000: 0.004, 5000: 0.002},
    model: {question: method.test.question, misplacedPercent: {evenlyOverLand: all.land.misplaced, byFloorArea: all.area.misplaced, thisMethod: all.homes.misplaced}, subdistricts: all.homes.n, note: 'shows the split between subdistricts only; nothing yet measures single buildings'}},
  answer: {
    kind: {circle: {th: 'ค่าประมาณ', en: 'estimate'}, area: {th: 'ตามทะเบียน', en: 'as registered'}},
    provenance: {th: 'CityMETER Resident · ทะเบียนราษฎร กรมการปกครอง พ.ย. 2569 · ประมาณโดยกระจายคนของแต่ละตำบลลงอาคารที่อยู่อาศัย · วงรัศมีเส้นตรงจากจุด', en: 'CityMETER Resident · civil register, Department of Provincial Administration, November 2026 · estimated by placing the people of each subdistrict in its homes · straight-line circle round the point'},
    credit: '© OpenStreetMap contributors (ODbL) · CityMETER',
    evenlyNote: {when: 'spreadEvenly is 5% or more of people', th: 'บางตำบลในวงนี้ยังไม่มีข้อมูลอาคารพอ จึงกระจายคนเท่ากันในที่ดินอยู่อาศัยหรือทั้งตำบล', en: 'some subdistricts in this circle have too little building data, so their people are spread evenly'},
    changeNote: {th: 'เทียบ พ.ย. 2564 โดยถือว่าสัดส่วนของตำบลที่อยู่ในวงเท่าเดิม', en: 'against November 2021, holding the share of each subdistrict inside the circle as it is now'},
    borderNote: {th: 'นับเฉพาะในประเทศไทย วงที่ข้ามชายแดนไม่มีคนของฝั่งเพื่อนบ้าน', en: 'Thailand only: a circle across the border leaves out the people on the other side'},
    rounding: 'sayPeople() of reader.mjs',
    never: {th: ['คนในทะเบียนบ้านไม่ใช่คนเดินหรือลูกค้า', 'ไม่ใช่จำนวนคนที่อยู่จริง คนเช่าที่ไม่ได้ย้ายทะเบียนยังไม่นับ', 'ไม่ใช้แทนจำนวนประชากรทางการ'], en: ['registered people are not footfall or customers', 'not the number who actually live there: renters who keep their registration elsewhere are not counted', 'not a substitute for the official population']},
    keepInside: ['a building', 'a cell', 'the modelled people of one subdistrict in a circle', 'file names and addresses'],
  },
  licences: ['Building footprints: 3D-GloBFP (CC BY 4.0) and, where it has none, Open Buildings v3, through CityMETER Building V4', 'Uses of buildings and land: © OpenStreetMap contributors, ODbL 1.0', 'Population: Department of Provincial Administration, through CityMETER'],
}, null, 1)}\n`);
for (const name of ['reader.mjs', 'check_reader.mjs', 'check_pack.py', 'README.md']) copyFileSync(join(here, name), join(out, name));
const names = ['README.md', 'areas.json', ...degrees.map(d => `cells/${d}.rsp1`), 'check_pack.py', 'check_reader.mjs', 'contract.json', 'reader.mjs', 'subdistricts.json', 'test-circles.json'];
writeFileSync(join(out, 'SHA256SUMS'), `${names.map(n => `${sha(readFileSync(join(out, n)))}  ${n}`).join('\n')}\n`);
const wanted = join(here, 'SHA256SUMS'), same = existsSync(wanted) && readFileSync(wanted, 'utf8') === readFileSync(join(out, 'SHA256SUMS'), 'utf8');
console.log(`${degrees.length} squares · ${codes.length} subdistricts · ${areaRows.TH[2].toLocaleString('en-US')} people · ${same ? 'the bytes are the ones recorded in SHA256SUMS' : 'NOT the bytes recorded in SHA256SUMS'}`);
