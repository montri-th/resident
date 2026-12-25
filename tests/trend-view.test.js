// The fold with the register by month: the family's pack and module, a subdistrict reads its district and says so.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {contextOf} from '../js/context.js';
import {contextFile, registerDoc, trendAt, trendFold} from '../js/trend-view.js';
import {buildState, plain} from './helpers.js';

const state = await buildState(), months = Array.from({length: 24}, (_, i) => `${2025 + Math.floor(i / 12)}-${String(i % 12 + 1).padStart(2, '0')}`);
const doc = {schema: 'citymeter-trend/1', measure: {id: 'population', th: 'คนในทะเบียน', en: 'Registered population', unit: 'คน', unitEn: 'people', kind: 'S1', stock: true}, time: {start: months[0], end: months.at(-1), grain: 'month'},
  display: {chart: 'line', transform: 'index', question: 'เพิ่มหรือลด', questionEn: 'Up or down'}, parents: {KKN: 'TH', 'KKN/D/4001': 'KKN'}, segments: [{id: 'only', from: months[0], to: months.at(-1)}],
  source: {dataset: 'population', retrievedAt: '2026-12-13'}, areas: Object.fromEntries([['TH', 6.6e7], ['KKN', 1.76e6], ['KKN/D/4001', 4.2e5]].map(([id, n]) => [id, months.map((m, i) => [m, Math.round(n * (1 + i / 1000)), 'measured'])]))};
const pack = {schema: 'citymeter-trend-pack/1', docs: {population: doc}}, at = (place, trend) => contextOf({...state, at: place, trend});

test('one pack by relative address; a subdistrict reads its district; another file is refused', () => {
  assert.equal(contextFile('KKN/S/400114'), '../administrativearea/data/trend/population-pack/KKN.json');
  assert.deepEqual(['TH', 'KKN', 'KKN/D/4001', 'KKN/S/400114'].map(trendAt), ['TH', 'KKN', 'KKN/D/4001', 'KKN/D/4001']);
  assert.equal(registerDoc(pack), doc);
  assert.equal(registerDoc({schema: 'citymeter-trend/1'}), null);
  assert.equal(registerDoc(null), null);
});
test('the fold is closed and empty until it is opened, then waits, shows, or says it could not', () => {
  assert.ok(!/trend-body/.test(trendFold(at('KKN', {open: false}))));
  assert.match(plain(trendFold(at('KKN', {open: true, code: 'KKN', doc: null}))), /กำลังโหลด/);
  assert.match(plain(trendFold(at('KKN', {open: true, code: 'KKN', doc: null, failed: true}))), /เปิดข้อมูลรายเดือนของที่นี่ไม่ได้/);
  const html = trendFold(at('KKN/S/400114', {open: true, chip: 'all', code: 'KKN', doc}));
  assert.match(html, /class="trend-svg"/);
  assert.match(plain(html), /รายเดือนมีถึงระดับอำเภอ ที่แสดงคือ อำเภอเมืองขอนแก่น/);
  assert.match(html, /href="\.\.\/population\/\?at=KKN\/S\/400114"/);
  assert.match(plain(trendFold(at('BKK', {open: true, code: 'KKN', doc}))), /กำลังโหลด/, 'a pack of another province is not shown');
});
