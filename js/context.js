/**
 * CityMETER · Resident — what the page shows for one state (pure): the object js/panel.js, js/tray.js and the map read, so every
 * part of the page says the same thing. js/app.js holds the state and loads the files; the tests build the same object.
 */
import {districtOf, kindOf, provinceOf} from './areas.js';

/** One row of data/areas.json or data/subdistricts.json as an object. */
export function record(columns, values) {
  if (!values) return null;
  const r = Object.fromEntries(columns.map((c, i) => [c, values[i]]));
  return {...r, notHomes: r.out.reduce((a, b) => a + b, 0), byAreaOut: r.outByArea.reduce((a, b) => a + b, 0), perHome: r.homes > 0 ? (r.people - (r.gap || 0)) / r.homes : null, density: r.livedKm2 > 0 ? r.people / r.livedKm2 : null};
}
export function createFigures({areas, subdistricts = null}) {
  const cache = new Map(), subs = subdistricts && {columns: subdistricts.columns.slice(3), rows: subdistricts.rows};
  return at => {
    if (cache.has(at)) return cache.get(at);
    const sub = kindOf(at) === 'subdistrict', values = sub ? subs?.rows[at.slice(-6)]?.slice(3) : areas.areas[at], r = values ? record(sub ? subs.columns : areas.columns, values) : null;
    if (r) cache.set(at, r);
    return r;
  };
}
/** The areas the map draws: provinces, a province's districts or subdistricts (`by`), or a district's subdistricts. */
export const mapLevelOf = ({at, by}) => ({country: 'province', province: by, district: 'subdistrict', subdistrict: 'subdistrict'})[kindOf(at)];
export function mapAreasOf({at, by, areas, subsReady}) {
  const kind = kindOf(at);
  if (kind === 'country') return areas.provinces;
  if (kind === 'province' && by === 'district') return areas.districtsOf(at);
  if (!subsReady) return [];
  return kind === 'province' ? areas.subsOfProvince(at) : areas.subsOf(kind === 'district' ? at : districtOf(at));
}

/** state: {at, show, how, by, areas, figures, method, subsReady, pin, radius, circle, scene, picked, tab, tableOpen}. */
export function contextOf(state) {
  const {at, figures, method} = state, kind = kindOf(at), code = provinceOf(at), level = mapLevelOf(state), inside = mapAreasOf(state), test = method.test;
  return {
    ...state, kind, code, figure: figures(at), country: figures('TH'), province: kind === 'country' ? null : figures(code), level, inside,
    children: kind === 'subdistrict' ? [] : inside, mapAt: kind === 'subdistrict' ? districtOf(at) : at,
    /** Share of people put in the wrong subdistrict when only district totals are known: plain floor area, this method. */
    miss: {country: [test.all.area.misplaced, test.all.homes.misplaced], province: kind === 'country' ? null : test.provinces[code] ?? null},
    gap: kind === 'subdistrict' ? method.gaps[at.slice(-6)] ?? null : null,
  };
}
/** People of a circle by age, from the register's ages of each subdistrict it takes people from. */
export function agesOf(bySub, figureOf) {
  const out = [0, 0, 0];
  for (const [code, people] of bySub) {
    const a = figureOf(code)?.ages, total = a ? a[0] + a[1] + a[2] : 0;
    if (total > 0) a.forEach((v, i) => { out[i] += people * v / total; });
  }
  return out;
}
