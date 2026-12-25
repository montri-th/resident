// CityMETER · Resident, the point pack: registered people inside a circle, with their ages and what changed in five years.
// No dependencies; the same file runs in a Worker and in Node. A circle of 5 km or less reads at most four files.
const LAT0 = 21, LON0 = 97, PER_DEGREE = 1200, TILE = 120;      // cells of 3 arc seconds, row 0 at 21°N, column 0 at 97°E
const METRES_LAT = 110574, METRES_LON = 111320;                  // the constants of the Resident page, so both give one figure
export const MAX_RADIUS_M = 5000;

const span = ({lat, lon, radiusM}) => {
  if (!(radiusM > 0 && radiusM <= MAX_RADIUS_M) || !Number.isFinite(lat) || !Number.isFinite(lon)) throw new RangeError('a point and a radius of 5,000 m or less');
  const dy = radiusM / METRES_LAT, dx = radiusM / (METRES_LON * Math.cos((lat * Math.PI) / 180));
  return [LAT0 - lat - dy, LAT0 - lat + dy, lon - LON0 - dx, lon - LON0 + dx].map(v => Math.floor(v * PER_DEGREE));
};

/** Names of the files a circle touches. `known` holds every degree square of the pack; nobody lives in a square outside it. */
export function filesFor(circle, known) {
  const [r0, r1, c0, c1] = span(circle), out = [];
  for (let y = Math.floor(r0 / PER_DEGREE); y <= Math.floor(r1 / PER_DEGREE); y++) {
    for (let x = Math.floor(c0 / PER_DEGREE); x <= Math.floor(c1 / PER_DEGREE); x++) {
      const name = `N${String(LAT0 - 1 - y).padStart(2, '0')}E${String(LON0 + x).padStart(3, '0')}`;
      if (known.has(name)) out.push(name);
    }
  }
  return out;
}

/** People in the circle. `buffers`: the bytes (Uint8Array) of every file named by filesFor, in any order. */
export function within(circle, buffers) {
  const [r0, r1, c0, c1] = span(circle), {lat, lon, radiusM} = circle;
  const kx = METRES_LON * Math.cos((lat * Math.PI) / 180), limit = radiusM * radiusM, subs = new Map();
  for (const bytes of buffers) {
    if (String.fromCharCode(...bytes.subarray(0, 4)) !== 'RSP1') throw new Error('not a file of the point pack');
    let i = 4;
    const next = () => { let v = 0, m = 1, x; do { x = bytes[i++]; v += (x & 127) * m; m *= 128; } while (x > 127); return v; };
    const table = Array.from({length: next()}, () => Array.from({length: 26}, next));
    const blocks = Array.from({length: next()}, () => [next(), next(), next()]);
    let at = i;
    for (const [ty, tx, size] of blocks) {
      const end = at + size, top = ty * TILE, left = tx * TILE;
      if (top <= r1 && top + TILE > r0 && left <= c1 && left + TILE > c0) {
        i = at;
        for (let groups = next(); groups > 0; groups--) {
          const row = table[next()];
          let k = 0, people = 0;
          for (let cells = next(); cells > 0; cells--) {
            k += next();
            const tenths = next(), y = top + Math.floor(k / TILE), x = left + (k % TILE);
            if (y < r0 || y > r1 || x < c0 || x > c1) continue;
            let quarters = 0;                                     // a quarter of a cell is in when its centre is
            for (const fy of [0.25, 0.75]) for (const fx of [0.25, 0.75]) {
              const dx = (LON0 + (x + fx) / PER_DEGREE - lon) * kx, dy = (LAT0 - (y + fy) / PER_DEGREE - lat) * METRES_LAT;
              if (dx * dx + dy * dy <= limit) quarters++;
            }
            people += tenths * quarters;
          }
          if (people > 0) subs.set(row[0], {row, people: (subs.get(row[0])?.people ?? 0) + people / 40});
        }
        if (i !== end) throw new Error('a damaged block');
      }
      at = end;
    }
  }
  return summary(subs);
}

// people of a subdistrict inside the circle carry the ages and the five-year change of their subdistrict
function summary(subs) {
  const bands = new Array(21).fill(0), parts = [];
  let people = 0, evenly = 0, before = 0;
  for (const [code, {people: n, row}] of subs) {
    const [, total, ago, even] = row, ages = row.slice(4, 25), known = ages.reduce((a, b) => a + b, 0);
    people += n;
    before += n * ago / total;
    if (even) evenly += n;
    if (known) ages.forEach((a, k) => { bands[k] += n * a / known; });
    parts.push({code: String(code).padStart(6, '0'), people: n});
  }
  const aged = bands.reduce((a, b) => a + b, 0), share = (a, b) => bands.slice(a, b).reduce((x, y) => x + y, 0) / aged;
  return {
    people, spreadEvenly: evenly, people5yAgo: before,
    ages: aged ? [share(0, 3), share(3, 12), share(12, 21)] : null,   // 0–14 · 15–59 · 60 or more
    bands: aged ? bands.map(b => b / aged) : null,                     // 0–4 · 5–9 · … · 100 or more
    subdistricts: parts.sort((a, b) => b.people - a.people || (a.code < b.code ? -1 : 1)),   // weights for the server; an answer never shows them
  };
}

/** What an answer may say: rounded, no finer than the method allows. */
export function sayPeople(n) {
  if (n === 0) return 'ไม่พบบ้านในวงนี้';
  if (n < 10) return 'น้อยกว่า 10 คน';
  const step = n < 100 ? 10 : n < 1000 ? 50 : n < 10000 ? 100 : n < 100000 ? 500 : 1000;
  return `ราว ${(Math.round(n / step) * step).toLocaleString('en-US')} คน`;
}
