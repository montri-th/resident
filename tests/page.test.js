// What the page says in Thai, and that one release is one release (tests/page-en.test.js holds the English).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync} from 'node:fs';
import {agesOf, contextOf} from '../js/context.js';
import {judge} from '../js/model.js';
import {renderPanel, shortFinding} from '../js/panel.js';
import {DENSITY, COUNTRY_DENSITY, PEOPLE, PER_HOME, rampLegendHTML} from '../js/scales.js';
import {tableHeads, tableRows, trayView} from '../js/tray.js';
import {buildState, plain, read, text} from './helpers.js';

const state = await buildState(), at = (place, more = {}) => contextOf({...state, at: place, ...more}), panel = (place, more) => plain(renderPanel(at(place, more))), tray = (place, tab, more) => plain(trayView(at(place, more), tab).html);
const root = new URL('../', import.meta.url);

test('the panel opens with the finding of its level', () => {
  assert.match(panel('TH'), /1\.3% ของประเทศ มีคนอยู่ถึงครึ่งหนึ่งของทั้งหมด คนในทะเบียน 65\.6 ล้านคน ครึ่งหนึ่งอยู่บนพื้นที่เพียง 6,546 จาก 515,416 ตร\.กม\./);
  assert.match(panel('KKN/S/400114'), /ตำบล · อำเภอเมืองขอนแก่น ตำบลศิลา คนในทะเบียนบ้าน พ\.ย\. 2569 56,055 คน ในบ้านราว 17,900 หลัง/);
  assert.equal(shortFinding(at('TH')), 'ครึ่งหนึ่งของคนในทะเบียนอยู่บนพื้นที่ 1.3% ของประเทศ');
  assert.match(panel('KKN'), /ที่มา Resident · ทะเบียนราษฎร กรมการปกครอง ผ่าน CityMETER ณ พ\.ย\. 2569 · อาคาร Building V4 อ่าน 25 ธ\.ค\. 2569 .* ขอบเขต ขอนแก่น \(CityMETER\)/);
});

test('wherever the test is explained, the page first says that it uses the subdistrict totals', () => {
  for (const place of ['TH', 'KKN', 'KKN/S/400114']) assert.match(panel(place), /ตัวเลขบนหน้านี้ใช้ยอดจริงของแต่ละตำบล ส่วนตอนทดสอบซ่อนยอดตำบลไว้ ให้ทายจากยอดอำเภอ/);
  assert.match(tray('KKN', 'method'), /1 เริ่มจากยอดของตำบล .* คนของตำบลหนึ่งจึงแบ่งลงบ้านในตำบลนั้นเท่านั้น รวมกลับแล้วเท่ายอดทะเบียนพอดี/);
  assert.match(tray('KKN', 'method'), /ตอนทดสอบซ่อนยอดตำบลไว้ ให้ทายจากยอดอำเภอ แล้วเทียบกับยอดจริงของ 7,429 ตำบล/);
  assert.match(panel('NPM'), /จังหวัดนี้ยังไม่ดีกว่าวิธีเดิม/);
});

test('a subdistrict without usable buildings shows its people and no figure for homes', () => {
  const few = panel('NPM/S/480101'), none = panel('PTN/S/940407');
  assert.match(few, /12,790 คนในทะเบียน แต่ยังลงรายอาคารไม่ได้ Building V4 มีอาคารที่นี่ 34 หลัง/);
  assert.match(none, /1,733 คนในทะเบียน แต่ยังลงรายอาคารไม่ได้ Building V4 ยังไม่มีข้อมูลอาคารของที่นี่/);
  for (const words of [few, none]) assert.match(words, /อาคารที่นับเป็นบ้าน – ข้อมูลอาคารไม่พอ คนต่อบ้านหนึ่งหลัง – .* พื้นที่ที่มีคนอยู่ – ข้อมูลอาคารไม่พอ/);
  assert.match(tray('PTN/S/940407', 'uses'), /จึงยังบอกไม่ได้ว่าอาคารที่นี่ใช้ทำอะไร/);
  assert.ok(!/ 0 หลัง/.test(few + none));
});

