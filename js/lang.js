/**
 * CityMETER · Resident · page language (citymeter-shell, js/shell/i18n.js). js/app.js imports this module first, so an
 * English page is translated before anything renders. The fixed words of the page are in js/lang-en.js; sentences built from
 * data are written in English where they are built (js/areas.js L). Names come from the data's own English and are never
 * translated here; a subdistrict without an English name stays Thai and is marked lang="th".
 */
import {LANG, keepThai, registerDictionary, registerNames, startTranslation} from './shell/i18n.js';
import RESIDENT_EN from './lang-en.js';

if (LANG === 'en') {
  registerDictionary(RESIDENT_EN);
  startTranslation();
}

/** Register the names of areas: {id: {th, en}} (data/areas.json, data/subdistricts.json). */
export function registerAreaNames(list) {
  if (LANG !== 'en') return;
  const pairs = [], thai = [];
  for (const [id, {th, en}] of Object.entries(list)) {
    if (!th) continue;
    if (!en) { thai.push(th); continue; }
    pairs.push([th, en]);
    if (id.includes('/D/')) pairs.push([`${id.startsWith('BKK') ? 'เขต' : 'อำเภอ'}${th}`, `${en} District`]);
    if (id.includes('/S/')) pairs.push([`${id.startsWith('BKK') ? 'แขวง' : 'ตำบล'}${th}`, `${en} Subdistrict`]);
  }
  registerNames(pairs);
  keepThai(thai);
}
