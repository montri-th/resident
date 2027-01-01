/**
 * CityMETER · Resident — application orchestration (the family's page: a full map, a reading panel, a tray).
 *
 * Levels, one address (citymeter-shell js/shell/url.js, the production grammar):
 *   country      squares of about 1.8 km that hold people, under the 77 provinces             (no `at`)
 *   province     cells of about 90 m, under its districts or its subdistricts (`by=S`)         at=KKN
 *   district     the same cells, under its subdistricts                                       at=KKN/D/4001
 *   subdistrict  its buildings in 3D, coloured by the people the model puts in each            at=KKN/S/400114
 * The switch in the legend changes what the colours say: above a subdistrict, where people are or people per home; in a
 * subdistrict, this page's way or sharing by plain floor area. A point with a radius counts people at every level.
 * js/address.js holds the address and js/context.js what a state shows; both are pure and tested.
 */
import './lang.js';
import {registerAreaNames} from './lang.js';
import {createAreas, districtOf, EN, esc, insideWord, kindOf, L, levelWord, parentOf, provinceOf} from './areas.js';
import {countryCells, frameOf, provinceCells, provinceHomes, provinceOutlines, startData, subdistrictData, trendPack} from './data.js';
import {codecOptions, readAddress, writeAddress} from './address.js';
import {agesOf, contextOf, createFigures, mapLevelOf} from './context.js';
import {CELLS, COUNTRY_CELLS, labelOf, peopleWithin} from './model.js';
import {cellKm2, circleRing, factorAt, picture, scaleOf, squares} from './grid.js';
import {PEOPLE, PER_HOME, rampLegendHTML} from './scales.js';
import {paintPeople, pieceAt, readUnits} from './buildings.js';
import {CITY_LAYER, installMassing} from './massing.js';
import {installVenueXray} from './shell/venue-xray.js';
import {applyPreset, fitPitched} from './shell/camera.js';
import {renderPanel, shortFinding} from './panel.js';
import {tableHeads, tableRows, TRAY_TABS, trayView} from './tray.js';
import {contextFile, registerDoc} from './trend-view.js';
import {wireTrend} from './shell/trend.js';
import {about, dec, GROUP_OF, mainPart, MONTH, num, USE_WORDS, useOf, word} from './words.js';
import {cssVar, flag, GEOJSON_MAXZOOM, installAreaLabels, installLayers, paintStates, setFrame, setLevel} from './maplayers.js';
import {MIN_ZOOM, THAILAND, thailandShift} from './bounds.js';
import {loadMapLibrary} from './shell/vendors.js';
import {basemapPalette, buildMapStyle, DATA_FILL_BEFORE, MASSING_BEFORE, TILEJSON_URL, VENUE_XRAY_BEFORE} from './shell/map-style.js';
import {CM_ATTRIBUTION, cmTileUrl} from './shell/building-units.js';
import {budgetPixelRatio, guardElevationFreeze, guardRetainedTiles, mapBudget, watchContext, mapTrouble} from './shell/maplibre-guard.js';
import {buildBreadcrumb, renderBreadcrumb} from './shell/breadcrumb.js';
import {createCodec, createNavigator} from './shell/url.js';
import {pageTitle} from './shell/title.js';
import {installFinder} from './shell/finder.js';
import * as FIND from './find.js';
import {pageFreshness} from './shell/fresh-line.js';

const freshness = pageFreshness();        // which source waits for its next round (data/freshness.json)

const $ = id => document.getElementById(id);
const VERSION = new URL(import.meta.url).search.slice(1);
const THEME_KEY = 'citymeter-resident-theme';
const PAGE_SIZE = 50, OPEN_ZOOM = 15.4, BUILDING_ZOOM = 17, BIG = 12000, REACH_M = 1800;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobilePortrait = () => matchMedia('(max-width: 760px) and (orientation: portrait)').matches;
const capital = t => t.charAt(0).toUpperCase() + t.slice(1);

const state = {
  at: 'TH', show: 'cells', how: 'homes', by: 'district', pin: null, radius: 1000, view3d: true, tableOpen: false, page: 0, tray: false, tab: 'areas',
  picking: false, circle: null, picked: null, pickedId: null, building: null, pressed: '', trend: {open: false, chip: 'all', code: '', doc: null, failed: false},
  method: null, areasDoc: null, subsDoc: null, subsReady: false, areas: null, figures: null, provincesGeo: null, country: null,
  frames: new Map(), cells: new Map(), homes: new Map(), loading: new Map(),
  map: null, loaded: false, mapTheme: '', budget: mapBudget(), labels: null, fills: new Map(), massing: null, xray: null, tileTemplate: '', scene: null, sceneFor: '', drawnFor: '', pictureKey: '', grid: null,
  shownFrame: '', painted: null, paintedIds: [], hover: null, selected: null, open: null, fitted: '',
};

/* ---------- address (js/address.js) ---------- */
let provinceByDistrict = new Map();
const provinceOfDistrict = code => provinceByDistrict.get(code);
const nav = createNavigator(createCodec(codecOptions(provinceOfDistrict)), {onPop: own => { restore(own); setPicked(null); open(state.at, {fromHistory: true}); openAddressed(); countCircle(); }});
const save = () => nav.commit(writeAddress(state));
function restore(own) {
  const {tab, ...rest} = readAddress(own, {provinces: state.areas.provinces, provinceOfDistrict});
  Object.assign(state, rest, {page: 0, picking: false, picked: null, pickedId: null, circle: null});
  if (tab) { state.tab = tab; state.tray = true; }
}
const ctx = () => contextOf(state);
const codeOf = at => at.slice(at.lastIndexOf('/') + 1);
const subOpen = () => kindOf(state.at) === 'subdistrict';
const isGap = () => subOpen() && Boolean(state.method.gaps[codeOf(state.at)]);