test('a building says its people, what it is and why; one that is no home says so', () => {
  const b = (box, code) => ({...judge(box, code)}), card = (buildings, people, byArea) => panel('BKK/S/100402', {picked: {people, byArea, buildings}});
  assert.match(card([b({areaM2: 200, widthM: 10, floors: 2}, -1)], 3.2, 2.1), /อาคารที่เลือก ราว 3 คน บ้าน ราว 2 ชั้น พื้นที่ใช้สอยราว 400 ตร\.ม\. เหตุผล ขนาดเข้าเกณฑ์บ้าน/);
  assert.match(card([b({areaM2: 4200, widthM: 45, floors: 111}, 1)], 706, 563), /ราว 706 คน คอนโดมิเนียม ราว 79 ชั้น พื้นที่ใช้สอยราว 140,000 ตร\.ม\./);
  assert.match(card([b({areaM2: 2000, widthM: 40, floors: 3}, -1)], 0, 12), /ไม่นับเป็นบ้าน อาคารใหญ่ที่ไม่มีหลักฐานว่าเป็นบ้าน .* กว้างตั้งแต่ 22 ม\. ขึ้นไป ถ้าแบ่งตามพื้นที่อาคารทุกหลัง จะได้ราว 12 คน/);
});

test('a circle says about, the ages, where, and that it is not customers', () => {
  const bySub = new Map([['400114', 9000], ['400101', 500]]), ages = agesOf(bySub, code => state.figures(`KKN/S/${code}`));
  assert.ok(Math.abs(ages.reduce((a, b) => a + b, 0) - 9500) < 1e-6);
  const words = panel('KKN', {pin: [102.83, 16.47], circle: {people: 9500, ages, subs: [['KKN/S/400114', 9000], ['KKN/S/400101', 500]], gap: false}});
  assert.match(words, /คนในรัศมี 1 กม\. จากจุดที่เลือก ราว 9,500 คนที่มีชื่อในทะเบียนบ้าน เด็ก 0–14 ปี ราว [\d,]+ · 15–59 ปี ราว [\d,]+ · 60 ปีขึ้นไป ราว [\d,]+/);
  assert.match(text('index.html'), /รัศมีเป็นระยะเส้นตรง ไม่ใช่ระยะเดิน/, 'the limits are in the help, not on the card');
});

test('every bar of the panel opens the areas it stands for, and each opens its area', () => {
  const html = renderPanel(at('TH', {pressed: 'factory'})), provinces = [...html.matchAll(/class="behind-row" data-action="open" data-id="([^"]+)"/g)].map(m => m[1]);
  assert.equal((html.match(/class="bar-row" data-action="behind"/g) || []).length, 12);         // four labels, six other uses, two ways of sharing
  assert.equal(provinces.length, 5);
  const share = id => state.figures(id).outByArea[1];
  assert.ok(provinces.every((id, i) => state.areas.provinces.includes(id) && (!i || share(provinces[i - 1]) >= share(id))));
  assert.match(html, /aria-expanded="true"/);
  assert.match(plain(renderPanel(at('KKN', {pressed: 'miss-homes'}))), /จังหวัดที่ผิดมากที่สุด/);
  assert.match(plain(renderPanel(at('BKK/S/100402', {pressed: 'trade', scene: {}}))), /ตีเส้นรอบอาคาร [\d,]+ หลังนี้บนแผนที่แล้ว/);
});

test('the table says everything the map says, in its order', () => {
  const c = at('KKN'), rows = tableRows(c);
  assert.equal(rows.length, 26);
  assert.equal(rows[0].id, 'KKN/D/4001');
  assert.equal(tableHeads(c).length, rows[0].cells.length);
  assert.equal(tableRows(at('KKN', {by: 'subdistrict'})).length, 199);
});

