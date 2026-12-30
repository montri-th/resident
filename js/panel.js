/**
 * CityMETER · Resident — the panel of the open area (HTML strings; js/app.js puts them in the page and wires the actions).
 *
 * One order at every level: the circle when a point is set → the building when one is picked → the finding with its number →
 * four figures → what sharing by plain floor area would do here → how often the model puts people in the wrong subdistrict →
 * carry on in Google → one source line. The register's own totals are plain numbers; what the model says reads «ราว».
 */
import {EN, esc, insideWord, kindOf, L, levelWord, parentOf} from './areas.js';
import {about, bigBuildings, bigPeople, dec, km2, LABEL_WORDS, mainPart, MONTH, num, OUT_GROUPS, percent, USE_WORDS, useOf, WHY_WORDS, word} from './words.js';
import {actionBar} from './ask.js';
import {RADII} from './address.js';
import {trendFold} from './trend-view.js';

const place = (c, at = c.at, o = {word: true}) => c.areas.name(at, o);
const share = c => c.figure.halfKm2 / c.figure.landKm2 * 100;
export const radiusWord = m => (m < 1000 ? L(`${m} ม.`, `${m} m`) : L(`${m / 1000} กม.`, `${m / 1000} km`));
const whole = c => ({country: L('ของประเทศ', 'of the country'), province: L('ของจังหวัด', 'of the province'), district: L(c.code === 'BKK' ? 'ของเขต' : 'ของอำเภอ', 'of the district')})[c.kind];

/** One sentence of the view, for the phone's dock and the page's announcement (plain text). */
export function shortFinding(c) {
  const f = c.figure, name = c.kind === 'country' ? '' : `${place(c)}: `;
  if (!f) return '';
  if (c.gap) return L(`${name}${num(f.people)} คน ยังไม่มีข้อมูลอาคารพอจะแสดงรายหลัง`, `${name}${num(f.people)} people; too few buildings in the data to show them one by one`);
  if (c.kind === 'subdistrict') return L(`${name}${num(f.people)} คน ในบ้านราว ${num(about(f.homes))} หลัง`, `${name}${num(f.people)} people in about ${num(about(f.homes))} homes`);
  return L(`${name}ครึ่งหนึ่งของคนในทะเบียนอยู่บนพื้นที่ ${percent(share(c))} ${whole(c)}`, `${name}half of the registered people live on ${percent(share(c))} ${whole(c)}`);
}

/** «ราว 12 คน»: the figure in the number face, its words in the text face. */
const figure = (before, n, after = '') => `${before ? `<span class="aha-word">${esc(before)}</span> ` : ''}${esc(n)}${after ? ` <span class="aha-word">${esc(after)}</span>` : ''}`;
const card = ({eyebrow, number = '', headline = '', copy = [], extra = '', cls = ''}) => `<section class="aha ${cls}" aria-label="${esc(eyebrow)}"><p class="eyebrow">${esc(eyebrow)}</p>`
  + `${number ? `<p class="aha-number data-number">${number}</p>` : ''}${headline ? `<p class="aha-headline">${headline}</p>` : ''}${copy.filter(Boolean).map(t => `<p class="aha-copy">${t}</p>`).join('')}${extra}</section>`;

