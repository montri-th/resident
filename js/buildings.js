/**
 * CityMETER · Resident — the people of the drawn buildings (pure but for the callbacks js/massing.js gives it).
 *
 * The people belong to CityMETER Building V4. Its tiles (z14, one request per tile of the open subdistrict) are read here
 * once: every building gets its floor area, its record of data/homes when one stands in it, and its people (js/model.js).
 * The map draws OpenStreetMap's building where OSM has one and V4's where it has none (js/massing.js), so each V4 building
 * is then found again among the drawn pieces: the piece drawn from it, the piece that holds it, the piece it holds, or the
 * nearest one within NEAR_M. The pieces of one building (cut by a tile, mapped in parts) share one total.
 */
import {judge, peopleOf, widthOf} from './model.js';
import {areaM2Of, cmHeight, cmKey, layerPolygons, ringInteriorPoint, toGlobal} from './massing.js';
import {metresPerTileUnit, tileToLonLat} from './shell/mvt.js';
import {pointInRing} from './shell/geometry.js';
import {groupPieces, interiorOf} from './shell/building-join.js';

export const NEAR_M = 25;
/** The WGS84 ellipsoid's share of a spherical Mercator area at a latitude (the national run measures the same way). */
export const ellipsoid = lat => { const e2 = 0.00669437999014, s = Math.sin((lat * Math.PI) / 180) ** 2; return (1 - e2) / (1 - e2 * s) ** 2; };
const lengthOf = ring => { let d = 0; for (let i = 1; i < ring.length; i++) d += Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]); return d; };

const CELL = 0.0005;
function gridOf(items, boxOf) {
  const cells = new Map();
  for (const it of items) {
    const [w, s, e, n] = boxOf(it);
    for (let x = Math.floor(w / CELL); x <= Math.floor(e / CELL); x++) for (let y = Math.floor(s / CELL); y <= Math.floor(n / CELL); y++) {
      const k = x * 1e6 + y, c = cells.get(k);
      if (c) c.push(it); else cells.set(k, [it]);
    }
  }
  return {at: (lon, lat) => cells.get(Math.floor(lon / CELL) * 1e6 + Math.floor(lat / CELL)) || [],
    round: (lon, lat, d) => { const out = new Set(); for (let x = Math.floor((lon - d) / CELL); x <= Math.floor((lon + d) / CELL); x++) for (let y = Math.floor((lat - d) / CELL); y <= Math.floor((lat + d) / CELL); y++) for (const it of cells.get(x * 1e6 + y) || []) out.add(it); return out; }};
}
const boxOfRing = ring => { let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity; for (const [x, y] of ring) { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y; } return [w, s, e, n]; };
const holds = (b, p) => pointInRing(p, b.ring) && !b.holes.some(h => pointInRing(p, h));

/**
 * The V4 buildings of the loaded tiles, once each. entries: [{tile, tileUnit, layer}]; subs: Map(tile unit id → the
 * subdistrict's entry of data/homes). → {list, byKey, holds(key), missed: records no building was found for}.
 */
export function readUnits(entries, subs) {
  const byKey = new Map(), list = [], perSub = new Map();
  for (const {tile, tileUnit, layer} of entries) {
    const sub = subs.get(tileUnit);
    if (!sub || !layer?.features?.length) continue;
    const extent = layer.extent || 4096, g = toGlobal(tile, extent), mpu = metresPerTileUnit(tile, extent), lonLat = ([x, y]) => tileToLonLat(x, y, tile, extent);
    const k = ellipsoid(lonLat([extent / 2, extent / 2])[1]);
    for (const {f, polygons} of layerPolygons(layer)) {
      const height = cmHeight(f.properties), floors = Number(f.properties.estimated_floor) || 1;
      for (const poly of polygons) {
        const key = cmKey(height, poly.outer, g);
        if (byKey.has(key)) continue;
        const areaM2 = areaM2Of(poly, mpu * mpu) * k, length = (lengthOf(poly.outer) + poly.holes.reduce((s, h) => s + lengthOf(h), 0)) * mpu * Math.sqrt(k);
        const ring = poly.outer.map(lonLat), b = {key, sub: sub.code, areaM2, widthM: widthOf(areaM2, length), floorsRaw: floors, heightM: height, ring, holes: poly.holes.map(h => h.map(lonLat)), box: boxOfRing(ring), at: lonLat(ringInteriorPoint(poly.outer)), code: -1};
        byKey.set(key, b);
        list.push(b);
        if (!perSub.has(sub)) perSub.set(sub, []);
        perSub.get(sub).push(b);
      }
    }
  }
  let missed = 0, records = 0;
  for (const [sub, buildings] of perSub) {
    const known = sub.records(), grid = gridOf(buildings, b => b.box), [w, s, e, n] = buildings.reduce((a, b) => [Math.min(a[0], b.box[0]), Math.min(a[1], b.box[1]), Math.max(a[2], b.box[2]), Math.max(a[3], b.box[3])], [Infinity, Infinity, -Infinity, -Infinity]);
    for (let i = 0; i < known.n; i++) {
      const p = [known.x[i], known.y[i]];
      if (p[0] < w || p[0] > e || p[1] < s || p[1] > n) continue;
      let best = null;
      for (const b of grid.at(...p)) if ((!best || b.areaM2 < best.areaM2) && holds(b, p)) best = b;
      if (!best) { let d = 4 / 110574; for (const b of grid.round(p[0], p[1], d)) { const q = Math.hypot(b.at[0] - p[0], b.at[1] - p[1]); if (q < d && b.code < 0) { d = q; best = b; } } }
      records++;
      if (best) best.code = known.code[i]; else missed++;
    }
    for (const b of buildings) {
      const j = judge({areaM2: b.areaM2, widthM: b.widthM, floors: b.floorsRaw}, b.code);
      Object.assign(b, j, peopleOf(j, sub, b.areaM2 * Math.max(1, b.floorsRaw)));
    }
  }
  return {list, byKey, holds: key => (byKey.get(key)?.people ?? 0) > 0, missed, records};
}

