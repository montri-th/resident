/**
 * CityMETER · Resident — the three views of the tray under the map, and the table (HTML strings and rows, pure).
 *
 *   areas    the areas of the map in order: people, or people per home
 *   uses     every building by what it is taken for, and who plain floor area would put in it
 *   method   the four steps with the figures of the open area, and the five ways side by side in the test
 */
import {esc, insideWord, L} from './areas.js';
import {bigPeople, dec, MONTH, num, percent} from './words.js';
import {outRows} from './panel.js';
import {PER_HOME} from './scales.js';
import {RULES} from './model.js';

export const TRAY_TABS = Object.freeze([{id: 'areas'}, {id: 'uses'}, {id: 'method'}]);
const LIMIT = 40;
const nounOf = c => (c.mapAt === 'TH' ? L('จังหวัด', 'provinces') : insideWord(c.code, c.level));
/** The areas of the map with their figures, largest first by what the map shows. */
export function rowsOf(c) {
  const key = c.show === 'perhome' ? 'perHome' : 'people';
  return c.inside.map(id => ({id, f: c.figures(id)})).filter(r => r.f).sort((a, b) => (b.f[key] ?? -1) - (a.f[key] ?? -1) || (a.id < b.id ? -1 : 1));
}

function areasView(c) {
  const rows = rowsOf(c), per = c.show === 'perhome', value = r => (per ? r.f.perHome : r.f.people), top = Math.max(1e-9, ...rows.map(r => value(r) ?? 0));
  if (!rows.length) return {scope: '', html: `<p class="hint">${L('กำลังโหลดพื้นที่ย่อย…', 'Loading the areas inside…')}</p>`};
  const shown = rows.slice(0, LIMIT);
  if (c.kind === 'subdistrict' && !shown.some(r => r.id === c.at)) { const own = rows.find(r => r.id === c.at); if (own) shown.push(own); }
  const list = shown.map(r => `<li><button type="button" class="cmp-row is-bar${r.id === c.at ? ' is-selected' : ''}" data-action="open" data-id="${esc(r.id)}"><span class="cmp-name">${c.areas.html(r.id)}</span><span class="cmp-track is-bar" aria-hidden="true"><i style="width:${((value(r) ?? 0) / top * 100).toFixed(1)}%${per && r.f.perHome ? `;background:${PER_HOME.colour(r.f.perHome)}` : ''}"></i></span><span class="cmp-value data-number">${per ? dec(r.f.perHome) : num(r.f.people)}</span></button></li>`).join('');
  return {scope: `${c.areas.name(c.mapAt, {word: c.mapAt !== 'TH'})} · ${num(rows.length)} ${nounOf(c)}`,
    html: `<p class="chart-caption">${per ? L(`คนในทะเบียนต่ออาคารที่นับเป็นบ้าน ${MONTH} · ค่าต่ำคือบ้านมากกว่าคน เช่น บ้านว่างหรือบ้านหลังที่สอง ค่าสูงคือบ้านอยู่กันแน่นหรือเป็นอาคารพักรวม`, `Registered people per building counted as a home, ${MONTH} · low where there are more homes than people (empty or second homes), high where homes are full or shared`)
      : L(`คนในทะเบียน ${MONTH}`, `Registered people, ${MONTH}`)}</p><ol class="cmp-list is-people">${list}</ol>${rows.length > shown.length ? `<p class="hint">${L(`แสดง ${num(LIMIT)} แห่งแรก ที่เหลืออยู่ในตาราง`, `The first ${num(LIMIT)}; the table has them all`)}</p>` : ''}`};
}

