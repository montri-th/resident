// node check_reader.mjs — the reader against the expected answers of test-circles.json, and its time per circle
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {filesFor, sayPeople, within} from './reader.mjs';

const root = dirname(fileURLToPath(import.meta.url)), read = name => readFileSync(join(root, name));
const known = new Set(JSON.parse(read('contract.json')).cells.degrees), {circles} = JSON.parse(read('test-circles.json'));
const near = (a, b, tolerance = 0.05) => Math.abs(a - b) <= tolerance;
let checks = 0, most = 0, slowest = 0;
const failed = [];
for (const c of circles) {
  for (const [r, want] of Object.entries(c.expected)) {
    const circle = {lat: c.lat, lon: c.lon, radiusM: Number(r)}, names = filesFor(circle, known), buffers = names.map(n => new Uint8Array(read(`cells/${n}.rsp1`)));
    const t = performance.now(), got = within(circle, buffers);
    slowest = Math.max(slowest, performance.now() - t); most = Math.max(most, names.length); checks++;
    const ages = want.ages ? got.ages && want.ages.every((v, k) => near(v, got.ages[k], 1e-4)) : got.ages === null;
    if (!(near(got.people, want.people) && near(got.spreadEvenly, want.spreadEvenly) && near(got.people5yAgo, want.people5yAgo) && ages)) failed.push([c.id, r, want, {...got, bands: undefined, subdistricts: undefined}]);
  }
}
for (const [n, text] of [[0, 'ไม่พบบ้านในวงนี้'], [7.3, 'น้อยกว่า 10 คน'], [671.05, 'ราว 650 คน'], [9103.375, 'ราว 9,100 คน'], [17362.05, 'ราว 17,500 คน'], [219559.525, 'ราว 220,000 คน']]) {
  checks++;
  if (sayPeople(n) !== text) failed.push([n, text, sayPeople(n)]);
}
console.log(`${checks - failed.length} of ${checks} checks pass · at most ${most} files a circle · slowest circle ${slowest.toFixed(1)} ms`);
for (const f of failed) console.log('FAIL', JSON.stringify(f));
process.exit(failed.length ? 1 : 0);
