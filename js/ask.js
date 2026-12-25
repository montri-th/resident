/**
 * CityMETER · Resident — the next question at each level, answered outside the page (the family's action bar).
 *
 * The page says where registered people live; it does not say who lives there unregistered or what is being built. “ถาม Google AI” opens Google Search with a
 * question written for the area on view and Google answers at the top of its results; Google Maps finds the area. Never a
 * link straight into AI Mode (Google stops one that comes from another site). Pure: labels and https URLs from public
 * area names only.
 */
import {EN, esc} from './areas.js';

const enc = encodeURIComponent, clean = s => String(s ?? '').replace(/\s+/g, ' ').trim();
export const googleAskURL = q => `https://www.google.com/search?q=${enc(q)}`;
export const mapsSearchURL = q => `https://www.google.com/maps/search/?api=1&query=${enc(q)}`;
/** ctx: {kind, place, province} → [{id, label, href}]. */
export function contextActions({kind, place = '', province = ''} = {}, english = EN) {
  const out = [], where = clean(kind === 'country' ? '' : kind === 'province' ? (english ? province : `จังหวัด${province}`) : english ? `${place}, ${province}` : `${place} ${province}`);
  if (kind !== 'country' && !where) return out;
  out.push({id: 'ai', label: english ? 'Ask Google AI' : 'ถาม Google AI', href: googleAskURL(english ? `Where do people live in ${where ? `${where}, ` : ''}Thailand, which new housing is being built there, and how many people live there without being registered?`
    : `คนใน${where || 'ประเทศไทย'}อยู่กันหนาแน่นตรงไหน มีโครงการที่อยู่อาศัยใหม่อะไรบ้าง และมีคนอยู่จริงมากกว่าในทะเบียนแค่ไหน`)});
  if (kind !== 'country') out.push({id: 'maps', label: 'Google Maps', href: mapsSearchURL(where)});
  return out;
}
/** The action bar (a pictogram and a short label each). */
export function actionBar(ctx) {
  const list = contextActions(ctx);
  return list.length ? `<div class="ask-bar" role="group" aria-label="${EN ? 'Carry on in Google' : 'ค้นต่อใน Google'}">${list.map(a => `<a class="ask-link ask-${a.id}" href="${esc(a.href)}" target="_blank" rel="noopener noreferrer"><i class="pictogram pic-${a.id === 'ai' ? 'ai' : 'maps'}" aria-hidden="true"></i><span>${esc(a.label)}</span></a>`).join('')}</div>` : '';
}