/* ---------- moving around ---------- */
/** Open an area: the page answers with what it has and again when its files are in. */
async function open(at, {fromHistory = false, fit = true} = {}) {
  const moved = at !== state.at;
  state.at = at;
  if (moved) { state.page = 0; state.picked = null; state.pickedId = null; state.building = null; state.pressed = ''; state.scene = null; if (mobilePortrait() && !fromHistory) state.tray = false; }
  update({fit, fromHistory, top: true});
  if (moved && at !== 'TH' && !state.tray && !state.picking) openMobilePanel();
  if (moved && !fromHistory) keepFocus();
  const code = provinceOf(at);
  readTrend();
  if (complete(at)) return;
  await ensure(at);
  if (state.at === at || provinceOf(state.at) === code) update({fit: state.fitted !== viewKey(), fromHistory: true});
}
/** An area opened from a list, a chip or a crumb takes the control away with it: the reader goes on from the area's panel. */
function keepFocus() {
  const e = document.activeElement;
  if (!e || e === document.body || !e.checkVisibility()) $('panel-view').focus({preventScroll: true});
}
const complete = at => at === 'TH' ? Boolean(state.country) : state.subsReady && state.frames.has(provinceOf(at)) && state.cells.has(provinceOf(at)) && (kindOf(at) !== 'subdistrict' || state.homes.has(provinceOf(at)));
/** The files of the open area, each optional for the rest of the page. */
function ensure(at) {
  const code = provinceOf(at), key = `${code}|${kindOf(at) === 'subdistrict'}`;
  if (state.loading.has(key)) return state.loading.get(key);
  const step = (has, work, part, then) => (has ? null : work().then(v => { then(v); update({fromHistory: true, fit: false}); }, e => { console.warn(part, code, e); partial(part); }));
  const jobs = at === 'TH' ? [step(state.country, countryCells, 'cells', v => { state.country = v; })] : [
    step(state.subsReady, subdistrictData, 'subdistricts', takeSubdistricts),
    step(state.frames.has(code), () => frameOf(code), 'frames', v => state.frames.set(code, v)),
    step(state.cells.has(code), () => provinceCells(code), 'cells', v => state.cells.set(code, v)),
    ...(kindOf(at) === 'subdistrict' ? [step(state.homes.has(code), () => provinceHomes(code), 'homes', v => state.homes.set(code, v))] : [])];
  const work = Promise.all(jobs).finally(() => state.loading.delete(key));
  state.loading.set(key, work);
  return work;
}
function takeSubdistricts(doc) {
  if (state.subsReady) return;
  state.subsDoc = doc; state.subsReady = true;
  const by = new Map(), names = {};
  for (const [code, row] of Object.entries(doc.rows)) { if (!by.has(row[2])) by.set(row[2], {}); by.get(row[2])[code] = row; names[`${row[2]}/S/${code}`] = {th: row[0], en: row[1]}; }
  for (const [p, list] of by) state.areas.addProvince(p, list);
  registerAreaNames(names);
  state.figures = createFigures({areas: state.areasDoc, subdistricts: doc});
}
const PARTIAL = {
  subdistricts: ['ข้อมูลรายตำบล', 'ตัวเลขและชื่อตำบลไม่แสดง', 'Subdistrict data', 'Subdistrict names and figures are not shown'],
  cells: ['ช่องที่มีคนอยู่', 'แผนที่ไม่แสดงว่าคนอยู่ตรงไหน และนับคนในรัศมีไม่ได้', 'The squares with people', 'The map does not show where people are, and circles cannot be counted'],
  homes: ['ข้อมูลอาคารของจังหวัดนี้', 'อาคารไม่ลงสีตามจำนวนคน', 'The buildings of this province', 'Buildings are not coloured by their people'],
  frames: ['ขอบเขตอำเภอและตำบล', 'แผนที่ไม่แสดงอำเภอและตำบล แผงข้อมูลและตารางยังใช้ได้', 'District and subdistrict outlines', 'The map shows no districts or subdistricts; the panel and the table still work'],
  provinces: ['ขอบเขตจังหวัด', 'แผนที่ไม่แสดงจังหวัด แผงข้อมูลและตารางยังใช้ได้', 'Province outlines', 'The map shows no provinces; the panel and the table still work'],
  basemap: ['แผนที่พื้นฐาน', 'อาคารบางส่วนจาก OpenStreetMap ไม่แสดง', 'The base map', 'Some OpenStreetMap buildings are not shown'],
};
function partial(key) {
  const w = PARTIAL[key];
  if (w) dispatchEvent(new CustomEvent('citymeter:partial', {detail: {id: key, label: w[0], effect: w[1], labelEn: w[2], effectEn: w[3]}}));
}
const ensureNames = () => (state.subsReady ? Promise.resolve() : subdistrictData().then(takeSubdistricts, e => { console.warn(e); partial('subdistricts'); }));

function choose(changes, {fit = false} = {}) {
  Object.assign(state, changes);
  state.page = 0;
  update({fit});
}

/* ---------- the register by month, when its fold is open ---------- */
async function readTrend() {
  const t = state.trend, code = provinceOf(state.at);
  if (!t.open || (t.code === code && (t.doc || t.failed))) return;
  Object.assign(t, {code, doc: null, failed: false});
  let doc = null;
  try { doc = registerDoc(await trendPack(code, contextFile(state.at))); } catch (e) { console.warn('Trend', code, e); }
  if (t.code !== code) return;
  Object.assign(t, {doc, failed: !doc});
  renderPanelOnly();
}

/* ---------- a circle round a point ---------- */
const boxOfProvince = code => featureOf(code)?.properties.bbox;
let counting = 0;
async function countCircle() {
  drawCircle();
  if (!state.pin) { state.circle = null; return; }
  const mine = ++counting, [lon, lat] = state.pin, dy = state.radius / 110574, dx = state.radius / (111320 * Math.cos((lat * Math.PI) / 180));
  const codes = state.areas.provinces.filter(p => { const b = boxOfProvince(p); return b && b[0] <= lon + dx && b[2] >= lon - dx && b[1] <= lat + dy && b[3] >= lat - dy; });
  try {
    const [lists] = await Promise.all([Promise.all(codes.map(async c => { if (!state.cells.has(c)) state.cells.set(c, await provinceCells(c)); return state.cells.get(c); })), ensureNames()]);
    if (mine !== counting) return;
    const r = peopleWithin(lists.flat(), state.pin, state.radius), figureOf = code => state.figures(`${state.subsDoc.rows[code]?.[2]}/S/${code}`);
    state.circle = {people: r.people, ages: agesOf(r.bySub, figureOf), subs: [...r.bySub].sort((a, b) => b[1] - a[1]).map(([code, n]) => [`${state.subsDoc.rows[code][2]}/S/${code}`, n]), gap: [...r.bySub.keys()].some(c => state.method.gaps[c])};
  } catch (e) { console.warn('Circle', e); if (mine === counting) state.circle = {failed: true}; }
  renderPanelOnly();
}
function setPin(point) {
  state.pin = point; state.picking = false; state.circle = null; state.picked = null; state.building = null; setPicked(null);
  update({});
  countCircle();
  openMobilePanel();
}
function setPicking(on) {
  state.picking = on;
  if (on) { if (mobilePortrait()) closeMobilePanel(); } else if (!state.pin) state.circle = null;
  update({top: true});
}
function drawCircle() {
  if (!state.loaded) return;
  const {map, pin, radius} = state;
  map.getSource('rs-circle')?.setData({type: 'FeatureCollection', features: pin ? [{type: 'Feature', properties: {}, geometry: {type: 'LineString', coordinates: circleRing(pin, radius)}}, {type: 'Feature', properties: {}, geometry: {type: 'Point', coordinates: pin}}] : []});
}
function fitCircle() {
  if (!state.map || !state.pin) return;
  const ring = circleRing(state.pin, state.radius), xs = ring.map(p => p[0]), ys = ring.map(p => p[1]), box = [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]];
  fitPitched(state.map, new maplibregl.LngLatBounds(...box), {preset: preset(), points: ring, padding: cameraPadding(box), maxZoom: 16, minZoom: state.map.getMinZoom(), animate: !reduced(), duration: 600});
}