test('no part of the page writes a colour of its own beside the exact samples of its scales', () => {
  for (const s of [DENSITY, COUNTRY_DENSITY, PEOPLE, PER_HOME]) {
    assert.equal(s.lut.length, 41);
    assert.equal((rampLegendHTML(s, String, 'legend').match(/background:#/g) || []).length, 41);
  }
  for (const place of ['TH', 'KKN', 'KKN/S/400114']) for (const html of [renderPanel(at(place)), trayView(at(place), 'uses').html, trayView(at(place), 'method').html]) assert.ok(!/#[0-9a-f]{6}|opacity/i.test(html), place);
});

test('the documents quote the figures of this release', () => {
  const m = read('data/method.json'), a = read('data/areas.json'), f = Object.fromEntries(a.columns.map((c, i) => [c, a.areas.TH[i]])), n = v => Math.round(v).toLocaleString('en-US'), t = m.test;
  const method = text('DATA_METHOD.md'), statement = text('PRODUCT_STATEMENT.md'), gaps = Object.keys(m.gaps).length, byArea = f.outByArea.reduce((x, y) => x + y, 0);
  for (const doc of [method, statement, text('README.md'), text('llms.txt')]) assert.ok(doc.includes(n(f.people)));
  for (const v of [n(f.homes), n(f.buildings), n(f.out.reduce((x, y) => x + y, 0)), n(f.gap), n(t.all.homes.n)]) assert.ok(method.includes(v), v);
  for (const k of ['land', 'area', 'homesArea', 'root', 'homes']) assert.ok(method.includes(`| ${['all', 'tuned', 'untouched'].map(s => `${t[s][k].misplaced.toFixed(2)} %`).join(' | ')} |`), k);
  for (const v of [n(byArea), n(f.halfKm2), `${(byArea / f.people * 100).toFixed(1)}%`, `${gaps} ตำบล (${n(f.gap)} คน)`]) assert.ok(statement.includes(v), v);
  assert.ok(method.includes(`In ${gaps} subdistricts`));
  assert.ok(text('llms.txt').includes(`${t.all.homes.misplaced} %`) && text('llms.txt').includes(`${t.all.area.misplaced} %`));
});

test('the data is under the ODbL, the page says how it is made in one line, and offers no file to download', () => {
  const url = 'https://opendatacommons.org/licenses/odbl/1-0/', credit = '© OpenStreetMap contributors', html = text('index.html');
  for (const v of [url, credit, 'https://www.openstreetmap.org/copyright', 'CC BY 4.0', 'DATA_METHOD.md']) assert.ok(text('data/LICENSE.md').includes(v), v);
  for (const doc of ['README.md', 'DATA_METHOD.md', 'llms.txt', 'AGENTS.md']) assert.ok(text(doc).includes('data/LICENSE.md'), doc);
  const help = html.match(/<section id="help-method"[\s\S]*?<\/section>/)[0].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  assert.match(help, /^วิธีนับ แบ่งยอดทะเบียนบ้านของแต่ละตำบลลงอาคารที่น่าจะเป็นบ้าน .*© OpenStreetMap contributors \(ODbL 1\.0\)$/);
  assert.ok(help.length < 300, `the shortest explanation, ${help.length} characters`);
  const b = {...judge({areaM2: 200, widthM: 10, floors: 2}, -1), at: [100.5293, 13.7252]}, page = html + ['TH', 'KKN', 'BKK/S/100402'].map(p => renderPanel(at(p, {picked: {people: 3.2, byArea: 2, buildings: [b]}}))).join('') + text('js/app.js');
  assert.ok(!/download|ดาวน์โหลด|\.csv/i.test(page), page.match(/.{0,60}(download|ดาวน์โหลด|\.csv).{0,40}/i)?.[0]);
  assert.deepEqual([read('handoff/product-brief.json').dataLicence.id, read('handoff/product-brief.json').dataLicence.url], ['ODbL-1.0', url]);
});

test('one version, one cache tag, every module in the map, the family rules of a demo page', () => {
  const html = text('index.html'), tag = html.match(/js\/app\.js\?v=(\d{8}-r\d+)/)[1], imports = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]).imports;
  const list = dir => readdirSync(new URL(`js/${dir}`, root)).filter(f => f.endsWith('.js') && f !== 'launch.js').map(f => `${dir}${f}`), modules = ['', 'shell/', 'vendor/'].flatMap(list);
  assert.deepEqual(Object.keys(imports).sort(), modules.map(m => `./js/${m}`).sort());
  for (const [path, url] of Object.entries(imports)) assert.equal(url, `${path}?v=${tag}`);
  assert.deepEqual([...new Set(html.match(/\?v=[\w-]+/g))], [`?v=${tag}`]);
  const version = read('package.json').version, brief = read('handoff/product-brief.json');
  assert.deepEqual([read('design-intent.json').productVersion, brief.productVersion, brief.releaseTag], [version, version, tag]);
  assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
  assert.match(text('PRODUCT_STATEMENT.md'), new RegExp(`รุ่น ${version} `));
});
