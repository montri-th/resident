/**
 * CityMETER · Resident — the words and number forms every part of the page shares (pure).
 *
 * «คน» is a person with a name in the house register. A figure of the model (one building, a circle, a cell) says «ราว»; the
 * register's own totals do not. A building the model counts is «บ้าน» in the page's short words: a building that should be a
 * home, a condominium block included.
 */
import {EN, L} from './areas.js';

export const num = v => (v === null || v === undefined || Number.isNaN(v) ? '–' : Math.round(v).toLocaleString('en-US'));
export const dec = (v, d = 1) => (v === null || v === undefined || !Number.isFinite(v) ? '–' : v.toLocaleString('en-US', {minimumFractionDigits: d, maximumFractionDigits: d}));
/** Modelled people, rounded to what the model can carry: 17,899 → 17,900 · 221,381 → 221,000 · 34 → 34. */
export function about(v) {
  if (!(v > 0)) return 0;
  const digits = v < 100 ? 0 : 10 ** (Math.floor(Math.log10(v)) - 2);
  return digits ? Math.round(v / digits) * digits : Math.round(v);
}
/** 65.6 ล้านคน · 1.76 ล้านคน · 413,326 คน */
export function bigPeople(v) {
  const unit = L(' คน', ' people');
  return v >= 1e6 ? `${dec(v / 1e6, v >= 1e7 ? 1 : 2)} ${EN ? 'million people' : 'ล้านคน'}` : `${num(v)}${unit}`;
}
/** 2.6 ล้านหลัง · 130,485 หลัง */
export const bigBuildings = v => (v >= 1e6 ? `${dec(v / 1e6, 1)} ${L('ล้านหลัง', 'million buildings')}` : `${num(v)} ${L('หลัง', 'buildings')}`);
export const percent = (v, d = 1) => (Number.isFinite(v) ? `${dec(v, v > 0 && v < 1 ? 2 : d)}%` : '–');
export const km2 = v => (v >= 100 ? num(v) : dec(v, v >= 10 ? 1 : 2));

/** The six reasons a building is not counted as a home (data/areas.json `out`, in this order). */
export const OUT_GROUPS = Object.freeze([
  {id: 'trade', th: 'ร้านค้า สำนักงาน ที่พัก แหล่งพักผ่อน', en: 'Shops, offices, lodging, leisure'},
  {id: 'factory', th: 'โรงงาน โกดัง และอาคารเกษตร', en: 'Factories, warehouses, farm buildings'},
  {id: 'public', th: 'ราชการ โรงเรียน โรงพยาบาล ขนส่ง', en: 'Government, schools, hospitals, transport'},
  {id: 'worship', th: 'วัดและศาสนสถาน', en: 'Temples and places of worship'},
  {id: 'wide', th: 'อาคารกว้างตั้งแต่ 22 ม. ที่ไม่มีหลักฐานว่าเป็นบ้าน', en: 'Buildings 22 m wide or more, nothing says home'},
  {id: 'small', th: 'อาคารเล็กกว่า 20 ตร.ม.', en: 'Buildings under 20 m²'},
]);
/** The four labels of a building (js/model.js LABELS, data/areas.json `labels`, in this order). */
export const LABEL_WORDS = Object.freeze([
  {id: 'u-home', label: 'home', th: 'บ้าน ไม่พบการใช้อื่น', en: 'Homes, no other use found'},
  {id: 'u-homeTrade', label: 'homeTrade', th: 'บ้านที่มีร้านชั้นล่าง', en: 'Homes over a shop'},
  {id: 'u-other', label: 'other', th: 'ใช้ทำอย่างอื่น', en: 'Other uses'},
  {id: 'u-unknown', label: 'unknown', th: 'ยังไม่รู้การใช้', en: 'Use not known'},
]);
/** The group a use belongs to: js/app.js outlines the buildings of a pressed bar with it. */
export const GROUP_OF = Object.freeze({shop: 'trade', office: 'trade', stay: 'trade', leisure: 'trade', factory: 'factory', farm: 'factory', government: 'public', health: 'public', school: 'public', transport: 'public', worship: 'worship', wide: 'wide', small: 'small'});
/** What one building is, in words. */
export const USE_WORDS = Object.freeze({
  home: ['บ้าน', 'Home'], block: ['อาคารพักอาศัย', 'Residential building'], condo: ['คอนโดมิเนียม', 'Condominium'], flat: ['อพาร์ตเมนต์หรือหอพัก', 'Apartments or dormitory'], mixed: ['บ้านที่มีร้านค้าชั้นล่าง', 'Home over a shop'], over: ['อพาร์ตเมนต์หรือหอพักที่มีร้านชั้นล่าง', 'Flats over shops'],
  shop: ['ร้านค้าหรือศูนย์การค้า', 'Shop or mall'], office: ['สำนักงาน', 'Office'], stay: ['โรงแรมหรือที่พัก', 'Hotel or lodging'], factory: ['โรงงานหรือโกดัง', 'Factory or warehouse'], government: ['สถานที่ราชการ', 'Government'],
  health: ['โรงพยาบาลหรือคลินิก', 'Hospital or clinic'], school: ['สถานศึกษา', 'School or university'], worship: ['ศาสนสถาน', 'Place of worship'], transport: ['สถานีหรืออาคารจอดรถ', 'Station or parking'], leisure: ['สถานที่พักผ่อนหรือกีฬา', 'Leisure or sport'],
  farm: ['อาคารเกษตร', 'Farm building'], wide: ['อาคารใหญ่ที่ไม่มีหลักฐานว่าเป็นบ้าน', 'Large building, nothing says home'], small: ['อาคารเล็กกว่า 20 ตร.ม.', 'Under 20 m²'],
});
/** Where that comes from. */
export const WHY_WORDS = Object.freeze({
  none: ['ขนาดเข้าเกณฑ์บ้าน และไม่พบหลักฐานว่าใช้ทำอย่างอื่น', 'Its size fits a home and nothing says another use'], condo: ['จับคู่กับรายชื่ออาคารชุด', 'Matched with the condominium list'],
  osm: ['OpenStreetMap ระบุประเภทอาคาร', 'OpenStreetMap says what the building is'], place: ['มีสถานที่ในชุดข้อมูล CityMETER หรือ OpenStreetMap ตั้งอยู่', 'A place of a CityMETER dataset or OpenStreetMap stands here'],
  land: ['อยู่ในขอบเขตที่ดินประเภทนั้น (OpenStreetMap)', 'Stands in land of that use (OpenStreetMap)'], ring: ['อยู่ติดสถานที่ประเภทนั้นที่ยังไม่มีใครวาดขอบเขต', 'Right beside such a place whose outline nobody has mapped'],
  wide: ['กว้างตั้งแต่ 22 ม. ขึ้นไป', '22 m wide or more'], small: ['พื้นที่ฐานเล็กกว่า 20 ตร.ม.', 'Footprint under 20 m²'], shop: ['มีร้านในชุดข้อมูล CityMETER', 'Holds shops of CityMETER datasets'],
});
/** The use of a judged building in words: a home of five floors or more is a residential building. */
export const useOf = b => (b.use === 'home' && b.floors >= 5 ? 'block' : b.use);
export const word = pair => (pair ? L(pair[0], pair[1]) : '');
/** The part of a building that speaks for it: its largest by floor area. */
export const mainPart = buildings => [...buildings].sort((a, b) => b.gfa - a.gfa)[0];
export const MONTH = L('พ.ย. 2569', 'Nov 2026');