/* ---------- render ---------- */
/** The control that had the focus, found again after its part of the page is written anew. */
function focusKey(root) {
  const e = document.activeElement;
  if (!root.contains(e)) return '';
  if (e.dataset?.action) return `[data-action="${CSS.escape(e.dataset.action)}"]${e.dataset.id ? `[data-id="${CSS.escape(e.dataset.id)}"]` : ''}`;
  return e.id ? `#${CSS.escape(e.id)}` : '';
}
function write(root, html) {
  const key = focusKey(root);
  root.innerHTML = html;
  if (key) root.querySelector(key)?.focus({preventScroll: true});
}
function renderPanelOnly({top = false} = {}) {
  const c = ctx(), panel = $('panel'), y = panel.scrollTop;
  write($('panel-view'), renderPanel(c));
  panel.scrollTop = top ? 0 : y;
  panel.dataset.mode = c.at === 'TH' ? 'overview' : 'area';
  return c;
}
function update({fit = false, fromHistory = false, top = false} = {}) {
  const c = renderPanelOnly({top});
  renderCrumbs();
  computeFills(c);
  renderControls(c);
  renderLegend(c);
  renderAha(c);
  paintMap(c);
  renderLabels(c);
  renderTray(c);
  renderTable(c);
  document.title = pageTitle(c.at === 'TH' ? 'Resident' : c.areas.name(c.at));
  $('announcement').textContent = shortFinding(c);
  if (!fromHistory) save();
  if (fit) fitView();
  refreshScene();
}
function renderCrumbs() {
  const {at, areas} = state, code = provinceOf(at), kind = kindOf(at), sel = {province: at === 'TH' ? '' : code};
  const district = kind === 'district' ? at : kind === 'subdistrict' ? districtOf(at) : '';
  if (district) sel.area = {id: district.slice(-4), name: areas.name(district), province: code};
  if (kind === 'subdistrict') sel.sub = {id: at.slice(-6), name: areas.name(at) || at.slice(-6), province: code, district: district.slice(-4), districtName: areas.name(district)};
  const crumbs = buildBreadcrumb(sel, {dataset: '', provinceByCode: id => (areas.provinces.includes(id) ? {code: id, th: areas.name(id)} : null),
    areaWord: id => (EN ? '' : id === 'BKK' ? 'เขต' : 'อำเภอ'), subWord: id => (EN ? '' : id === 'BKK' ? 'แขวง' : 'ตำบล')});
  if (EN) crumbs[0].label = 'Thailand';
  $('crumbs').innerHTML = renderBreadcrumb(crumbs);
}
/** What the colours say: above a subdistrict `show`, in one `how`; a subdistrict without buildings has nothing to switch. */
function renderControls(c) {
  const sub = c.kind === 'subdistrict', key = sub ? 'how' : 'show', words = sub ? {homes: L('วิธีของหน้านี้', 'This page'), area: L('ตามพื้นที่อาคาร', 'By floor area')} : {cells: L('คนอยู่ตรงไหน', 'Where people are'), perhome: L('คนต่อบ้าน', 'People per home')};
  const box = $('measure-switch');
  box.hidden = isGap();
  box.setAttribute('aria-label', sub ? L('วิธีแบ่งคนลงอาคาร', 'How people are shared over the buildings') : L('สีบนแผนที่บอกอะไร', 'What the colours say'));
  write(box, Object.entries(words).map(([id, text]) => `<button type="button" role="radio" data-action="${key}" data-id="${id}" aria-checked="${state[key] === id}" tabindex="${state[key] === id ? 0 : -1}">${esc(text)}</button>`).join(''));
  $('by-switch').hidden = c.kind !== 'province';
  for (const b of $('by-switch').querySelectorAll('button')) { b.textContent = capital(insideWord(c.code, b.dataset.id)); b.setAttribute('aria-pressed', String(b.dataset.id === state.by)); }
  $('toggle-3d').hidden = !sub || isGap();
  $('toggle-3d').setAttribute('aria-pressed', String(state.view3d));
  $('count-circle').setAttribute('aria-pressed', String(state.picking || Boolean(state.pin)));
  document.querySelector('.map-panel').classList.toggle('is-picking', state.picking);
}
function renderAha(c) {
  const text = state.picking ? L('กดจุดบนแผนที่เพื่อนับคนในรัศมี', 'Press a point on the map to count the people round it') : shortFinding(c), el = $('map-aha');
  el.hidden = !text;
  el.innerHTML = text ? `<div><h2>${esc(text)}</h2></div><button type="button" class="btn" data-action="open-panel">${L('ดูต่อ', 'More')}</button>` : '';
}

/* ---------- colours and legend ---------- */
function computeFills(c) {
  const fills = new Map();
  if (state.show === 'perhome' && c.kind !== 'subdistrict') for (const id of c.inside) {
    const f = c.figures(id);
    if (f) fills.set(id, f.perHome && f.gap < f.people * 0.5 ? {fill: PER_HOME.colour(f.perHome)} : {nodata: true});
  }
  state.fills = fills;
}
/** The zoom from which the buildings of an open subdistrict draw; below it the squares show. */
const BUILDINGS_FROM = 13;
const buildingsDrawn = () => subOpen() && !isGap() && state.homes.has(provinceOf(state.at)) && (!state.map || state.map.getZoom() >= BUILDINGS_FROM);
const showsCells = () => (subOpen() ? isGap() || !state.homes.has(provinceOf(state.at)) : state.show === 'cells');
const key = (cls, text) => `<span class="legend-step legend-state"><i class="${cls}" aria-hidden="true"></i>${esc(text)}</span>`;
function renderLegend(c) {
  let title, body;
  if (buildingsDrawn()) {
    title = state.how === 'area' ? L('คนในแต่ละอาคาร ถ้าแบ่งตามพื้นที่อาคาร', 'People in each building, by floor area') : L('คนในแต่ละอาคาร (แบบจำลอง)', 'People in each building (modelled)');
    body = rampLegendHTML(PEOPLE, num, L('41 ระดับสีของจำนวนคนในอาคาร ตั้งแต่ 1 คนหรือน้อยกว่า ถึง 100 คนหรือมากกว่า', '41 colours for the people of a building, from 1 or fewer to 100 or more'))
      + key('legend-quiet', state.waiting ? L('ยังไม่รู้ บริการอาคารยังไม่ตอบ', 'not known yet: the building service has not answered') : state.how === 'area' ? L('ไม่มีใน Building V4', 'not in Building V4') : L('ไม่นับเป็นบ้าน', 'not counted as a home'));
  } else if (state.show === 'perhome' && c.kind !== 'subdistrict') {
    title = L('คนในทะเบียนต่อบ้านหนึ่งหลัง', 'Registered people per home');
    body = rampLegendHTML(PER_HOME, v => dec(v, v % 1 ? 1 : 0), L('41 ระดับสีของคนต่อบ้านหนึ่งหลัง ตั้งแต่ 1.5 ถึง 8', '41 colours for people per home, from 1.5 to 8')) + ([...state.fills.values()].some(f => f.nodata) ? key('legend-nodata', L('ไม่มีข้อมูลอาคารพอ', 'too few buildings in the data')) : '');
  } else {
    const country = c.kind === 'country', scale = scaleOf(country ? COUNTRY_CELLS : CELLS), side = (state.grid?.factor || 1) * (country ? 1.8 : 0.09);
    title = L(`คนต่อ ตร.กม. ของแต่ละช่อง (ช่องละราว ${side < 1 ? `${num(side * 1000)} ม.` : `${dec(side)} กม.`})`, `People per km² of each square (about ${side < 1 ? `${num(side * 1000)} m` : `${dec(side)} km`} a side)`);
    body = rampLegendHTML(scale, num, L(`41 ระดับสีของความหนาแน่น ตั้งแต่ ${num(scale.from)} ถึง ${num(scale.to)} คนต่อ ตร.กม.`, `41 colours of density, from ${num(scale.from)} to ${num(scale.to)} people per km²`)) + key('legend-empty', L('ไม่มีบ้านที่มีคนในทะเบียน', 'no home with registered people'));
  }
  $('legend-title').textContent = title;
  $('legend-body').innerHTML = body;
}

