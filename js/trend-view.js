/**
 * CityMETER · Resident — the registered people of the open area month by month since January 2013, from the packs of
 * Administrative Area (citymeter-trend-pack/1), drawn by the family's trend module js/shell/trend.js. A pack holds the
 * country, one province and its districts, so a subdistrict reads its district and the fold says so.
 */
import {districtOf, EN, esc, kindOf, L, provinceOf} from './areas.js';
import {panelHtml, TREND_PACK_SCHEMA, TREND_SCHEMA, trendFromPack} from './shell/trend.js';

const CONTEXT_BASE = '../administrativearea/data/trend/population-pack/';
export const contextFile = at => `${CONTEXT_BASE}${provinceOf(at)}.json`;
export const trendAt = at => (kindOf(at) === 'subdistrict' ? districtOf(at) : at);
/** The series of registered people in a pack, or null when the file is not what the module reads. */
export function registerDoc(pack) {
  const doc = pack?.schema === TREND_PACK_SCHEMA ? trendFromPack(pack, 'population') : null;
  return doc?.schema === TREND_SCHEMA && doc.measure?.id === 'population' ? doc : null;
}
/** The fold of the panel. c.trend = {open, chip, code, doc, failed}: js/app.js reads the pack when the fold opens. */
export function trendFold(c) {
  const t = c.trend ?? {}, at = trendAt(c.at), name = id => c.areas.name(id), ready = t.doc && t.code === c.code;
  let body = '';
  if (t.open) {
    if (ready && t.doc.areas[at]) body = panelHtml(t.doc, at, {chip: t.chip, lang: EN ? 'en' : 'th', nameOf: name});
    else body = `<p class="hint">${t.failed || ready ? L('เปิดข้อมูลรายเดือนของที่นี่ไม่ได้', 'The monthly figures of this area could not be opened') : L('กำลังโหลด…', 'Loading…')}</p>`;
  }
  const more = `../population/?at=${encodeURIComponent(c.at).replace(/%2F/g, '/')}${EN ? '&amp;lang=en' : ''}`;
  return `<details class="fold trend-fold" data-fold="trend"${t.open ? ' open' : ''}><summary id="trend-summary">${L('คนในทะเบียนที่นี่เพิ่มหรือลด', 'Are registered people here rising or falling?')}</summary>${body ? `<div class="trend-body">${at === c.at ? '' : `<p class="hint">${L(`รายเดือนมีถึงระดับ${c.code === 'BKK' ? 'เขต' : 'อำเภอ'} ที่แสดงคือ ${esc(c.areas.name(at, {word: true}))}`, `Monthly figures go down to the district; this is ${esc(c.areas.name(at, {word: true}))}`)}</p>`}${body}<p class="section-actions"><a class="link-button" href="${more}">${L('ดูทุกช่วงวัยและประมาณการถึง ธ.ค. 2573 ใน Population', 'Every age and the projection to Dec 2030, in Population')}</a></p></div>` : ''}</details>`;
}