/** The drawn piece of the building an address names: the one whose inside point is nearest (3 m at most), else the one that holds the point. */
export function pieceAt(of, [lon, lat]) {
  const ky = 110574, kx = 111320 * Math.cos((lat * Math.PI) / 180);
  let best = null, d = 3;
  for (const [id, t] of of) for (const b of t.buildings) { const q = Math.hypot((b.at[0] - lon) * kx, (b.at[1] - lat) * ky); if (q < d) { d = q; best = id; } }
  if (best === null) for (const [id, t] of of) if (t.buildings.some(b => holds(b, [lon, lat]))) return id;
  return best;
}

/**
 * Give the drawn pieces their people. features and footprints are the focus tier's; colours: {people(n), byArea(n)} → HEX.
 * → {of: Map(piece id → {people, byArea, buildings}), placed, lost, people, homes}: `lost` is what no drawn piece stands for.
 */
export function paintPeople(units, features, footprints, colours) {
  const group = groupPieces(footprints), pieces = footprints.map(f => ({id: f.id, key: f.key, ring: f.outer, holes: f.holes || [], box: boxOfRing(f.outer), at: null}));
  const grid = gridOf(pieces, p => p.box), byV4 = new Map(pieces.filter(p => p.key).map(p => [p.key, p])), totals = new Map();
  let lost = 0, placed = 0, homes = 0, byAreaLost = 0;
  for (const b of units.list) {
    let hit = byV4.get(b.key) || null;
    if (!hit) for (const p of grid.at(...b.at)) if (holds(p, b.at)) { hit = p; break; }
    if (!hit) for (const p of grid.round(b.at[0], b.at[1], Math.max(b.box[2] - b.box[0], b.box[3] - b.box[1]) / 2)) if (holds(b, (p.at ||= interiorOf(p.ring)))) { hit = p; break; }
    if (!hit && b.people > 0) {
      const ky = 110574, kx = 111320 * Math.cos((b.at[1] * Math.PI) / 180);
      let d = NEAR_M;
      for (const p of grid.round(b.at[0], b.at[1], NEAR_M / kx)) for (const v of p.ring) { const q = Math.hypot((v[0] - b.at[0]) * kx, (v[1] - b.at[1]) * ky); if (q < d) { d = q; hit = p; } }
    }
    if (!hit) { lost += b.people || 0; byAreaLost += b.byArea || 0; continue; }
    const g = group.get(hit.id);
    if (!totals.has(g)) totals.set(g, {people: 0, byArea: 0, buildings: []});
    const t = totals.get(g);
    t.people += b.people || 0; t.byArea += b.byArea || 0; t.buildings.push(b);
    placed += b.people || 0;
    if (b.people > 0) homes++;
  }
  const of = new Map();
  for (const [id, g] of group) if (totals.has(g)) of.set(id, totals.get(g));
  for (const f of features) {
    const t = of.get(f.id);
    if (!t) continue;
    if (t.people > 0) f.properties.ca = colours.people(t.people);
    if (t.byArea > 0) f.properties.cb = colours.byArea(t.byArea);
  }
  return {of, placed, lost, byAreaLost, people: placed + lost, homes, pieces: footprints.length, group};
}