function findingCard(c) {
  const f = c.figure, eyebrow = L(`คนในทะเบียนบ้าน ${MONTH}`, `Registered people, ${MONTH}`);
  if (c.gap) return card({eyebrow, number: num(f.people), headline: L('คนในทะเบียน แต่ยังลงรายอาคารไม่ได้', 'registered people, not yet placed in buildings'), copy: [
    c.gap.buildings ? L(`Building V4 มีอาคารที่นี่ ${num(c.gap.buildings)} หลัง ซึ่งน้อยเกินกว่าจะกระจายคนลงไป`, `Building V4 holds ${num(c.gap.buildings)} building${c.gap.buildings > 1 ? 's' : ''} here, too few to share these people over`) : L('Building V4 ยังไม่มีข้อมูลอาคารของที่นี่', 'Building V4 has no building data here yet'),
    c.gap.way.startsWith('whole') ? L('แผนที่และการนับในรัศมีจึงกระจายคนเท่ากันทั้งตำบล', 'The map and the circle count therefore spread them evenly over the subdistrict') : L('แผนที่และการนับในรัศมีจึงกระจายคนเท่ากันในที่ดินอยู่อาศัยของตำบล (OpenStreetMap)', 'The map and the circle count therefore spread them evenly over its residential land (OpenStreetMap)')]});
  if (c.kind === 'subdistrict') return card({eyebrow, number: num(f.people), headline: L(`คน ในบ้านราว ${num(about(f.homes))} หลัง`, `people in about ${num(about(f.homes))} homes`), copy: [
    L(`เฉลี่ย ${dec(f.perHome)} คนต่อหลัง (${esc(place(c, c.code))} ${dec(c.province.perHome)})`, `${dec(f.perHome)} people per home on average (${esc(place(c, c.code))} ${dec(c.province.perHome)})`),
    L('กดอาคารบนแผนที่เพื่อดูจำนวนคนและเหตุผลที่นับหรือไม่นับ', 'Press a building on the map to see its people, and why it counts or not')]});
  return card({eyebrow, number: percent(share(c)), headline: L(`${whole(c)} มีคนอยู่ถึงครึ่งหนึ่งของทั้งหมด`, `${whole(c)} holds half of its people`), copy: [
    L(`คนในทะเบียน ${bigPeople(f.people)} ครึ่งหนึ่งอยู่บนพื้นที่เพียง ${km2(f.halfKm2)} จาก ${num(f.landKm2)} ตร.กม.`, `Of ${bigPeople(f.people)}, half live on ${km2(f.halfKm2)} of ${num(f.landKm2)} km²`),
    f.gap >= f.people * 0.05 ? L(`รวม ${num(f.gap)} คนใน${c.kind === 'district' ? '' : 'บาง'}ตำบลที่ยังไม่มีข้อมูลอาคารพอ`, `Includes ${num(f.gap)} people in subdistricts with too few buildings in the data`) : '']});
}
function figures(c) {
  const f = c.figure, tile = (name, value, note) => `<div class="stat"><span class="stat-name">${esc(name)}</span><span class="stat-value data-number">${esc(value)}</span><span class="stat-note">${esc(note)}</span></div>`;
  return `<div class="stats">${tile(L('คนในทะเบียน', 'Registered people'), num(f.people), L('นับจริง', 'counted'))}${tile(L('อาคารที่นับเป็นบ้าน', 'Buildings counted as homes'), c.gap ? '–' : num(f.homes), c.gap ? L('ข้อมูลอาคารไม่พอ', 'too few buildings in the data') : L(`จาก ${num(f.buildings)} หลัง`, `of ${num(f.buildings)}`))}`
    + `${tile(L('คนต่อบ้านหนึ่งหลัง', 'People per home'), dec(f.perHome), c.kind === 'country' ? L('ค่าเฉลี่ย', 'average') : L(`ทั้งประเทศ ${dec(c.country.perHome)}`, `Thailand ${dec(c.country.perHome)}`))}${tile(L('พื้นที่ที่มีคนอยู่', 'Land with people on it'), c.gap ? '–' : percent(Math.min(100, f.livedKm2 / f.landKm2 * 100)), c.gap ? L('ข้อมูลอาคารไม่พอ', 'too few buildings in the data') : L(`${km2(f.livedKm2)} ตร.กม.`, `${km2(f.livedKm2)} km²`))}</div>`;
}
/** The areas a pressed bar stands for, most first: each opens. rows: [[id, words]]. */
const behind = (c, title, rows) => `<div class="behind"><p class="hint">${esc(title)}</p><ol>${rows.map(([id, words]) => `<li><button type="button" class="behind-row" data-action="open" data-id="${esc(id)}"><span>${c.areas.html(id)}</span><span class="data-number">${esc(words)}</span></button></li>`).join('')}</ol></div>`;
const bar = ({id, name, value, width, own = false, open, more}) => `<li class="bar-item${own ? ' is-own' : ''}"><button type="button" class="bar-row" data-action="behind" data-id="${id}" aria-expanded="${open}"><span class="bar-name">${esc(name)}</span><span class="bar-value data-number">${esc(value)}</span><span class="bar-track" aria-hidden="true"><span class="bar-fill" style="width:${width.toFixed(1)}%"></span></span></button>${open ? more() : ''}</li>`;
/** What the buildings here are, in four labels: homes and nothing else, homes over a shop, other uses, not known. People live in the first two only. */
function usesBlock(c) {
  const f = c.figure;
  if (!f.labels || c.gap) return '';
  const all = f.labels.reduce((a, b) => a + b, 0), top = Math.max(1, ...f.labels), inside = c.kind === 'subdistrict' ? [] : c.kind === 'province' ? c.areas.districtsOf(c.at) : c.inside;
  const more = i => () => {
    if (c.kind === 'subdistrict') return `<p class="behind hint">${c.view3d === false && !c.scene ? '' : L(`ตีเส้นรอบอาคาร ${num(f.labels[i])} หลังนี้บนแผนที่แล้ว`, `These ${num(f.labels[i])} buildings are outlined on the map`)}</p>`;
    const part = inside.map(id => [id, c.figures(id)]).filter(([, g]) => g?.labels && g.buildings >= 200).map(([id, g]) => [id, g.labels[i] / g.buildings]).sort((a, b) => b[1] - a[1]).slice(0, 5);
    return behind(c, L('สัดส่วนสูงที่สุดอยู่ที่นี่', 'The highest shares are here'), part.map(([id, v]) => [id, percent(v * 100)]));
  };
  const trade = f.overShops > 0 ? L(`คนราว ${num(about(f.overShops))} คนอยู่ในบ้านที่มีร้านชั้นล่าง`, `About ${num(about(f.overShops))} people live over a shop`) : '';
  return `<section class="section"><div class="section-heading"><h3>${L('อาคารที่นี่ใช้ทำอะไร', 'What the buildings here are')}</h3></div>
<p class="section-lead">${L(`คนถูกวางเฉพาะในสองกลุ่มแรก${trade ? ` ${trade}` : ''}`, `People are placed in the first two only.${trade ? ` ${trade}` : ''}`)}</p>
<ul class="bar-list out-list uses-list">${LABEL_WORDS.map((g, i) => bar({id: g.id, name: L(g.th, g.en), value: `${num(f.labels[i])} · ${percent(f.labels[i] / all * 100)}`, width: f.labels[i] / top * 100, own: i < 2, open: c.pressed === g.id, more: more(i)})).join('')}</ul>
<p class="hint">${L('ป้ายมาจากสถานที่ในเดโม CityMETER แผนที่ OpenStreetMap และขนาดอาคาร ไม่ใช่การสำรวจรายหลัง', 'The labels come from the places of CityMETER demos, OpenStreetMap and the size of a building; nobody has walked them')}</p></section>`;
}
/** Bars of the buildings that are not homes: how many people plain floor area would put in them. */
export function outRows(f) {
  const top = Math.max(1, ...f.outByArea);
  return OUT_GROUPS.map((g, i) => ({...g, name: L(g.th, g.en), buildings: f.out[i], people: f.outByArea[i], width: f.outByArea[i] / top * 100})).filter(r => r.buildings > 0).sort((a, b) => b.people - a.people);
}
function outBlock(c) {
  const f = c.figure;
  if (!f.notHomes || c.gap) return '';
  const rows = outRows(f), inside = c.kind === 'subdistrict' ? [] : c.kind === 'province' ? c.areas.districtsOf(c.at) : c.inside;
  const more = i => () => {
    if (c.kind === 'subdistrict') return `<p class="behind hint">${c.view3d === false && !c.scene ? '' : L(`ตีเส้นรอบอาคาร ${num(f.out[i])} หลังนี้บนแผนที่แล้ว`, `These ${num(f.out[i])} buildings are outlined on the map`)}</p>`;
    const top = inside.map(id => [id, c.figures(id)?.outByArea[i] ?? 0]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 5);
    return behind(c, L('อยู่ที่นี่มากที่สุด', 'Most of it is here'), top.map(([id, v]) => [id, bigPeople(v)]));
  };
  return `<section class="section"><div class="section-heading"><h3>${L('ถ้าแบ่งคนตามพื้นที่อาคารทุกหลัง', 'If people were shared by every building’s floor area')}</h3></div>
<p class="section-lead">${L(`คน <b>${bigPeople(f.byAreaOut)}</b> (${percent(f.byAreaOut / f.people * 100)}) จะไปอยู่ในอาคาร ${bigBuildings(f.notHomes)}ที่ไม่น่าใช่บ้าน หน้านี้จึงไม่นับอาคารเหล่านี้`, `<b>${bigPeople(f.byAreaOut)}</b> (${percent(f.byAreaOut / f.people * 100)}) would be placed in ${bigBuildings(f.notHomes)} that are unlikely to be homes, so this page leaves those out`)}</p>
<ul class="bar-list out-list">${rows.map(r => bar({id: r.id, name: r.name, value: bigPeople(r.people), width: r.width, open: c.pressed === r.id, more: more(OUT_GROUPS.findIndex(g => g.id === r.id))})).join('')}</ul>
<p class="section-actions"><button type="button" class="link-button" data-action="tray" data-id="uses">${L('ดูจำนวนอาคารแต่ละกลุ่ม', 'See the buildings of each group')}</button></p></section>`;
}
/** Two bars: how much of the people each way puts in the wrong subdistrict when it knows the districts only. Behind each, the provinces it misses most. */
export function missBars(pair, c) {
  const top = Math.max(...pair, 1), rows = [['miss-area', L('แบ่งตามพื้นที่อาคารทุกหลัง', 'By every building’s floor area')], ['miss-homes', L('วิธีของหน้านี้', 'This page’s way')]];
  const worst = i => () => behind(c, L('จังหวัดที่ผิดมากที่สุด', 'The provinces it misses most'), Object.entries(c.method.test.provinces).sort((a, b) => b[1][i] - a[1][i]).slice(0, 5).map(([p, v]) => [p, percent(v[i])]));
  return `<ul class="bar-list miss-bars">${rows.map(([id, name], i) => bar({id, name, value: percent(pair[i]), width: pair[i] / top * 100, own: i === 1, open: c.pressed === id, more: worst(i)})).join('')}</ul>`;
}
function testBlock(c) {
  const pair = c.miss.province || c.miss.country, where = c.miss.province ? place(c, c.code) : L('ทั้งประเทศ', 'the whole country'), better = pair[1] < pair[0];
  return `<section class="section"><div class="section-heading"><h3>${L(`ผลทดสอบวิธีแบ่งคน · ${esc(where)}`, `How the method tests · ${esc(where)}`)}</h3></div>
<p class="section-lead">${L('ตัวเลขบนหน้านี้ใช้ยอดจริงของแต่ละตำบล ส่วนตอนทดสอบซ่อนยอดตำบลไว้ ให้ทายจากยอดอำเภอ แล้วดูว่าวางคนผิดตำบลกี่ %', 'This page uses the true total of every subdistrict. The test hides it: the method guesses from the district total, and the bars show the share of people it puts in the wrong subdistrict')}</p>${missBars(pair, c)}
<p class="hint">${better ? L('ยิ่งน้อยยิ่งดี', 'Less is better') : L('จังหวัดนี้ยังไม่ดีกว่าวิธีเดิม', 'In this province it is no better than before')} · <button type="button" class="link-button" data-action="tray" data-id="method">${L('วิธีคิดทีละขั้น', 'The method step by step')}</button></p></section>`;
}