const tooFew = c => (c.gap.buildings ? L(`Building V4 มีอาคารที่นี่เพียง ${num(c.gap.buildings)} หลัง`, `Building V4 holds only ${num(c.gap.buildings)} building${c.gap.buildings > 1 ? 's' : ''} here,`) : L('Building V4 ยังไม่มีข้อมูลอาคารของที่นี่', 'Building V4 has no building data here yet,'));
function usesView(c) {
  const f = c.figure;
  if (!f) return {scope: '', html: ''};
  if (c.gap) return {scope: c.areas.name(c.at, {word: true}), html: `<p class="hint">${tooFew(c)} ${L('จึงยังบอกไม่ได้ว่าอาคารที่นี่ใช้ทำอะไร', 'so this page cannot say what the buildings here are used for')}</p>`};
  const rows = outRows(f), all = f.homes + f.notHomes, line = (name, n, people, home) => `<tr${home ? ' class="is-total"' : ''}><th scope="row">${esc(name)}</th><td class="data-number">${num(n)}</td><td class="data-number">${percent(n / Math.max(1, all) * 100)}</td><td class="data-number">${num(people)}</td><td class="data-number">${home ? num(f.people - (f.gap || 0)) : 0}</td></tr>`;
  return {scope: c.areas.name(c.at, {word: c.at !== 'TH'}),
    html: `<p class="chart-caption">${L(`อาคาร ${num(all)} หลังถูกใช้ทำอะไร และแต่ละวิธีวางคนไว้ที่ไหน`, `What ${num(all)} buildings are taken for, and where each way puts the people`)}</p><div class="table-scroll"><table class="uses-table"><thead><tr><th scope="col">${L('กลุ่มอาคาร', 'Buildings')}</th><th scope="col">${L('จำนวน (หลัง)', 'Number')}</th><th scope="col">${L('สัดส่วน', 'Share')}</th><th scope="col">${L('คน ถ้าแบ่งตามพื้นที่อาคาร', 'People, by floor area')}</th><th scope="col">${L('คน วิธีของหน้านี้', 'People, this page')}</th></tr></thead>
<tbody>${line(L('บ้าน คอนโด อพาร์ตเมนต์ และบ้านที่มีร้านชั้นล่าง', 'Homes, condominiums, apartments and homes over shops'), f.homes, f.people - (f.gap || 0) - f.byAreaOut, true)}${rows.map(r => line(r.name, r.buildings, r.people, false)).join('')}</tbody></table></div>
<p class="hint">${L('หลักฐาน: ประเภทอาคารและขอบเขตที่ดินจาก OpenStreetMap สถานที่จากเดโม CityMETER 41 ชุด และขนาดอาคาร · 0 ในคอลัมน์สุดท้ายแปลว่าไม่วางคนไว้ ไม่ใช่ข้อมูลขาด', 'Evidence: building types and land outlines of OpenStreetMap, places of 41 CityMETER demo datasets and building size · 0 in the last column means nobody is placed there, not missing data')}${f.gap ? L(` · ไม่รวม ${num(f.gap)} คนที่ยังไม่มีอาคารให้ลง`, ` · without ${num(f.gap)} people who have no building to be placed in`) : ''}</p>`};
}