/* ---------- map ---------- */
const mapSource = () => ({province: 'provinces', district: 'districts', subdistrict: 'units'})[mapLevelOf(state)];
function featureOf(at) {
  const kind = kindOf(at), id = codeOf(at), list = kind === 'province' ? state.provincesGeo : state.frames.get(provinceOf(at))?.[kind === 'district' ? 'districts' : 'areas'];
  if (!list) return null;
  list.byId ||= new Map(list.features.map(f => [String(f.properties.id), f]));
  return list.byId.get(id) ?? null;
}
const boxOf = at => (at === 'TH' ? [THAILAND[0][0], THAILAND[0][1], THAILAND[1][0], THAILAND[1][1]] : featureOf(at)?.properties.bbox) ?? null;
function paintMap(c) {
  if (!state.map || !state.loaded) return;
  const {map, at} = state, code = provinceOf(at), source = mapSource(), frame = at === 'TH' ? null : state.frames.get(code) ?? null;
  if ((frame ? code : '') !== state.shownFrame) { setFrame(map, frame); state.shownFrame = frame ? code : ''; state.painted = null; state.hover = null; state.selected = null; state.open = null; }
  const fills = new Map([...state.fills].map(([id, f]) => [codeOf(id), f])), ids = source === 'provinces' ? state.areas.provinces : (source === 'districts' ? frame?.districts : frame?.areas)?.features.map(f => String(f.properties.id)) ?? [];
  if (state.painted && state.painted !== source) paintStates(map, state.painted, state.paintedIds, new Map());
  paintStates(map, source, ids, fills);
  state.painted = source; state.paintedIds = ids;
  setLevel(map, source, false);
  const mark = (name, k, id) => { const old = state[name]; if (old && (old.key !== k || old.id !== id)) flag(map, old.key, name, null, old.id); if (id) flag(map, k, name, id, null); state[name] = id ? {key: k, id} : null; };
  mark('open', ['district', 'subdistrict'].includes(c.kind) ? 'districts' : 'provinces', at === 'TH' ? '' : c.kind === 'province' ? at : codeOf(c.kind === 'district' ? at : districtOf(at)));
  mark('selected', 'units', c.kind === 'subdistrict' && frame ? codeOf(at) : '');
  paintCells();
  drawCircle();
}
/** The squares with people under the outlines: the country's, or the open province's, as fine as the zoom can show. */
function paintCells() {
  if (!state.map || !state.loaded) return;
  const {map} = state, country = state.at === 'TH', code = provinceOf(state.at), grid = country ? COUNTRY_CELLS : CELLS, lists = country ? state.country && [state.country] : state.cells.get(code);
  const on = Boolean(lists) && (showsCells() || subOpen()), factor = factorAt(map.getZoom(), grid, map.getCenter().lat), k = on ? `${code}|${factor}` : '';
  // over the buildings of an open subdistrict the squares step aside as soon as the buildings draw
  const limit = subOpen() && !isGap() && state.homes.has(code) ? BUILDINGS_FROM : 24;
  if (k !== state.pictureKey) {
    if (map.getLayer('rs-cells')) map.removeLayer('rs-cells');
    if (map.getSource('rs-cells')) map.removeSource('rs-cells');
    state.pictureKey = k; state.grid = null;
    const p = on ? picture(lists, grid, factor) : null;
    if (p) {
      const canvas = document.createElement('canvas');
      canvas.width = p.width; canvas.height = p.height;
      canvas.getContext('2d').putImageData(new ImageData(p.data, p.width, p.height), 0, 0);
      map.addSource('rs-cells', {type: 'canvas', canvas, coordinates: p.coordinates, animate: false});
      map.addLayer({id: 'rs-cells', type: 'raster', source: 'rs-cells', paint: {'raster-fade-duration': 0, 'raster-resampling': 'nearest'}}, map.getLayer(DATA_FILL_BEFORE) ? DATA_FILL_BEFORE : undefined);
      state.grid = {...squares(lists, grid, factor), of: grid};
    }
  }
  if (map.getLayer('rs-cells')) map.setLayerZoomRange('rs-cells', 0, limit);
}
/** Chips by the size of what the map shows. */
function renderLabels(c) {
  if (!state.labels) return;
  const per = state.show === 'perhome', items = [];
  if (c.kind !== 'subdistrict') for (const id of c.inside) {
    const f = c.figures(id), center = featureOf(id)?.properties.label;
    if (!f || !center) continue;
    items.push({id, name: c.areas.name(id), thai: c.areas.isThaiOnly(id), value: per ? dec(f.perHome) : '', center, quiet: !per, swatch: per ? state.fills.get(id)?.fill : '', title: `${c.areas.name(id, {word: true})} · ${tipText(f)}`, rank: per ? f.perHome ?? 0 : f.people});
  }
  // over the squares the names stay few and light: the picture is what the reader came for
  state.labels.update(items.sort((a, b) => b.rank - a.rank).slice(0, per ? 34 : c.kind === 'country' ? 12 : 16));
}
const tipText = f => L(`${num(f.people)} คน · บ้าน ${num(f.homes)} หลัง · ${dec(f.perHome)} คนต่อหลัง`, `${num(f.people)} people · ${num(f.homes)} homes · ${dec(f.perHome)} per home`);

/* ---------- the buildings of a subdistrict ---------- */
const COLOURS = {people: v => PEOPLE.colour(Math.max(v, 1e-6)), byArea: v => PEOPLE.colour(Math.max(v, 1e-6))};
const people = {
  read(entries) {
    const homes = state.homes.get(provinceOf(state.at)), sub = homes?.get(codeOf(state.at));
    return sub && !sub.gap ? readUnits(entries, new Map([[sub.id, sub]])) : null;
  },
  paint: (units, features, footprints, more) => ({...paintPeople(units, features, footprints, COLOURS), ...more, missed: units.missed, records: units.records, read: units.list.length}),
};
function installScene(map) {
  state.massing?.dispose?.();
  const palette = basemapPalette(document.documentElement.dataset.theme);
  state.massing = installMassing(map, {
    beforeId: MASSING_BEFORE, colors: {quiet: palette.massingQuiet, focus: cssVar('--data-no-data', '#D5DAD6'), ground: palette.ground, venue: cssVar('--map-active-layer') || undefined},
    tileUrl: t => (state.tileTemplate ? state.tileTemplate.replace('{z}', t.z).replace('{x}', t.x).replace('{y}', t.y) : ''), cmTileUrl, cmAttribution: CM_ATTRIBUTION,
    budget: state.budget.level === 'full' ? null : state.budget, people,
    onResult: r => { state.waiting = Boolean(r.cm?.failed); state.scene = r.people ?? null; state.drawnFor = r.people ? state.sceneFor : ''; repick(); openAddressed(); outlineGroup(); renderLegend(ctx()); },
  });
  state.massing.setShown(state.how === 'area' ? 'cb' : 'ca');
  // The outlines lie on the ground: under the buildings, never drawn across them.
  if (map.getLayer(CITY_LAYER)) for (const {id} of map.getStyle().layers) if (/^rs-(units|unit|districts|district|provinces|province)-(line|soft|hover|selected)$/.test(id)) map.moveLayer(id, CITY_LAYER);
  state.xray?.dispose?.();
  try { state.xray = installVenueXray(map, {beforeId: map.getLayer(VENUE_XRAY_BEFORE) ? VENUE_XRAY_BEFORE : undefined}); } catch (e) { state.xray = null; console.warn('X-ray', e); }
}
function refreshScene() {
  if (!state.loaded || !state.massing) return;
  const at = state.at, code = provinceOf(at), sub = subOpen() ? state.homes.get(code)?.get(codeOf(at)) : null, feature = sub && !sub.gap ? featureOf(at) : null;
  state.massing.setShown(state.how === 'area' ? 'cb' : 'ca');
  const polygons = feature ? (feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates) : [], bbox = feature?.properties.bbox, center = state.map.getCenter();
  const slot = feature ? [...state.homes.get(code).keys()].indexOf(sub.code) : 0;
  state.sceneFor = feature ? at : '';
  state.massing.update({regions: polygons.map(p => p[0]), hosts: [], zones: feature ? [{id: sub.code, code: sub.code, province: code, bbox, polygons, tileType: 'SUBDISTRICT', tileUnits: [{id: sub.id, bbox, slot}]}] : [],
    anchors: feature ? [spotOf(sub.code) ?? center.toArray()] : [center.toArray()], venues: [], enabled: subOpen(), city: subOpen() && state.view3d, zoom: state.map.getZoom(), latitude: center.lat,
    reachM: sub && sub.count !== undefined && (state.figures(at)?.buildings ?? 0) > BIG ? REACH_M : 0})?.catch?.(e => console.warn('Massing', e));
}
/** Where most people of a subdistrict live: the middle of its fullest square of about 450 m. */
function spotOf(code) {
  const list = state.cells.get(provinceOf(state.at))?.find(l => l.code === code);
  if (!list?.cell.length) return null;
  const s = squares([list], CELLS, 5), [k] = [...s.cells].reduce((a, b) => (b[1] > a[1] ? b : a)), row = Math.floor(k / s.cols), col = k - row * s.cols;
  return [CELLS.lon0 + (col + 0.5) * CELLS.step * 5, CELLS.lat0 - (row + 0.5) * CELLS.step * 5];
}
function setPicked(id) {
  state.pickedId = id;
  if (!state.loaded) return;
  const pieces = id === null ? [] : state.massing.featuresOf(id), rings = pieces.map(f => f.geometry.coordinates[0]), none = cssVar('--data-no-data', '#D5DAD6');
  // in 3D the pressed building stays in sight whatever stands before it, in its own data colour, with its edges drawn
  state.xray?.update(state.view3d ? pieces.map(f => ({type: 'Feature', geometry: f.geometry, properties: {display_height_m: Number(f.properties.height) || 3, display_base_m: Number(f.properties.base) || 0}})) : [],
    {colors: {fill: pieces[0]?.properties[state.how === 'area' ? 'cb' : 'ca'] || none, stroke: cssVar('--map-selected-stroke', '#176B82')}});
  state.map.getSource('rs-picked')?.setData({type: 'FeatureCollection', features: rings.map(r => ({type: 'Feature', properties: {}, geometry: {type: 'LineString', coordinates: r}}))});
}
/** In a subdistrict, the buildings of the bar pressed in the panel are outlined on the ground. */
function outlineGroup() {
  if (!state.loaded) return;
  const ids = subOpen() && state.pressed && state.scene ? [...state.scene.of].filter(([, t]) => t.buildings.some(b => GROUP_OF[b.use] === state.pressed || `u-${labelOf(b)}` === state.pressed)).map(([id]) => id) : [];
  const pieces = ids.length ? state.massing.featuresOf(ids) : [];
  state.map.getSource('rs-group')?.setData({type: 'FeatureCollection', features: pieces.map(f => ({type: 'Feature', properties: {}, geometry: {type: 'LineString', coordinates: f.geometry.coordinates[0]}}))});
}
/** The pieces of the pressed building, and its people; found again after the buildings are shaped anew. */
function repick() {
  if (!state.pickedId) return;
  const ids = state.pickedId.filter(id => state.scene?.group.has(id));
  if (ids.length) setPicked(ids);
}
function pickBuilding(piece, {addressed = false} = {}) {
  if (!state.scene || !piece) return false;
  const g = state.scene.group.get(piece.id), ids = [...state.scene.group].filter(([, v]) => v === g).map(([id]) => id);
  state.picked = state.scene.of.get(piece.id) ?? {people: 0, byArea: 0, buildings: []};
  setPicked(ids);
  if (!addressed) { state.building = mainPart(state.picked.buildings)?.at ?? null; save(); }
  renderPanelOnly({top: true});
  openMobilePanel();
  return true;
}
/** The building an address names (e=building:lat,lon) opens once the buildings round it are drawn; the address stays as it came. */
function openAddressed() {
  if (!state.building || state.pickedId || !state.scene) return;
  const id = pieceAt(state.scene.of, state.building);
  if (id !== null) pickBuilding({id}, {addressed: true});
}
function unpick() { state.picked = null; state.building = null; setPicked(null); save(); renderPanelOnly(); }

