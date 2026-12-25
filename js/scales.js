/**
 * CityMETER · Resident — the analytical scales of the page, LDS 0.9.7 (v0.9.7-owner.1, color-srgb-10), copied exactly from the
 * normative file (SHA-256 d3085cbc0a50195f1cbf0c77b1d77c0d19b84364daf2948eb367348d65432d96). The same 41 samples serve both
 * themes; nothing is interpolated here.
 *
 *   density.area        people per km² of a cell
 *   count               people of one building (a total, no denominator)
 *   density.household   people per building counted as a home (the denominator is named wherever it shows)
 *
 * One nationwide mapping for each, so a colour means the same number in every province (the country's larger squares have their
 * own, and their own legend): sample = place of the value between the two ends on a logarithmic axis. Values past an end share
 * the end sample and the legend says so (≤, ≥).
 */
const freeze = Object.freeze;
const LUTS = freeze({
  'density.area': freeze(['#FFF1D9', '#FEEED2', '#FDEACA', '#FCE7C3', '#FAE3BC', '#F9E0B5', '#F8DCAD', '#F7D9A6', '#F6D59E', '#F4D297', '#F3CF8F', '#F2CB87', '#F1C87F', '#EFC477', '#EEC06F', '#EDBD66', '#EBB95D', '#EAB653', '#E9B249', '#E7AF3D', '#E6AB30',
    '#E5A72E', '#E5A42D', '#E4A02B', '#E49D2A', '#E39928', '#E29526', '#E29225', '#E18E23', '#E08A21', '#DF8720', '#DF831E', '#DE7F1C', '#DD7B1A', '#DC7818', '#DB7417', '#DA7015', '#D96C13', '#D86811', '#D7640E', '#D6600C']),
  count: freeze(['#F4F0E7', '#EEEDE5', '#E8EBE3', '#E3E8E1', '#DDE5DF', '#D7E3DD', '#D1E0DB', '#CBDDD9', '#C5DAD7', '#C0D8D6', '#BAD5D4', '#B4D2D2', '#AED0D0', '#A8CDCE', '#A2CACC', '#9CC8CA', '#96C5C8', '#90C2C6', '#8ABFC4', '#83BDC2', '#7DBAC0',
    '#78B3BC', '#73ADB8', '#6EA7B4', '#69A0B0', '#649AAC', '#5F93A8', '#5A8DA4', '#5587A0', '#50809C', '#4C7A98', '#477494', '#436E90', '#3E688C', '#3A6288', '#355C84', '#315680', '#2D507C', '#294A78', '#254474', '#213E70']),
  'density.household': freeze(['#FFF2E4', '#FFEDE1', '#FFE7DD', '#FEE2DA', '#FEDCD7', '#FDD7D3', '#FDD1D0', '#FCCCCD', '#FCC7CA', '#FBC1C6', '#FABCC3', '#F9B6C0', '#F8B1BD', '#F7ABB9', '#F6A6B6', '#F5A0B3', '#F49BB0', '#F395AD', '#F28FA9', '#F08AA6', '#EF84A3',
    '#EE819D', '#EE7F98', '#ED7C92', '#EC7A8C', '#EB7787', '#EB7481', '#EA727B', '#E96F75', '#E86C70', '#E8696A', '#E76664', '#E6635D', '#E56057', '#E45D51', '#E35A4A', '#E35743', '#E2543B', '#E15033', '#E04D2A', '#DF491F']),
});
export const SCALE_VERSIONS = freeze({
  'density.area': '554812a7c19107b3a9b8658ba541fc8e13519cb19708e885a425f32d5b30f101',
  count: '4ff5c1fb4be71ecd13c48685b38371b528bcd4ce369ce964a75354c2eb4d0980',
  'density.household': '4219491ca990af391a4d5320183601149b86bc19b0cc4da5a575c95673d2c843',
});
export const STEPS = 41;
const make = (scaleId, from, to, ticks) => freeze({scaleId, lut: LUTS[scaleId], from, to, ticks: freeze(ticks),
  indexOf: v => Math.max(0, Math.min(STEPS - 1, Math.round((Math.log(v / from) / Math.log(to / from)) * (STEPS - 1)))),
  colour(v) { return v > 0 ? this.lut[this.indexOf(v)] : null; }});
/** People per km² of a small square (inside a province): 100 and fewer to 30,000 and more. */
export const DENSITY = make('density.area', 100, 30000, [100, 1000, 5000, 30000]);
/** People per km² of a square of the country: 3 and fewer to 10,000 and more. */
export const COUNTRY_DENSITY = make('density.area', 3, 10000, [3, 100, 1000, 10000]);
/** People of one building: 1 and fewer to 100 and more. */
export const PEOPLE = make('count', 1, 100, [1, 3, 10, 30, 100]);
/** People per building counted as a home: 1.5 and fewer to 8 and more. */
export const PER_HOME = make('density.household', 1.5, 8, [1.5, 2, 3, 5, 8]);

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
/** Legend markup of a scale: its 41 samples in order with the ticks at their own samples; `name` says it in words. */
export function rampLegendHTML(scale, format, name) {
  const cells = scale.lut.map(c => `<i style="background:${c}"></i>`).join(''), last = scale.ticks.length - 1;
  const ticks = scale.ticks.map((t, i) => `<span class="ramp-tick${i === 0 ? ' is-start' : i === last ? ' is-end' : ''}" style="left:${(((scale.indexOf(t) + 0.5) / STEPS) * 100).toFixed(2)}%">${i === 0 ? '≤ ' : i === last ? '≥ ' : ''}${esc(format(t))}</span>`).join('');
  return `<span class="legend-ramp" role="img" aria-label="${esc(name)}"><span class="ramp-bar" aria-hidden="true">${cells}</span><span class="ramp-ticks" aria-hidden="true">${ticks}</span></span>`;
}
