/**
 * CityMETER · Resident — this demo's navigation on the shared header code: the titles of its controls and its pictogram
 * subset. The nav-7 glyphs and the help dialog are js/shell/navigation.js, the dataset picker js/shell/header.js
 * (citymeter-shell: edit those in every repository at once, js/shell/manifest.json).
 */
import {installNavigation} from './shell/navigation.js';
import {installHeader} from './shell/header.js';
import {L} from './areas.js';

/** The family's pictogram subset, byte for byte (Material Symbols Rounded, Apache-2.0); a glyph is decorative beside its words. */
export const PICTOGRAM_CONTRACT = Object.freeze({
  family: 'LDS Material Symbols Rounded Pictogram', file: 'assets/icons/material-pictogram-300.woff2', manifest: 'assets/icons/material-pictogram-300.json',
  glyphs: Object.freeze({area: '\uE55B', ai: '\uE65F', maps: '\uE0C8'}),
  fallback: 'Text labels carry the meaning; pictograms stay hidden until the font has loaded.',
});
const TITLES = {
  'fit-map': L('ปรับแผนที่ให้เห็นพื้นที่ที่เปิดอยู่ทั้งหมด', 'Fit the map to the open area'),
  'country-map': L('ดูทั้งประเทศรายจังหวัด', 'See the whole country by province'),
  'toggle-3d': L('ดูอาคารแบบ 3 มิติ / มองจากด้านบน', 'See the buildings in 3D / from above'),
  'count-circle': L('กดแล้วเลือกจุดบนแผนที่ เพื่อนับคนในรัศมี 500 ม. ถึง 5 กม.', 'Press, then choose a point on the map to count the people within 500 m to 5 km'),
  'mobile-panel': L('เปิดแผงข้อมูล', 'Open the panel'), 'close-mobile-panel': L('กลับไปแผนที่', 'Back to the map'), 'sheet-back': L('กลับไปหน้าก่อน', 'Back'),
  'open-help': L('เปิดวิธีใช้', 'Open the help'), 'open-help-sheet': L('เปิดวิธีใช้', 'Open the help'),
  'open-table': L('เปิดตารางของสิ่งที่แผนที่แสดง', 'Open the table of what the map shows'), 'toggle-table': L('ปิดตารางและกลับไปแผนที่', 'Close the table'),
  'toggle-insights': L('เปิดหรือย่อถาดใต้แผนที่', 'Open or fold the tray under the map'),
  search: L('ค้นหาจังหวัด อำเภอ เขต ตำบล หรือแขวง', 'Search provinces, districts and subdistricts'),
  'prev-page': L('ดูหน้าก่อนหน้าของตาราง', 'Previous page of the table'), 'next-page': L('ดูหน้าถัดไปของตาราง', 'Next page of the table'),
};

if (typeof document !== 'undefined') {
  installNavigation({titles: TITLES, pictogramProbe: PICTOGRAM_CONTRACT.glyphs.area});
  installHeader();
}