/* ---------- the camera ---------- */
/** An open subdistrict is read like the other area pages of the family: their architectural-model camera; everything else from above. */
const preset = () => (state.view3d && subOpen() ? 'model' : 'plan');
const viewKey = () => `${state.at}|${state.view3d}|${Boolean(state.at === 'TH' || (state.frames.has(provinceOf(state.at)) && (!subOpen() || state.cells.has(provinceOf(state.at)))))}`;
function fitView({whole = false} = {}) {
  if (!state.map) return;
  const {map, at} = state, kind = kindOf(at), box = boxOf(at) ?? boxOf(provinceOf(at)) ?? boxOf('TH'), duration = reduced() ? 0 : 800;
  state.fitted = viewKey();
  const named = kind === 'subdistrict' ? state.building : null, spot = kind === 'subdistrict' && !whole && !isGap() ? named ?? spotOf(codeOf(at)) : null;
  if (spot) {
    const frame = $('map').getBoundingClientRect(), p = cameraPadding([[box[0], box[1]], [box[2], box[3]]]);
    applyPreset(map, preset(), {center: spot, zoom: named ? BUILDING_ZOOM : OPEN_ZOOM, padding: {top: Math.min(p.top, frame.height * 0.2), left: Math.min(p.left, frame.width * 0.35), right: 0, bottom: Math.min(p.bottom, frame.height * 0.45)}, animate: !reduced(), duration});
    return;
  }
  const grow = kind === 'subdistrict' ? 0.12 : 0.04, dx = (box[2] - box[0]) * grow, dy = (box[3] - box[1]) * grow, target = at === 'TH' ? THAILAND : [[box[0] - dx, box[1] - dy], [box[2] + dx, box[3] + dy]], padding = cameraPadding(target);
  const all = map.cameraForBounds(THAILAND, {padding: at === 'TH' ? padding : cameraPadding(THAILAND)});
  if (all && Number.isFinite(all.zoom)) { const floor = Math.max(2, Math.min(MIN_ZOOM, all.zoom - 0.6)); if (Math.abs(floor - map.getMinZoom()) > 0.01) map.setMinZoom(floor); }
  fitPitched(map, new maplibregl.LngLatBounds(...target), {preset: 'plan', padding, maxZoom: 15, minZoom: map.getMinZoom(), animate: !reduced(), duration});
}
/** Room for the areas: above the tray, and clear of the legend over it or beside it — whichever shows them larger. */
function cameraPadding(box) {
  const el = $('map'), h = el.clientHeight, w = el.clientWidth, frame = el.getBoundingClientRect(), phone = mobilePortrait();
  const legend = (phone ? $('map-dock') : $('map-legend')).getBoundingClientRect(), tray = $('insights').getBoundingClientRect().height || 0;
  const sheet = phone && $('panel').classList.contains('is-open') ? $('panel').getBoundingClientRect().height : 0;
  const top = Math.min(64, h * 0.12), right = Math.min(64, w * 0.1), left = Math.min(32, w * 0.06);
  const over = {top, right, left, bottom: Math.max(sheet + 12, Math.min(h * 0.74, legend.height ? Math.max(tray, frame.bottom - legend.top) + 12 : tray + 24))};
  if (phone || !legend.height) return over;
  const beside = {top, right, left: Math.min(w * 0.6, legend.right - frame.left + 16), bottom: Math.min(h * 0.74, tray + 54)};
  const zoom = padding => state.map.cameraForBounds(box, {padding})?.zoom ?? -Infinity;
  return zoom(beside) > zoom(over) ? beside : over;
}
function setView3d(on) { state.view3d = on; update({fit: false}); if (state.map) applyPreset(state.map, preset(), {padding: state.map.getPadding(), animate: !reduced(), duration: 500}); }
const MAP_LOCALE = {
  'Map.Title': L('แผนที่คนในทะเบียนบ้านรายอาคาร', 'Map of registered people by building'), 'NavigationControl.ZoomIn': L('ซูมเข้า', 'Zoom in'), 'NavigationControl.ZoomOut': L('ซูมออก', 'Zoom out'),
  'NavigationControl.ResetBearing': L('หมุนกลับทิศเหนือ (ลากเพื่อหมุนหรือเอียง)', 'Reset bearing (drag to rotate or tilt)'), 'AttributionControl.ToggleAttribution': L('เปิดหรือปิดเครดิตแผนที่', 'Toggle the map credits'),
};
function initMap() {
  state.mapTheme = document.documentElement.dataset.theme;
  const map = new maplibregl.Map({container: 'map', bounds: THAILAND, fitBoundsOptions: {padding: 24}, pitch: 0, maxPitch: 70, minZoom: MIN_ZOOM, renderWorldCopies: false,
    attributionControl: {compact: true, customAttribution: '© OpenStreetMap contributors (ODbL) · CityMETER'},
    locale: MAP_LOCALE, style: buildMapStyle(state.mapTheme), pixelRatio: budgetPixelRatio(state.budget), maxTileCacheZoomLevels: state.budget.cacheZoomLevels, dragRotate: true});
  state.map = map;
  guardRetainedTiles(map, maplibregl.version);
  guardElevationFreeze(map, maplibregl.version);
  map.addControl(new maplibregl.NavigationControl({showCompass: true, visualizePitch: true}), 'top-right');
  trackAttribution(map);
  state.labels = installAreaLabels(map, $('map'), {hostLabel: L('พื้นที่บนแผนที่', 'Areas on the map'), verb: L('กดเพื่อเปิด', 'press to open'), onSelect: open, maxLabels: 34,
    reservedBottom: () => { const boxes = [$('insights'), $('map').querySelector('.maplibregl-ctrl-attrib'), ...(mobilePortrait() ? [$('map-dock')] : [])].map(e => e?.getBoundingClientRect()).filter(b => b?.height);
      return Math.max(28, $('map').getBoundingClientRect().bottom - Math.min(...boxes.map(b => b.top)) + 4); }});
  map.on('style.load', () => {
    installLayers(map, {provinces: state.provincesGeo});
    installScene(map);
    const mark = cssVar('--map-selected-stroke', '#176B82'), halo = cssVar('--surface-canvas', '#F6F7F3'), empty = {type: 'FeatureCollection', features: []};
    map.addSource('rs-picked', {type: 'geojson', data: empty, maxzoom: GEOJSON_MAXZOOM});
    map.addSource('rs-circle', {type: 'geojson', data: empty, maxzoom: GEOJSON_MAXZOOM});
    map.addSource('rs-group', {type: 'geojson', data: empty, maxzoom: GEOJSON_MAXZOOM});
    map.addLayer({id: 'rs-group-line', type: 'line', source: 'rs-group', paint: {'line-color': mark, 'line-width': 2.4}});
    for (const [id, colour, w] of [['halo', halo, 6], ['line', mark, 3]]) {
      map.addLayer({id: `rs-picked-${id}`, type: 'line', source: 'rs-picked', paint: {'line-color': colour, 'line-width': w}});
      map.addLayer({id: `rs-circle-${id}`, type: 'line', source: 'rs-circle', filter: ['==', ['geometry-type'], 'LineString'], paint: {'line-color': colour, 'line-width': w}});
    }
    map.addLayer({id: 'rs-circle-point', type: 'circle', source: 'rs-circle', filter: ['==', ['geometry-type'], 'Point'], paint: {'circle-radius': 6, 'circle-color': mark, 'circle-stroke-width': 3, 'circle-stroke-color': halo}});
    state.loaded = true;
    state.shownFrame = ''; state.painted = null; state.hover = null; state.selected = null; state.open = null; state.pictureKey = ''; state.scene = null;
    const c = ctx();
    paintMap(c);
    renderLabels(c);
    refreshScene();
  });
  map.on('load', () => { if (state.pin && state.at === 'TH') fitCircle(); else fitView(); dispatchEvent(new CustomEvent('citymeter:map-ready')); });
  map.on('moveend', keepThailandInView);
  let drawn = false;
  map.on('zoomend', () => { const before = state.pictureKey, was = drawn; paintCells(); drawn = buildingsDrawn(); if (state.pictureKey !== before || drawn !== was) renderLegend(ctx()); });
  map.on('click', onMapClick);
  map.on('mousemove', onMapMove);
  map.on('mouseout', clearHover);
  map.on('error', e => console.warn('Map resource', e.error?.message || e));
  watchContext(map, () => dispatchEvent(new CustomEvent('citymeter:map-trouble', {detail: {kind: 'context-lost'}})));
}
/** The map's credit stays readable (family rule): its live height lifts the phone's dock, and a legend it would touch. */
function trackAttribution(map) {
  const panel = document.querySelector('.map-panel'), el = map.getContainer().querySelector('.maplibregl-ctrl-attrib');
  if (!el) return;
  let frame = 0;
  const set = () => {
    frame = 0;
    const box = el.getBoundingClientRect(), folded = el.classList.contains('maplibregl-compact') && !el.classList.contains('maplibregl-compact-show');
    panel.style.setProperty('--attrib-height', `${Math.ceil(box.height) + 10}px`);
    panel.classList.toggle('is-attrib-compact', folded);
    const legend = $('map-legend');
    panel.classList.toggle('is-legend-lifted', !mobilePortrait() && !folded && box.width > 0 && Boolean(legend.offsetWidth) && legend.getBoundingClientRect().right > box.left - 4);
    state.labels?.layout();
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(set); };
  const observer = new ResizeObserver(schedule);
  for (const e of [el, $('map-legend')]) observer.observe(e);
  new MutationObserver(schedule).observe(el, {attributes: true, attributeFilter: ['class']});
  addEventListener('resize', schedule);
  set();
}
let boundsCheck = 0;
function keepThailandInView(e) {
  if (!e?.originalEvent) return;
  clearTimeout(boundsCheck);
  boundsCheck = setTimeout(() => {
    const {map} = state;
    if (map.isMoving?.()) return;
    const b = map.getBounds(), [dx, dy] = thailandShift({west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth()});
    if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return;
    const c = map.getCenter();
    map.easeTo({center: [c.lng + dx, Math.max(-60, Math.min(60, c.lat + dy))], duration: reduced() ? 0 : 300});
  }, 0);
}
function contains(geometry, [x, y]) {
  let odd = false;
  for (const polygon of geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates) for (const ring of polygon) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) odd = !odd;
  }
  return odd;
}
/** The area under a point: one of the level on view, else another district of the open province, else another province. */
function hit(point) {
  if (!state.loaded) return '';
  const {map, at} = state, code = provinceOf(at), p = map.unproject(point), frame = state.frames.get(code), kind = kindOf(at);
  const inside = list => list?.features.find(f => { const b = f.properties.bbox; return b && p.lng >= b[0] && p.lng <= b[2] && p.lat >= b[1] && p.lat <= b[3] && contains(f.geometry, [p.lng, p.lat]); });
  if (at !== 'TH' && frame) {
    const district = inside(frame.districts);
    if (district) {
      const d = `${code}/D/${district.properties.id}`, own = kind === 'province' ? (state.by === 'subdistrict') : d === (kind === 'district' ? at : districtOf(at));
      if (!own) return d;
      const unit = inside(frame.areas);
      return unit ? `${code}/S/${unit.properties.id}` : '';
    }
  }
  const province = inside(state.provincesGeo);
  return province && province.properties.id !== code ? province.properties.id : '';
}
function onMapClick(e) {
  if (state.picking) { setPin([e.lngLat.lng, e.lngLat.lat]); return; }
  if (subOpen()) {
    const piece = state.massing?.hitTest(e.point);
    if (piece && pickBuilding(piece)) return;
    if (state.picked) { unpick(); return; }
  }
  const at = hit(e.point);
  if (at && at !== state.at) open(at);
}
function setHover(at) {
  const {map} = state, k = at ? {province: 'provinces', district: 'districts', subdistrict: 'units'}[kindOf(at)] : '', id = at ? codeOf(at) : '', old = state.hover;
  if (old && (old.key !== k || old.id !== id)) flag(map, old.key, 'hover', null, old.id);
  if (id) flag(map, k, 'hover', id, null);
  state.hover = id ? {key: k, id} : null;
}
/** The people of the painted square under a point, or null. */
function squareAt(lngLat) {
  const s = state.grid;
  if (!s || !state.map.getLayer('rs-cells') || state.map.getZoom() >= state.map.getLayer('rs-cells').maxzoom) return null;
  const step = s.of.step * s.factor, col = Math.floor((lngLat.lng - s.of.lon0) / step), row = Math.floor((s.of.lat0 - lngLat.lat) / step), n = s.cells.get(row * s.cols + col);
  return n ? {people: n, density: n / cellKm2(s.of, lngLat.lat, s.factor)} : null;
}
function buildingTip(piece) {
  const t = state.scene?.of.get(piece.id);
  if (!t) return L('ไม่มีใน Building V4', 'not in Building V4');
  const main = mainPart(t.buildings), v = state.how === 'area' ? t.byArea : t.people;
  return v > 0 ? `${v < 0.95 ? L('ไม่ถึง 1 คน', 'fewer than 1 person') : L(`ราว ${num(about(v))} คน`, `about ${num(about(v))} people`)} · ${word(USE_WORDS[useOf(main)])}` : `${L('ไม่นับเป็นบ้าน', 'not a home')} · ${word(USE_WORDS[useOf(main)])}`;
}
let moving = 0;
function onMapMove(e) {
  if (!state.loaded || moving) return;
  moving = requestAnimationFrame(() => {
    moving = 0;
    const tip = $('map-tip'), piece = !state.picking && subOpen() ? state.massing?.hitTest(e.point) : null, at = piece ? '' : hit(e.point), other = at && at !== state.at ? at : '', square = !piece ? squareAt(e.lngLat) : null;
    setHover(other);
    state.map.getCanvas().style.cursor = state.picking ? 'crosshair' : piece || other ? 'pointer' : '';
    const f = other ? state.figures(other) : null, lines = piece ? [`<span>${esc(buildingTip(piece))}</span>`] : [...(other ? [`<strong>${state.areas.html(other, {word: true})}</strong>`, `<span>${esc(f ? tipText(f) : L('กดเพื่อเปิด', 'Press to open'))}</span>`] : []),
      ...(square ? [`<span>${L(`ช่องนี้ราว ${num(about(square.people))} คน`, `This square: about ${num(about(square.people))} people`)}</span>`] : [])];
    tip.hidden = !lines.length;
    if (!lines.length) return;
    tip.innerHTML = lines.join('');
    const w = $('map').clientWidth;
    tip.style.left = `${Math.max(8, Math.min(e.point.x + 14, w - tip.offsetWidth - 8))}px`;
    tip.style.top = `${Math.max(e.point.y - tip.offsetHeight - 10, 52)}px`;
  });
}
function clearHover() { if (state.map && state.loaded) setHover(''); $('map-tip').hidden = true; }

