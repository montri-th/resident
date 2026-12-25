// The address: what the page writes it reads back, and what it does not know is the default.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readAddress, writeAddress} from '../js/address.js';

const known = {provinces: ['BKK', 'KKN'], provinceOfDistrict: d => ({4001: 'KKN', 1004: 'BKK'})[d]};
const base = {at: 'TH', show: 'cells', how: 'homes', by: 'district', pin: null, radius: 1000, tray: false, tab: 'areas', view3d: true, tableOpen: false};
test('a state comes back from its address', () => {
  assert.equal(writeAddress(base).toString(), '');
  for (const state of [{at: 'KKN'}, {at: 'KKN/D/4001', show: 'perhome'}, {at: 'KKN/S/400114', how: 'area', view3d: false}, {at: 'KKN', by: 'subdistrict', tableOpen: true}, {at: 'BKK', pin: [100.53888, 13.747], radius: 3000}, {at: 'KKN', tray: true, tab: 'method'}]) {
    const s = {...base, ...state}, r = readAddress(writeAddress(s), known);
    for (const k of ['at', 'show', 'how', 'by', 'view3d', 'tableOpen']) assert.equal(r[k], s[k], `${JSON.stringify(state)} ${k}`);
    if (s.pin) assert.deepEqual([r.pin, r.radius], [s.pin, s.radius]);
    assert.equal(r.tab, s.tray ? s.tab : null);
  }
});
test('words the page does not know, a radius it does not offer and a point outside Thailand fall back', () => {
  const r = readAddress(new URLSearchParams('province=XXX&show=x&how=y&pin=51.5,-0.1&r=777&open=nothing'), known);
  assert.deepEqual(r, {at: 'TH', show: 'cells', how: 'homes', by: 'district', pin: null, radius: 1000, view3d: true, tableOpen: false, tab: null});
});
