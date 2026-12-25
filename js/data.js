/**
 * CityMETER · Resident — the files of the page. Every file of this release is named in data/method.json with its size and
 * SHA-256, and a file that does not match is not used. The outlines are the family's (Administrative Area, Pharmacy).
 */
import {readCells, readCountryCells, readHomes} from './model.js';

/** Right after a release a large file can take tens of seconds to arrive, so each may take 90 s (citymeter-shell 0.7.1). */
const DATA_WAIT_MS = 90000;
async function response(path, cache = 'default') {
  const r = await fetch(path, {cache, signal: AbortSignal.timeout(DATA_WAIT_MS)});
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r;
}
export const json = async path => (await response(path)).json();

const kept = new Map();
function cached(key, load, capacity = Infinity, group = key.split(':')[0]) {
  if (kept.has(key)) return kept.get(key);
  const work = load().catch(e => { if (kept.get(key) === work) kept.delete(key); throw e; });
  kept.set(key, work);
  const same = [...kept.keys()].filter(k => k.startsWith(`${group}:`));
  if (same.length > capacity) kept.delete(same[0]);
  return work;
}
let files = null, version = '';
async function verified(name) {
  const entry = files?.[name], bytes = await (await response(`data/${name}?${version}`, 'no-cache')).arrayBuffer();
  if (!entry || bytes.byteLength !== entry.bytes) throw new Error(`data/${name}: unexpected length`);
  const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(x => x.toString(16).padStart(2, '0')).join('');
  if (digest !== entry.sha256) throw new Error(`data/${name}: differs from this release`);
  return bytes;
}
const text = bytes => JSON.parse(new TextDecoder().decode(bytes));

/** What the page starts with: the method record (rules, test, files) and the figures of the country, provinces and districts. */
export async function startData(v) {
  version = v;
  const method = await (await response(`data/method.json?${v}`, 'no-cache')).json();
  if (method?.schema !== 'citymeter-resident-method/1' || !method.files) throw new Error('Invalid method record');
  files = method.files;
  const areas = text(await verified('areas.json'));
  if (areas?.schema !== 'citymeter-resident-areas/1') throw new Error('Invalid areas');
  return {method, areas};
}
export const subdistrictData = () => cached('subs:TH', async () => text(await verified('subdistricts.json')));
export const countryCells = () => cached('country:TH', async () => readCountryCells(await verified('cells/TH.bin')));
export const provinceCells = code => cached(`cells:${code}`, async () => readCells(await verified(`cells/${code}.bin`)), 10);
export const provinceHomes = code => cached(`homes:${code}`, async () => readHomes(await verified(`homes/${code}.bin`)), 4);

/** Registered people by month, for the panel's fold: the pack Administrative Area publishes for a province or the country. */
export const trendPack = (code, path) => cached(`trend:${code}`, () => json(path), 3);

/** Outlines for the map: the family's provinces, and the districts and subdistricts of one province. */
export const provinceOutlines = () => json('../administrativearea/data/provinces.geojson');
export const frameOf = code => cached(`frames:${code}`, async () => {
  const doc = await json(`../pharmacy/data/frames/${code}.json`);
  if (!Array.isArray(doc?.areas?.features) || !Array.isArray(doc?.districts?.features)) throw new Error(`${code}: invalid outlines`);
  return {areas: doc.areas, districts: doc.districts};
}, 6);