/* ---------- the tray and the table ---------- */
function renderTray(c) {
  const view = trayView(c, state.tab);
  $('chart-scope').textContent = view.scope;
  for (const t of TRAY_TABS) { const b = $(`tab-${t.id}`), on = state.tray && state.tab === t.id; b.setAttribute('aria-selected', String(on)); b.tabIndex = state.tab === t.id ? 0 : -1; }
  $('insight-content').hidden = !state.tray;
  $('insights').classList.toggle('is-collapsed', !state.tray);
  document.querySelector('.map-panel').classList.toggle('is-under-tray', state.tray);
  $('insights').dataset.tab = state.tab;
  $('toggle-insights').setAttribute('aria-expanded', String(state.tray));
  $('toggle-insights').textContent = state.tray ? L('ย่อ', 'Hide') : L('เปิดกราฟ', 'Open');
  $('chart').setAttribute('aria-labelledby', `tab-${state.tab}`);
  if (!state.tray) { $('chart').replaceChildren(); return; }
  const chart = $('chart'), y = chart.scrollTop, same = chart.dataset.tab === `${state.tab}|${state.at}`;
  write(chart, view.html);
  chart.dataset.tab = `${state.tab}|${state.at}`;
  chart.scrollTop = same ? y : 0;
}
function openTray(on, {tab = state.tab, focus = false} = {}) {
  const moved = on !== state.tray;
  state.tray = on; state.tab = tab;
  if (on) closeMobilePanel();
  renderTray(ctx());
  syncTray();
  save();
  if (focus) (on ? $(`tab-${tab}`) : $('toggle-insights')).focus({preventScroll: true});
  if (moved && !subOpen() && !state.pin) requestAnimationFrame(() => { if (!mobilePortrait() || !on) fitView(); });
}
/** The tray's live height lifts the legend, the dock, the table and the map's own controls above it (the family's rule). */
function syncTray() {
  document.documentElement.style.setProperty('--bottom-panel-height', `${Math.round($('insights').getBoundingClientRect().height)}px`);
  state.labels?.layout();
}
function renderTable(c) {
  $('results').hidden = !state.tableOpen;
  $('open-table').setAttribute('aria-expanded', String(state.tableOpen));
  if (!state.tableOpen) return;
  const rows = tableRows(c), pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE)), noun = c.at === 'TH' ? L('จังหวัด', 'provinces') : insideWord(c.code, c.level);
  state.page = Math.min(state.page, pages - 1);
  $('results-title').innerHTML = `${c.areas.html(c.mapAt, {word: c.mapAt !== 'TH'})} · ${num(rows.length)} ${esc(noun)}`;
  $('results-head').innerHTML = [L('อันดับ', 'No.'), L('พื้นที่', 'Area'), ...tableHeads()].map(t => `<th scope="col">${esc(t)}</th>`).join('');
  $('result-rows').innerHTML = rows.slice(state.page * PAGE_SIZE, (state.page + 1) * PAGE_SIZE).map((r, i) => `<tr${r.id === c.at ? ' class="is-selected"' : ''}><td class="data-number">${num(state.page * PAGE_SIZE + i + 1)}</td><th scope="row"><button type="button" class="row-name" data-action="open" data-id="${esc(r.id)}">${c.areas.html(r.id)}</button></th>${r.cells.map(t => `<td class="data-number">${esc(t)}</td>`).join('')}</tr>`).join('');
  $('page-label').textContent = `${num(state.page + 1)} / ${num(pages)}`;
  $('prev-page').disabled = state.page === 0;
  $('next-page').disabled = state.page >= pages - 1;
  $('table-hint').textContent = L(`ณ ${MONTH} · เรียงตาม${state.show === 'perhome' ? 'คนต่อบ้าน' : 'จำนวนคน'} กดชื่อเพื่อเปิดพื้นที่ · จำนวนบ้านและพื้นที่ที่มีคนอยู่มาจากแบบจำลอง`, `${MONTH} · in the order of ${state.show === 'perhome' ? 'people per home' : 'people'}; press a name to open it · homes and land lived on come from the model`);
}

