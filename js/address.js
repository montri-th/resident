/**
 * CityMETER · Resident — what the address holds (pure): the production grammar of js/shell/url.js, plus this page's own words.
 *
 *   at    the area: none = Thailand · KKN · KKN/D/4001 · KKN/S/400114
 *   show  perhome = people per home on the map (none = where the people are)
 *   how   area = buildings coloured by plain floor area (none = this method)
 *   by    S = the subdistricts of a province on the map (none = its districts)
 *   pin, r   a point “lat,lon” and the radius round it in metres
 *   building the building open in a subdistrict, by a point inside it: e=building:13.72519,100.52931
 *   open  the tray's view · v3d=0 a subdistrict without 3D · view=table
 */
import {kindOf, provinceOf} from './areas.js';

export const TABS = Object.freeze(['areas', 'uses', 'method']);
export const RADII = Object.freeze([500, 1000, 3000, 5000]);
/** Options of the shared codec: `provinceOfDistrict` knows the province of a four-digit district. */
export const codecOptions = provinceOfDistrict => ({
  dataset: '', levels: ['P', 'D', 'S'], place: {province: 'province', D: 'district', S: 'sub'}, items: {building: 'building'}, provinceOf: code => provinceOfDistrict(String(code).slice(0, 4)) || '',
});

const latLon = p => `${p[1].toFixed(5)},${p[0].toFixed(5)}`;
/** “lat,lon” in Thailand → [lon, lat]; anything else → null. */
const pointOf = v => { const [lat, lon] = (v || '').split(',').map(Number); return lat > 5 && lat < 21 && lon > 97 && lon < 106 ? [lon, lat] : null; };

export function writeAddress({at, show, how, by, pin, radius, building = null, tray, tab, view3d, tableOpen}) {
  const p = new URLSearchParams(), kind = kindOf(at);
  if (at !== 'TH') p.set('province', provinceOf(at));
  if (kind === 'district') p.set('district', at.slice(-4));
  if (kind === 'subdistrict') p.set('sub', at.slice(-6));
  if (kind === 'subdistrict' && building) p.set('building', latLon(building));
  if (show === 'perhome') p.set('show', show);
  if (how === 'area') p.set('how', how);
  if (by === 'subdistrict') p.set('by', 'S');
  if (pin) { p.set('pin', latLon(pin)); p.set('r', String(radius)); }
  if (tray) p.set('open', tab);
  if (!view3d) p.set('view3d', '0');
  if (tableOpen) p.set('view', 'table');
  return p;
}

/** The part of the page's state an address sets; anything it does not know is the default. */
export function readAddress(own, {provinces, provinceOfDistrict}) {
  const province = own.get('province'), district = own.get('district'), sub = own.get('sub'), code = (sub || district) && provinceOfDistrict((sub || district).slice(0, 4));
  const radius = Number(own.get('r'));
  return {
    at: sub && code ? `${code}/S/${sub}` : district && code ? `${code}/D/${district}` : provinces.includes(province) ? province : 'TH',
    show: own.get('show') === 'perhome' ? 'perhome' : 'cells',
    how: own.get('how') === 'area' ? 'area' : 'homes',
    by: own.get('by') === 'S' ? 'subdistrict' : 'district',
    pin: pointOf(own.get('pin')),
    building: sub && code ? pointOf(own.get('building')) : null,
    radius: RADII.includes(radius) ? radius : 1000,
    view3d: own.get('view3d') !== '0',
    tableOpen: own.get('view') === 'table',
    tab: TABS.includes(own.get('open')) ? own.get('open') : null,
  };
}
