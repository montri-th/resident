/**
 * CityMETER · Resident — the areas of the page: their names, the words of their level and the search (pure).
 *
 * An area is its public path: TH · KKN · KKN/D/4001 · KKN/S/400114 (the address grammar of js/shell/area-path.js).
 * Provinces and districts are named by data/areas.json; subdistricts by data/subdistricts.json, which a province, the
 * search and the nationwide lists read. Bangkok has เขต and แขวง where the other provinces
 * have อำเภอ and ตำบล. A name without an English source stays Thai and is marked as Thai.
 */
import {LANG} from './shell/i18n.js';

/** country · province · district · subdistrict */
export const kindOf = at => (at === 'TH' ? 'country' : at.includes('/S/') ? 'subdistrict' : at.includes('/D/') ? 'district' : 'province');
/** The district of a subdistrict: KKN/S/400114 → KKN/D/4001. */
export const districtOf = at => { const [p, k, code] = at.split('/'); return k === 'S' ? `${p}/D/${code.slice(0, 4)}` : at; };

export const EN = LANG === 'en';
export const L = (th, en) => (EN ? en : th);
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
export const provinceOf = at => at.split('/')[0];
/** The area above: a subdistrict's district, a district's province, a province's country. */
export const parentOf = at => ({subdistrict: districtOf(at), district: provinceOf(at), province: 'TH', country: ''})[kindOf(at)];
export const codeOf = at => at.slice(at.lastIndexOf('/') + 1);

const isBangkok = at => at.startsWith('BKK');
/** The word of an area's level, alone: จังหวัด · อำเภอ/เขต · ตำบล/แขวง. */
export function levelWord(at) {
  const kind = kindOf(at);
  if (kind === 'country') return L('ประเทศ', 'Country');
  if (kind === 'province') return L('จังหวัด', 'Province');
  if (kind === 'district') return L(isBangkok(at) ? 'เขต' : 'อำเภอ', 'District');
  return L(isBangkok(at) ? 'แขวง' : 'ตำบล', 'Subdistrict');
}
/** The word of the areas inside a province at one level: 'district' | 'subdistrict'. */
export const insideWord = (province, level) => (level === 'district' ? L(province === 'BKK' ? 'เขต' : 'อำเภอ', 'districts') : L(province === 'BKK' ? 'แขวง' : 'ตำบล', 'subdistricts'));

const fold = s => String(s || '').toLowerCase().normalize('NFC').replace(/[\s.]+/g, '').replace(/^(จังหวัด|อำเภอ|เขต|ตำบล|แขวง|จ|อ|ต)(?=.{2})/, m => (m.length === 1 ? m : ''));

export function createAreas(names) {
  const provinces = Object.keys(names).filter(id => id !== 'TH' && !id.includes('/'));
  const districts = new Map(provinces.map(p => [p, []])), subsOf = new Map();
  for (const id of Object.keys(names)) if (id.includes('/D/')) { districts.get(provinceOf(id)).push(id); subsOf.set(id, []); }
  const subNames = new Map(), complete = new Set();

  /** The subdistricts of a province: {code: [th, en, …]} (data/subdistricts.json). */
  function addProvince(province, list) {
    if (complete.has(province)) return;
    complete.add(province);
    for (const [key, v] of Object.entries(list)) {
      const id = key.includes('/') ? key : `${province}/S/${key}`;
      if (kindOf(id) !== 'subdistrict') continue;
      subNames.set(id, Array.isArray(v) ? [v[0], v[1] || ''] : [v.th, v.en || '']);
      subsOf.get(districtOf(id))?.push(id);
    }
  }
  const pair = at => subNames.get(at) || names[at] || ['', ''];
  const known = at => Object.hasOwn(names, at) || subNames.has(at);
  /** The bare name in the page's language; `word: true` puts its level before it (after it in English). */
  function name(at, {word = false} = {}) {
    const [th, en] = pair(at), kind = kindOf(at), shown = EN && en ? en : th;
    if (!word || kind === 'country' || kind === 'province') return shown;
    if (!EN) return `${levelWord(at)}${th}`;
    return en ? `${en} ${levelWord(at)}` : `${th} (${levelWord(at)})`;
  }
  const isThaiOnly = at => EN && !pair(at)[1];
  /** The name as HTML: a Thai name on an English page says so to screen readers and is left alone by translators. */
  const html = (at, options) => (isThaiOnly(at) ? `<span lang="th" translate="no">${esc(name(at, options))}</span>` : esc(name(at, options)));

  let index = null, indexed = 0;
  function search(query, limit = 9) {
    const q = fold(query);
    if (!q) return [];
    if (!index || indexed !== subNames.size) {
      indexed = subNames.size;
      index = [...provinces, ...[...districts.values()].flat(), ...subNames.keys()].map(id => { const [th, en] = pair(id); return {id, th: fold(th), en: fold(en), code: codeOf(id)}; });
    }
    const rank = {province: 0, district: 1, subdistrict: 2}, hits = [];
    for (const e of index) {
      const at = Math.min(...[e.th.indexOf(q), e.en.indexOf(q)].map(i => (i < 0 ? Infinity : i)));
      const exact = e.th === q || e.en === q || e.code === q;
      if (exact || Number.isFinite(at)) hits.push([exact ? 0 : at === 0 ? 1 : 2, rank[kindOf(e.id)], e.th.length, e.id]);
    }
    return hits.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || (a[3] < b[3] ? -1 : 1)).slice(0, limit).map(h => h[3]);
  }

  return {provinces, districtsOf: p => districts.get(p) || [], subsOf: d => subsOf.get(d) || [], subsOfProvince: p => (districts.get(p) || []).flatMap(d => subsOf.get(d) || []),
    addProvince, known, name, html, isThaiOnly, search, hasSubdistricts: p => complete.has(p)};
}
