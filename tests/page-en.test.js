// The English page: every fixed word of index.html has its English, and what the page builds carries no Thai but the names that have no English form.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
globalThis.location = {search: '?lang=en', pathname: '/resident/', href: 'https://example.test/resident/?lang=en'};
globalThis.document = {querySelector: q => (/languages/.test(q) ? {content: 'th en', getAttribute: () => 'th en'} : null), querySelectorAll: () => [], documentElement: {lang: 'th', dataset: {}, classList: {add() {}}}, addEventListener() {}, getElementById: () => null};
const {EN} = await import('../js/areas.js'), {contextOf} = await import('../js/context.js'), {renderPanel, shortFinding} = await import('../js/panel.js'), {tableHeads, tableRows, trayView} = await import('../js/tray.js'), {judge} = await import('../js/model.js');
const {default: words} = await import('../js/lang-en.js'), {buildState, plain} = await import('./helpers.js');
const thai = /[ก-๙]/, state = await buildState();

test('the page is read in English', () => assert.equal(EN, true));

test('every fixed word of the page has its English, and none is left over', () => {
  const body = html.slice(html.indexOf('<body>')).replace(/<script[\s\S]*?<\/script>/g, '').replace(/<!--[\s\S]*?-->/g, ''), known = new Set(Object.keys(words.exact)), missing = new Set(), used = new Set();
  const norm = s => s.replace(/\s+/g, ' ').trim(), take = t => { if (!thai.test(t)) return; const k = norm(t); if (known.has(k)) used.add(k); else missing.add(k); };
  for (const [, t] of body.matchAll(/>([^<]+)</g)) take(t);
  for (const [, t] of body.matchAll(/(?:aria-label|title|placeholder|alt)="([^"]+)"/g)) take(t);
  for (const [, t] of html.matchAll(/content="([^"]+)"/g)) take(t);
  assert.deepEqual([...missing].filter(t => !/languages/.test(t)), []);
  for (const [th, en] of Object.entries(words.exact)) assert.ok(en && !thai.test(en), th);
});

test('what the page builds is English in every state; a name without an English form is marked as Thai', () => {
  const strip = s => s.replace(/<span lang="th" translate="no">[^<]*<\/span>/g, ''), picked = [null, {people: 3, byArea: 2, buildings: [judge({areaM2: 200, widthM: 10, floors: 2})]}, {people: 0, byArea: 9, buildings: [judge({areaM2: 900, widthM: 30, floors: 2})]}, {people: 0, byArea: 0, buildings: []}];
  for (const at of ['TH', 'KKN', 'KKN/D/4001', 'KKN/S/400114', 'NPM', 'NPM/S/480101', 'PTN/S/940407', 'BKK', 'BKK/D/1004', 'BKK/S/100402']) for (const show of ['cells', 'perhome']) for (const pick of picked) for (const pin of [null, [100.5, 13.7]]) {
    const circle = pin && {people: 5000, ages: [800, 3000, 1200], subs: [['BKK/S/100402', 5000]], gap: true}, c = contextOf({...state, at, show, picked: pick, pin, circle, pressed: ['factory', 'miss-area', 'trade', ''][picked.indexOf(pick)], trend: {open: true, code: '', doc: null}});
    const views = [renderPanel(c), ...['areas', 'uses', 'method'].map(tab => trayView(c, tab).html), tableHeads(c).join(' '), tableRows(c).flatMap(r => r.cells).join(' '), shortFinding(c)];
    for (const [i, view] of views.entries()) assert.ok(!thai.test(strip(view)), `${at} ${show} view ${i}: ${strip(view).match(/.{0,60}[ก-๙]+.{0,40}/)?.[0]}`);
  }
  assert.match(plain(renderPanel(contextOf({...state, at: 'TH'}))), /1\.3% of the country holds half of its people Of 65\.6 million people, half live on 6,546 of 515,416 km²/);
  assert.match(plain(renderPanel(contextOf({...state, at: 'KKN'}))), /This page uses the true total of every subdistrict\. The test hides it/);
});