const WAYS = Object.freeze([['land', 'ตามพื้นที่ดินของตำบล', 'By the subdistrict’s land'], ['area', 'ตามพื้นที่อาคารทุกหลัง', 'By floor area, every building'], ['homesArea', 'ตามพื้นที่อาคาร เฉพาะบ้าน', 'By floor area, homes only'], ['root', 'ตามรากที่สอง ทุกหลัง', 'By its square root, every building'], ['homes', 'ตามรากที่สอง เฉพาะบ้าน (หน้านี้)', 'By its square root, homes only (this page)']]);
function methodView(c) {
  const f = c.figure, t = c.method.test, top = t.all.land.misplaced, step = (n, title, body) => `<section class="method-step"><h3><span class="step-number" aria-hidden="true">${n}</span>${title}</h3>${body}</section>`;
  if (!f) return {scope: '', html: ''};
  const sizes = [60, 120, 240, 480].map(m => [m, m ** RULES.gamma]), unit = sizes[0][1];
  return {scope: c.areas.name(c.at, {word: c.at !== 'TH'}), html: `<div class="method-steps">
${step(1, L('เริ่มจากยอดของตำบล', 'Start from the subdistrict’s total'), `<p>${L(`ทะเบียนราษฎรบอกจำนวนคนของทุกตำบล ที่นี่รวม ${num(f.people)} คน แต่ไม่บอกว่าอยู่หลังไหน คนของตำบลหนึ่งจึงแบ่งลงบ้านในตำบลนั้นเท่านั้น รวมกลับแล้วเท่ายอดทะเบียนพอดี`, `The register gives the people of every subdistrict, ${num(f.people)} here, but not which building they live in. The people of a subdistrict are shared over its own homes only, and add up to its register exactly`)}</p>`)}
${step(2, L('คัดเฉพาะอาคารที่น่าจะเป็นบ้าน', 'Keep the buildings that should be homes'), c.gap ? `<p>${tooFew(c)} ${L('จึงข้ามขั้นนี้ และกระจายคนเท่ากันในที่ดินอยู่อาศัยหรือทั้งตำบล', 'so this step is skipped: the people are spread evenly over residential land, or over the whole subdistrict')}</p>` : `<p>${L(`จากอาคาร ${num(f.homes + f.notHomes)} หลัง ไม่นับ ${num(f.notHomes)} หลังที่มีหลักฐานว่าใช้ทำอย่างอื่น ใหญ่หรือเล็กเกินกว่าจะเป็นบ้าน เหลือ ${num(f.homes)} หลัง`, `Of ${num(f.homes + f.notHomes)} buildings, ${num(f.notHomes)} are left out because something says another use, or because they are too large or too small for a home; ${num(f.homes)} stay`)}</p>`)}
${step(3, L('แบ่งคนตามขนาดบ้าน แต่ไม่ตามตรง', 'Share the people by size, but not in full proportion'), `<p>${L('บ้านใหญ่ขึ้น 4 เท่าได้คนเพิ่ม 2 เท่า เพราะบ้านใหญ่ไม่ได้มีคนมากขึ้นตามพื้นที่ คอนโดและอพาร์ตเมนต์คิดตามพื้นที่ใช้สอย', 'A home four times larger gets twice the people, because large homes do not hold people in proportion to their floor area. Condominiums and apartments follow their floor area')}</p><table class="size-table"><thead><tr><th scope="col">${L('พื้นที่ใช้สอย (ตร.ม.)', 'Floor area (m²)')}</th>${sizes.map(([m]) => `<td class="data-number">${m}</td>`).join('')}</tr></thead><tbody><tr><th scope="row">${L('ได้คนเป็นกี่เท่าของบ้าน 60 ตร.ม.', 'People, against a 60 m² home')}</th>${sizes.map(([, w]) => `<td class="data-number">${dec(w / unit)}</td>`).join('')}</tr></tbody></table>`)}
${step(4, L('ทดสอบกับทะเบียนจริง', 'Test it on the register itself'), `<p>${L(`ตอนทดสอบซ่อนยอดตำบลไว้ ให้ทายจากยอดอำเภอ แล้วเทียบกับยอดจริงของ ${num(t.all.homes.n)} ตำบล แท่งสั้นคือวางคนผิดตำบลน้อย`, `The test hides the subdistrict totals: each way guesses them from the district, and the guess is compared with the register of ${num(t.all.homes.n)} subdistricts. A short bar puts fewer people in the wrong one`)}</p><ul class="bar-list miss-bars">${WAYS.map(([k, th, en]) => `<li class="bar-row${k === 'homes' ? ' is-own' : ''}"><span class="bar-name">${L(th, en)}</span><span class="bar-value data-number">${percent(t.all[k].misplaced)}</span><span class="bar-track" aria-hidden="true"><span class="bar-fill" style="width:${(t.all[k].misplaced / top * 100).toFixed(1)}%"></span></span></li>`).join('')}</ul>
<p class="hint">${L(`ตั้งค่าจาก ${t.tunedOn.length} จังหวัด ในอีก ${77 - t.tunedOn.length} จังหวัดที่ไม่ได้ใช้ตั้งค่า วิธีนี้ผิด ${percent(t.untouched.homes.misplaced)} เทียบกับ ${percent(t.untouched.area.misplaced)} · ทดสอบได้ถึงระดับตำบล ยังไม่มีข้อมูลจริงรายบ้านให้เทียบ`, `Set on ${t.tunedOn.length} provinces; in the ${77 - t.tunedOn.length} it never saw it misplaces ${percent(t.untouched.homes.misplaced)} against ${percent(t.untouched.area.misplaced)} · the test reaches subdistricts; nobody has true figures by house to compare with`)}</p>`)}</div>`};
}
export const trayView = (c, tab) => ({areas: areasView, uses: usesView, method: methodView})[tab](c);

/* ---------- the table: everything the map says, in its order ---------- */
export const tableHeads = () => [L('คนในทะเบียน', 'Registered people'), L('บ้าน (หลัง)', 'Homes'), L('คนต่อบ้าน', 'People per home'), L('คนต่อ ตร.กม. ที่มีคนอยู่', 'People per km² lived on'), L('พื้นที่ที่มีคนอยู่ (ตร.กม.)', 'Land lived on (km²)'), L('คนที่วิธีเดิมวางในอาคารที่ไม่ใช่บ้าน', 'People floor area puts in non-homes')];
export function tableRows(c) {
  return rowsOf(c).map(({id, f}) => ({id, cells: [num(f.people), f.gap === f.people ? L('ไม่มีข้อมูลอาคาร', 'no buildings') : num(f.homes), dec(f.perHome), num(f.density), dec(f.livedKm2), percent(f.byAreaOut / f.people * 100)]}));
}
export {bigPeople};
