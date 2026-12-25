// The address: what the page writes it reads back, and what it does not know is the default.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {codecOptions, readAddress, writeAddress} from '../js/address.js';
import {createCodec, serialize} from '../js/shell/url.js';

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
  assert.deepEqual(r, {at: 'TH', show: 'cells', how: 'homes', by: 'district', pin: null, building: null, radius: 1000, view3d: true, tableOpen: false, tab: null});
});
test('a building of a subdistrict has an address of its own, in the shared grammar', () => {
  const codec = createCodec(codecOptions(known.provinceOfDistrict)), s = {...base, at: 'BKK/S/100402', building: [100.52931, 13.72519]}, own = writeAddress(s), shared = serialize(codec.encode(own));
  assert.match(shared, /^at=BKK\/S\/100402&e=building:13\.72519,100\.52931(&|$)/);
  assert.deepEqual(readAddress(codec.decode(new URLSearchParams(shared)).own, known).building, s.building);
  assert.ok(!writeAddress({...s, at: 'BKK/D/1004'}).has('building'), 'only a subdistrict opens buildings');
  assert.equal(readAddress(new URLSearchParams('building=13.7,100.5'), known).building, null, 'a building without its subdistrict is not looked for');
  assert.equal(readAddress(new URLSearchParams('province=BKK&sub=100402&building=1,2'), known).building, null);
});