/** The circle round the chosen point: js/app.js counts it (state.circle: {people, ages, subs, gap} or null while loading). */
export function circleCard(c) {
  if (!c.pin && !c.picking) return '';
  const radii = `<div class="radius-switch" role="group" aria-label="${L('รัศมี', 'Radius')}">${RADII.map(r => `<button type="button" data-action="radius" data-id="${r}" aria-pressed="${r === c.radius}">${radiusWord(r)}</button>`).join('')}</div>`;
  if (!c.pin) return card({cls: 'circle-card', eyebrow: L('นับคนในรัศมี', 'Count people in a circle'), headline: L('กดจุดบนแผนที่ที่อยากรู้', 'Press the point on the map you want to know about'), extra: `${radii}<p class="aha-links"><button type="button" class="btn quiet" data-action="circle-off">${L('ปิด', 'Close')}</button></p>`});
  const r = c.circle, end = `${radii}<p class="aha-links"><button type="button" class="btn quiet" data-action="circle-move">${L('ย้ายจุด', 'Move the point')}</button><button type="button" class="btn quiet" data-action="circle-off">${L('ปิด', 'Close')}</button></p>`;
  const eyebrow = L(`คนในรัศมี ${radiusWord(c.radius)} จากจุดที่เลือก`, `People within ${radiusWord(c.radius)} of the point`);
  if (!r) return card({cls: 'circle-card', eyebrow, headline: L('กำลังนับ…', 'Counting…'), extra: end});
  if (r.failed) return card({cls: 'circle-card', eyebrow, headline: L('นับไม่ได้ เพราะโหลดข้อมูลไม่ครบ', 'Not counted: some data did not load'), extra: end});
  if (!(r.people > 0)) return card({cls: 'circle-card', eyebrow, headline: L('ไม่พบบ้านที่มีคนในทะเบียนในวงนี้', 'No home with registered people in this circle'), extra: end});
  const [kids, work, old] = r.ages, near = r.subs.slice(0, 3).map(([at, n]) => `${c.areas.html(at, {word: true})} ${num(about(n))}`).join(' · ');
  return card({cls: 'circle-card', eyebrow, number: figure(L('ราว', 'about'), num(about(r.people))), headline: L('คนที่มีชื่อในทะเบียนบ้าน', 'registered people'), copy: [
    L(`เด็ก 0–14 ปี ราว ${num(about(kids))} · 15–59 ปี ราว ${num(about(work))} · 60 ปีขึ้นไป ราว ${num(about(old))}`, `Aged 0–14 about ${num(about(kids))} · 15–59 about ${num(about(work))} · 60 and over about ${num(about(old))}`),
    `${L('อยู่ใน', 'In ')}${near}${r.subs.length > 3 ? L(` และอีก ${num(r.subs.length - 3)} แห่ง`, ` and ${num(r.subs.length - 3)} more`) : ''}`,
    r.gap ? L('บางส่วนอยู่ในตำบลที่ยังไม่มีข้อมูลอาคาร จึงกระจายเท่ากันในพื้นที่', 'Part of it is in a subdistrict with too few buildings in the data, spread evenly there') : ''], extra: end});
}
const floorAreaOf = p => p.buildings.reduce((s, b) => s + (b.counted ?? b.gfa), 0);
const reasonOf = b => `${word(WHY_WORDS[b.why])}${b.shops ? L(` ${num(b.shops)} ร้าน หักพื้นที่ชั้นล่างออก`, ` (${num(b.shops)}); their ground floor is taken off`) : ''}`;
/** The building the reader pressed: c.picked = {people, byArea, buildings: [judged V4 buildings]}. */
export function buildingCard(c) {
  const p = c.picked;
  if (!p || c.kind !== 'subdistrict') return '';
  const clear = `<p class="aha-links"><button type="button" class="btn quiet" data-action="unpick">${L('เลิกเลือกอาคาร', 'Clear the building')}</button></p>`, eyebrow = L('อาคารที่เลือก', 'The building you pressed');
  if (!p.buildings?.length) return card({cls: 'building-card', eyebrow, headline: L('อาคารนี้มีใน OpenStreetMap แต่ไม่มีใน Building V4 จึงไม่มีคนในแบบจำลอง', 'OpenStreetMap has this building and Building V4 does not, so the model puts nobody here'), extra: clear});
  const main = mainPart(p.buildings), gfa = floorAreaOf(p), what = word(USE_WORDS[useOf(main)]), floors = main.floors;
  const size = L(`ราว ${num(floors)} ชั้น พื้นที่ใช้สอยราว ${num(about(gfa))} ตร.ม.`, `of about ${num(floors)} floor${floors > 1 ? 's' : ''}, about ${num(about(gfa))} m² of floor area`), more = p.buildings.length > 1 ? L(` รวม ${num(p.buildings.length)} ส่วนใน Building V4`, `, ${num(p.buildings.length)} parts in Building V4`) : '';
  const counted = p.people > 0, tiny = p.people < 0.95, few = v => (v < 0.95 ? L('ไม่ถึง 1', 'fewer than 1') : L(`ราว ${num(about(v))}`, `about ${num(about(v))}`));
  const number = counted ? figure(tiny ? L('ไม่ถึง', 'fewer than') : L('ราว', 'about'), num(tiny ? 1 : about(p.people)), L('คน', tiny || about(p.people) === 1 ? 'person' : 'people')) : `<span class="aha-word">${L('ไม่นับเป็นบ้าน', 'Not counted as a home')}</span>`;
  return card({cls: 'building-card', eyebrow, number, headline: `${esc(what)} ${esc(size)}${esc(more)}`, copy: [
    `<b>${L('เหตุผล', 'Why')}</b> ${esc(reasonOf(main))}`,
    p.byArea > 0 ? L(`ถ้าแบ่งตามพื้นที่อาคารทุกหลัง จะได้${few(p.byArea)} คน`, `By every building’s floor area it would hold ${few(p.byArea)}`) : ''],
    extra: clear});
}

