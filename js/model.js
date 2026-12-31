/**
 * CityMETER · Resident — the model on the page (pure): the packed files, and the people of one building.
 *
 * The national computation (scripts/, DATA_METHOD.md) shares the registered people of every subdistrict over the buildings
 * that should be homes. The page repeats its last step for the buildings on view:
 *
 *   people(building) = P(subdistrict) × weight(building) / Σ weight(subdistrict)
 *   weight = √(home floor area); a condominium or a block of flats takes KAPPA × its floor area when that is more
 *
 * data/homes/<PROVINCE>.bin holds P, Σ weight and Σ floor area of each subdistrict, and one record for every building whose
 * use is known from evidence (a tag, a place, the land it stands in, a campus next to it, shops on its ground floor). A
 * building without a record follows the size rule: a home unless it is under 20 m² or 22 m wide or more.
 * data/cells/*.bin hold the people of the 3″ and 60″ cells. Integers are LEB128 varints (scripts/pack.py writes them).
 */
export const RULES = Object.freeze({
  caps: Object.freeze([[9, 5], [12, 8], [15, 12], [20, 20]]), smallM2: 20, wideM: 22, shopM2: 80, oneFloorShopM2: 400,
  gamma: 0.5, kappa: 0.015, podiumFloors: 8, towerM2: 1500, tallFloors: 30, tallShare: 0.6,
});
/** Use classes of a building that is not a home. */
export const USES = Object.freeze({10: 'shop', 11: 'office', 12: 'stay', 13: 'factory', 14: 'government', 15: 'health', 16: 'school', 17: 'worship', 18: 'transport', 19: 'leisure', 20: 'farm', 21: 'wide', 22: 'small'});
/** What a record's code byte says: a kind of home, or the class of a building that is not one, and the evidence. */
export const KINDS = Object.freeze([
  ['home', 'osm'], ['condo', 'condo'], ['flat', 'osm'], ['ground', 'osm'], ['ground', 'land'],
  ...[10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 22].flatMap(c => ['osm', 'place', 'land', 'ring'].map(w => [c, w])),
  [10, 'shop'], ['home', 'land'],
  ['over', 'osm'],                        // 0.2.0: a block of flats over shops (the ground floor is not home, the rest weighs as flats)
]);
export const SHOPS_FROM = 128;