/* ---------- controls ---------- */
function openMobilePanel() { if (mobilePortrait()) { $('panel').classList.add('is-open'); $('mobile-panel').setAttribute('aria-expanded', 'true'); } }
function closeMobilePanel() { $('panel').classList.remove('is-open'); $('mobile-panel').setAttribute('aria-expanded', 'false'); }
function setTable(on) { state.tableOpen = on; state.page = 0; renderTable(ctx()); if (on) { closeMobilePanel(); $('toggle-table').focus({preventScroll: true}); } else $('open-table').focus({preventScroll: true}); save(); }
function openHelp(section) {
  const d = $('usage-help');
  if (!d.open) d.showModal();
  if (section) d.querySelector(`#help-${section}`)?.scrollIntoView({block: 'start'});
}
function onAction(event) {
  const b = event.target.closest('[data-action]');
  if (!b) return;
  const {action, id} = b.dataset;
  const act = {
    open: () => open(id), show: () => choose({show: id}), how: () => { choose({how: id}); if (state.pickedId) setPicked(state.pickedId); }, by: () => choose({by: id}),
    tray: () => openTray(!(state.tray && state.tab === id && b.closest('.insight-heading')), {tab: id, focus: true}),
    radius: () => { state.radius = Number(id); state.circle = null; renderPanelOnly(); save(); if (state.pin) { fitCircle(); countCircle(); } },
    'circle-move': () => setPicking(true), 'circle-off': () => { counting++; Object.assign(state, {pin: null, picking: false, circle: null}); update({}); }, unpick,
    behind: () => { state.pressed = state.pressed === id ? '' : id; renderPanelOnly(); outlineGroup(); },
    'open-panel': openMobilePanel, help: () => openHelp(id),
    'crumb-country': () => open('TH'), 'crumb-province': () => open(provinceOf(state.at)), 'crumb-area': () => open(kindOf(state.at) === 'subdistrict' ? districtOf(state.at) : state.at),
    'crumb-expand': () => b.closest('.crumbs')?.classList.add('is-expanded'),
  }[action];
  act?.();
}
function wireSearch() {
  const input = $('search'), list = $('search-results'), {areas} = state;
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); };
  const run = () => {
    const q = input.value.trim();
    if (!q) { close(); return; }
    const hits = areas.search(q);
    list.innerHTML = hits.map(at => { const above = [kindOf(at) === 'subdistrict' ? areas.html(districtOf(at), {word: true}) : '', kindOf(at) === 'province' ? '' : areas.html(provinceOf(at))].filter(Boolean).join(' · ');
      return `<li role="option"><button type="button" data-action="open" data-id="${esc(at)}"><span>${areas.html(at, {word: true})}</span><span class="hint">${esc(levelWord(at))}${above ? ` · ${above}` : ''}</span></button></li>`; }).join('')
      + (state.subsReady ? (hits.length ? '' : `<li class="hint">${L('ไม่พบพื้นที่ชื่อนี้', 'No area has this name')}</li>`) : `<li class="hint">${L('กำลังโหลดชื่อตำบลทั่วประเทศ…', 'Loading the names of every subdistrict…')}</li>`);
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  };
  input.addEventListener('focus', () => ensureNames().then(() => { if (document.activeElement === input) run(); }), {once: true});
  input.addEventListener('input', run);
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape') close();
    if (e.key === 'Enter') { e.preventDefault(); list.querySelector('button')?.click(); }
    if (e.key === 'ArrowDown') { e.preventDefault(); list.querySelector('button')?.focus(); }
  });
  list.addEventListener('click', e => { if (e.target.closest('button')) { close(); input.value = ''; } });
  list.addEventListener('keydown', e => {
    const items = [...list.querySelectorAll('button')], i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); items[Math.min(i + 1, items.length - 1)]?.focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); (i <= 0 ? input : items[i - 1]).focus(); }
    if (e.key === 'Escape') { e.stopPropagation(); close(); input.focus(); }
  });
  $('filters').addEventListener('submit', e => e.preventDefault());
}
/** Arrow keys inside a group of buttons that act as one control (delegated: the group is written anew on every update). */
function arrowKeys(root, selector) {
  root.addEventListener('keydown', e => {
    const by = {ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1}[e.key], items = [...root.querySelectorAll(selector)], i = items.indexOf(document.activeElement);
    if (!by || i < 0) return;
    e.preventDefault();
    const next = items[(i + by + items.length) % items.length];
    next.focus();
    next.click();
  });
}
function wire() {
  document.body.addEventListener('click', onAction);
  $('panel-view').addEventListener('toggle', e => { if (e.target.dataset?.fold !== 'trend' || e.target.open === state.trend.open) return; state.trend.open = e.target.open; if (state.trend.open) { renderPanelOnly(); readTrend(); } }, true);
  wireTrend($('panel-view'), chip => { state.trend.chip = chip; renderPanelOnly(); });
  arrowKeys($('measure-switch'), '[role="radio"]');
  arrowKeys($('tray-tabs'), '[role="tab"]');
  $('toggle-insights').onclick = () => openTray(!state.tray);
  new ResizeObserver(syncTray).observe($('insights'));
  $('theme').onchange = applyTheme;
  $('fit-map').onclick = () => fitView({whole: true});
  $('country-map').onclick = () => open('TH');
  $('toggle-3d').onclick = () => setView3d(!state.view3d);
  $('count-circle').onclick = () => (state.picking ? setPicking(false) : setPicking(true));
  $('open-table').onclick = () => setTable(!state.tableOpen);
  $('toggle-table').onclick = () => setTable(false);
  $('prev-page').onclick = () => { state.page--; renderTable(ctx()); };
  $('next-page').onclick = () => { state.page++; renderTable(ctx()); };
  $('open-help').onclick = $('open-help-sheet').onclick = () => openHelp();
  $('close-help').onclick = () => $('usage-help').close();
  $('mobile-panel').onclick = () => ($('panel').classList.contains('is-open') ? closeMobilePanel() : openMobilePanel());
  $('close-mobile-panel').onclick = closeMobilePanel;
  wireSearch();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if ($('theme').value === 'auto') applyTheme(); });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || $('usage-help').open || e.target.closest('input, select, textarea')) return;
    if (state.picking) { setPicking(false); return; }
    if (state.picked) { unpick(); return; }
    if (state.at !== 'TH') open(parentOf(state.at));
  });
}
function applyTheme() {
  const value = $('theme').value, next = value === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : value;
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem(THEME_KEY, value); } catch {}
  if (state.map && next !== state.mapTheme) { state.loaded = false; state.mapTheme = next; state.map.setStyle(buildMapStyle(next), {diff: false}); }
}