export function sourceLine(c) {
  const area = c.kind === 'country' ? L('ประเทศไทย', 'Thailand') : place(c);
  return `<p class="provenance">${L(`ที่มา Resident · ทะเบียนราษฎร กรมการปกครอง ผ่าน CityMETER ณ ${MONTH} · อาคาร Building V4 อ่าน 25 ธ.ค. 2569 · การใช้อาคารจาก OpenStreetMap ถึง 24 ธ.ค. 2569 และเดโม CityMETER 42 ชุด เพิ่มสถานที่ใหม่ถึง 31 ธ.ค. 2569 · ขอบเขต ${esc(area)} (CityMETER) · รายอาคารและรายรัศมีเป็นแบบจำลอง`,
    `Source: Resident · civil registration (Department of Provincial Administration) via CityMETER, ${MONTH} · Building V4 read 25 Dec 2026 · building use from OpenStreetMap to 24 Dec 2026 and 42 CityMETER demo datasets, with new places to 31 Dec 2026 · boundary: ${esc(area)} (CityMETER) · figures by building and by circle are modelled`)} · <button type="button" class="link-button" data-action="help" data-id="method">${L('วิธีนับ', 'How it counts')}</button></p>`;
}

export function renderPanel(c) {
  const head = c.kind === 'country' ? '' : `<header class="li-head place-head"><p class="eyebrow">${esc(levelWord(c.at))}${c.kind === 'province' ? '' : ` · ${c.areas.html(parentOf(c.at), {word: true})}`}</p><h2>${c.areas.html(c.at, {word: true})}</h2></header>`;
  if (!c.figure) return `${head}${circleCard(c)}<p class="hint">${L('กำลังโหลดข้อมูลพื้นที่…', 'Loading the area…')}</p>`;
  const level = kindOf(c.at) === 'country' ? L('จังหวัด', 'province') : insideWord(c.code, c.level);
  return `${head}${circleCard(c)}${buildingCard(c)}${findingCard(c)}${figures(c)}${c.kind === 'subdistrict' ? '' : `<p class="tiles-note">${L(`กด${esc(level)}บนแผนที่เพื่อเจาะลง ถึงระดับตำบลจะเห็นอาคารทีละหลัง`, `Press an area on the map to go in; at a subdistrict you see every building`)}</p>`}${usesBlock(c)}${outBlock(c)}${testBlock(c)}${trendFold(c)}`
    + `${actionBar({kind: c.kind, place: c.areas.name(c.at, {word: true}), province: c.areas.name(c.code)})}${sourceLine(c)}`;
}
export {EN};