/* ---------- packed files ---------- */
function reader(buffer, magic) {
  const b = new Uint8Array(buffer);
  if (String.fromCharCode(...b.subarray(0, 4)) !== magic) throw new Error(`not a ${magic} file`);
  let at = 4;
  return {
    b, get at() { return at; }, set at(v) { at = v; },
    /** One unsigned integer below 2^53. */
    int() { let v = 0, k = 1, c; do { c = b[at++]; v += (c & 127) * k; k *= 128; } while (c & 128); return v; },
    zig() { const v = this.int(); return v % 2 ? -(v + 1) / 2 : v / 2; },
  };
}
const hex = n => n.toString(16).padStart(2, '0');
const uuidOf = b => { const h = [...b].map(hex).join(''); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`; };

/** data/homes/<PROVINCE>.bin → Map(six-digit code → {code, id, people, gap, weight, gfa, records()}). */
export function readHomes(buffer) {
  const r = reader(buffer, 'RSH1'), n = r.int(), heads = [];
  for (let i = 0; i < n; i++) {
    const code = String(r.int()).padStart(6, '0'), id = uuidOf(r.b.subarray(r.at, r.at + 16));
    r.at += 16;
    heads.push({code, id, people: r.int(), gap: r.int() === 1, weight: r.int() / 100, gfa: r.int(), count: r.int(), length: r.int()});
  }
  let at = r.at;
  return new Map(heads.map(h => {
    const from = at;
    at += h.length;
    let list = null;
    return [h.code, {...h, records() {
      if (list) return list;
      list = {n: h.count, x: new Float64Array(h.count), y: new Float64Array(h.count), code: new Uint8Array(h.count)};
      if (!h.count) return list;
      const s = reader(buffer, 'RSH1');
      s.at = from;
      let y = s.int(), x = s.int();
      for (let i = 0; i < h.count; i++) { y += s.int(); x += s.zig(); list.y[i] = y / 1e5; list.x[i] = x / 1e5; }
      list.code.set(s.b.subarray(s.at, s.at + h.count));
      return list;
    }}];
  }));
}

/** 3″ cells: 1/1200° from 97°E 21°N, 10,800 columns, rows southward. The country's: 60″, twenty of them a side. */
export const CELLS = Object.freeze({lon0: 97, lat0: 21, step: 1 / 1200, cols: 10800, rows: 19200});
export const COUNTRY_CELLS = Object.freeze({lon0: 97, lat0: 21, step: 1 / 60, cols: 540, rows: 960});
/** data/cells/<PROVINCE>.bin → [{code, cell: Uint32Array, people: Float64Array}] in the order of the codes. */
export function readCells(buffer) {
  const r = reader(buffer, 'RSC1'), n = r.int(), heads = [];
  for (let i = 0; i < n; i++) heads.push({code: String(r.int()).padStart(6, '0'), total: r.int() / 10, n: r.int(), length: r.int()});
  return heads.map(h => {
    const cell = new Uint32Array(h.n), people = new Float64Array(h.n);
    let c = 0;
    for (let i = 0; i < h.n; i++) { c += r.int(); cell[i] = c; people[i] = r.int() / 10; }
    return {code: h.code, total: h.total, cell, people};
  });
}
/** data/cells/TH.bin → {cell, people} of the 60″ cells (whole people). */
export function readCountryCells(buffer) {
  const r = reader(buffer, 'RSN1'), n = r.int(), cell = new Uint32Array(n), people = new Float64Array(n);
  let c = 0;
  for (let i = 0; i < n; i++) { c += r.int(); cell[i] = c; people[i] = r.int(); }
  return {cell, people};
}

/* ---------- one building ---------- */
/** Floors of a building in the model: a cap for narrow ones, whose height the data overstates, and six in ten of the floors above the 30th,
 *  because the data counts a floor every 2.8–3 m to the very top of a tower. */
export function floorsOf(widthM, floors) {
  const f = Math.max(1, Number(floors) || 1), cap = RULES.caps.find(([w]) => widthM < w);
  const most = cap ? Math.min(f, cap[1]) : f;
  return most > RULES.tallFloors ? Math.round(RULES.tallFloors + (most - RULES.tallFloors) * RULES.tallShare) : most;
}
/** Width of the rectangle with this area and outline length. */
export const widthOf = (areaM2, lengthM) => { const h = lengthM / 4; return h - Math.sqrt(Math.max(h * h - areaM2, 0)); };

/**
 * Pure: is it a home, and with what weight. b: {areaM2, widthM, floors}; code: its record's byte, or −1.
 * → {home: home floor area in m², weight, use: 'home' | 'condo' | 'flat' | 'over' | 'mixed' | a class of USES, why, floors, gfa, shops}.
 */
export function judge({areaM2, widthM, floors}, code = -1) {
  const f = floorsOf(widthM, floors), gfa = areaM2 * f, out = (use, why) => ({home: 0, weight: 0, use, why, floors: f, gfa, counted: gfa, shops: 0});
  let use = 'home', why = 'none', home = gfa, shops = 0;
  if (code >= SHOPS_FROM) {
    shops = code - SHOPS_FROM;
    use = 'mixed'; why = 'shop'; home = Math.max(0, gfa - Math.min(RULES.shopM2 * shops, areaM2));
  } else if (code >= 0) {
    const [kind, evidence] = KINDS[code] ?? ['home', 'none'];
    if (typeof kind === 'number') return out(USES[kind], evidence);
    why = evidence;
    if (kind === 'ground' || kind === 'over') { use = kind === 'over' ? 'over' : 'mixed'; home = Math.max(0, gfa - areaM2); } else use = kind;
  } else if (areaM2 < RULES.smallM2) return out('small', 'small');
  else if (widthM >= RULES.wideM) return out('wide', 'wide');
  let weight = home ** RULES.gamma, counted = gfa;
  if (use === 'condo' || use === 'flat' || use === 'over') {
    const box = f > RULES.podiumFloors && areaM2 > RULES.towerM2 ? areaM2 * RULES.podiumFloors + RULES.towerM2 * (f - RULES.podiumFloors) : gfa;
    weight = Math.max(weight, RULES.kappa * Math.min(home, box));
    counted = Math.min(gfa, box);
  }
  return {home, weight, use, why, floors: f, gfa, counted, shops};
}
/** What a judged building is, in four words (0.2.0): a home and nothing else, a home over a shop, another use, or not known — nothing says what it
 *  is and its size does not fit a home. data/areas.json counts them in this order (`labels`). */
export const LABELS = Object.freeze(['home', 'homeTrade', 'other', 'unknown']);
export const labelOf = b => (b.use === 'mixed' || b.use === 'over' ? (b.home > 0 ? 'homeTrade' : 'other') : b.use === 'home' || b.use === 'condo' || b.use === 'flat' ? 'home' : b.why === 'wide' || b.why === 'small' ? 'unknown' : 'other');
/** People of a judged building in its subdistrict's file entry, and what sharing by plain floor area would give it. */
export function peopleOf(judged, sub, rawGfa) {
  return {people: sub.gap || !(sub.weight > 0) ? null : sub.people * judged.weight / sub.weight, byArea: sub.gfa > 0 ? sub.people * rawGfa / sub.gfa : null};
}

/* ---------- a circle on the cells ---------- */
/** People within `radiusM` of [lon, lat], in total and by subdistrict: {people, bySub: Map(code → people)}. A cell counts by quarters:
 *  each quarter whose centre lies in the circle brings a quarter of the cell's people. Against the buildings added one by one round 493
 *  places, half of the 1 km circles are within 0.4 % and nine in ten within 1.2 % (3 km: 0.1 % and 0.3 %). */
export function peopleWithin(lists, [lon, lat], radiusM, grid = CELLS) {
  const ky = 110574, kx = 111320 * Math.cos((lat * Math.PI) / 180), dy = radiusM / ky, dx = radiusM / kx, r2 = radiusM * radiusM;
  const row0 = Math.floor((grid.lat0 - lat - dy) / grid.step), row1 = Math.floor((grid.lat0 - lat + dy) / grid.step), bySub = new Map();
  let people = 0;
  for (const {code, cell, people: p} of lists) {
    // cells are in row order: jump to the first row of the circle
    let lo = 0, hi = cell.length;
    const first = row0 * grid.cols, last = (row1 + 1) * grid.cols;
    while (lo < hi) { const m = (lo + hi) >> 1; if (cell[m] < first) lo = m + 1; else hi = m; }
    let sum = 0;
    for (let i = lo; i < cell.length && cell[i] < last; i++) {
      const row = Math.floor(cell[i] / grid.cols), col = cell[i] - row * grid.cols;
      let quarters = 0;
      for (const fy of [0.25, 0.75]) for (const fx of [0.25, 0.75]) {
        const x = (grid.lon0 + (col + fx) * grid.step - lon) * kx, y = (grid.lat0 - (row + fy) * grid.step - lat) * ky;
        if (x * x + y * y <= r2) quarters++;
      }
      sum += p[i] * quarters / 4;
    }
    if (sum > 0) { bySub.set(code, sum); people += sum; }
  }
  return {people, bySub};
}