/* ---------- start ---------- */
async function start() {
  try {
    const [{method, areas}, outlines] = await Promise.all([startData(VERSION), provinceOutlines().catch(e => { console.warn(e); partial('provinces'); return null; })]);
    Object.assign(state, {method, areasDoc: areas, areas: createAreas(areas.names), provincesGeo: outlines, figures: createFigures({areas})});
    registerAreaNames(Object.fromEntries(Object.entries(areas.names).map(([id, [th, en]]) => [id, {th, en}])));
    provinceByDistrict = new Map(Object.keys(areas.names).filter(id => id.includes('/D/')).map(id => [id.slice(-4), provinceOf(id)]));
    try { $('theme').value = localStorage.getItem(THEME_KEY) || 'auto'; } catch {}
    restore(nav.read());
    applyTheme();
    wire();
    // A name typed opens what it names (js/shell/finder.js; the names of this page: js/find.js).
    state.finder = installFinder({register: FIND, context: () => ({})});
    const code = provinceOf(state.at);
    if (code !== 'TH') {
      // a link to an area opens on that area: its files first (the launch card stands), a slow one for eight seconds at most
      await Promise.race([ensure(state.at), new Promise(done => setTimeout(done, 8000))]);
      if (subOpen() && state.areas.hasSubdistricts(code) && !state.areas.known(state.at)) state.at = code;
    }
    update();
    syncTray();
    if (state.at !== 'TH' && !state.tray) openMobilePanel();
    dispatchEvent(new CustomEvent('citymeter:ready'));
    ensure(state.at).then(() => update({fromHistory: true, fit: state.fitted !== viewKey()}));
    if (state.pin) countCircle();
    startMap();
  } catch (e) {
    console.error(e);
    dispatchEvent(new CustomEvent('citymeter:load-error', {detail: {message: L('เปิดไฟล์ข้อมูลไม่ได้ ลองโหลดหน้านี้ใหม่', 'The data files could not be opened. Reload this page.'), phase: 'data'}}));
  }
}
async function startMap() {
  // The buildings re-read the basemap's own tiles (its TileJSON names them).
  fetch(TILEJSON_URL).then(r => r.json()).then(j => { state.tileTemplate = j.tiles?.[0] || ''; refreshScene(); }).catch(e => { partial('basemap'); console.warn('TileJSON', e); });
  try { await loadMapLibrary(); initMap(); } catch (e) {
    console.error(e);
    $('map-failure').hidden = false;
    $('map-failure').innerHTML = `<p>${esc(L('แผนที่โหลดไม่สำเร็จ แผงข้อมูล ถาด และตารางยังใช้ได้', 'The map did not load; the panel, the tray and the table still work'))}</p><p class="hint">${esc(mapTrouble(e))}</p>`;
  }
}
// Developer hook for live checks in a browser console (not an API; may change without notice).
window.__citymeter = {state, get map() { return state.map; }, open, choose, openTray, ctx, fitView, setPin, countCircle};
start();
