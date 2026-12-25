/**
 * CityMETER · Resident — the cells as a picture (canvas) for the map.
 *
 * A cell is 3″ (about 93 × 90 m) inside a province and 60″ (about 1.85 × 1.8 km) for the country. Zoomed out, `factor` cells a
 * side are added into one, so every pixel on the screen stands for all the people under it. The colour is people per km² of
 * the painted square on the density scale of its grid (js/scales.js). A square without anyone is left empty: the ground shows, never a colour.
 *
 * Longitude is linear on the map and latitude is not, so the picture's rows are spaced on the Mercator axis and each takes the
 * cell row under its middle.
 */
import {COUNTRY_DENSITY, DENSITY} from './scales.js';
import {COUNTRY_CELLS} from './model.js';

const mercator = lat => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const latOf = y => (2 * Math.atan(Math.exp(y)) - Math.PI / 2) * 180 / Math.PI;
export const cellKm2 = (grid, lat, factor = 1) => (grid.step * factor * 110.574) * (grid.step * factor * 111.32 * Math.cos((lat * Math.PI) / 180));

/** Squares of `factor` cells a side: {cells: Map(key → people), box: [col0, row0, col1, row1]} (row and column of the squares). */
export function squares(lists, grid, factor = 1) {
  const cols = Math.ceil(grid.cols / factor), out = new Map(), box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const {cell, people} of lists) for (let i = 0; i < cell.length; i++) {
    const row = Math.floor(cell[i] / grid.cols), r = Math.floor(row / factor), c = Math.floor((cell[i] - row * grid.cols) / factor), k = r * cols + c;
    out.set(k, (out.get(k) || 0) + people[i]);
    if (c < box[0]) box[0] = c; if (r < box[1]) box[1] = r; if (c > box[2]) box[2] = c; if (r > box[3]) box[3] = r;
  }
  return {cells: out, box, cols, factor};
}

/** The density scale of a grid: the country's squares have their own. */
export const scaleOf = grid => (grid === COUNTRY_CELLS ? COUNTRY_DENSITY : DENSITY);
const rgb = DENSITY.lut.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
/**
 * RGBA picture of the squares: {width, height, data, coordinates: the four corners for a MapLibre image, clockwise from the
 * north-west}. Null when there is nothing to paint.
 */
export function picture(lists, grid, factor = 1) {
  const s = squares(lists, grid, factor), scale = scaleOf(grid);
  if (!s.cells.size) return null;
  const [c0, r0, c1, r1] = s.box, step = grid.step * factor, west = grid.lon0 + c0 * step, east = grid.lon0 + (c1 + 1) * step, north = grid.lat0 - r0 * step, south = grid.lat0 - (r1 + 1) * step;
  const top = mercator(north), bottom = mercator(south), perPixel = (step * Math.PI) / 180, width = c1 - c0 + 1, height = Math.max(1, Math.round((top - bottom) / perPixel));
  const data = new Uint8ClampedArray(width * height * 4), rows = new Map();
  for (const [k, people] of s.cells) { const r = Math.floor(k / s.cols); if (!rows.has(r)) rows.set(r, []); rows.get(r).push([k - r * s.cols - c0, people]); }
  for (let y = 0; y < height; y++) {
    const lat = latOf(top - ((y + 0.5) / height) * (top - bottom)), r = Math.floor((grid.lat0 - lat) / step), list = rows.get(r);
    if (!list) continue;
    const km2 = cellKm2(grid, grid.lat0 - (r + 0.5) * step, factor);
    for (const [x, people] of list) { const [R, G, B] = rgb[scale.indexOf(people / km2)], o = (y * width + x) * 4; data[o] = R; data[o + 1] = G; data[o + 2] = B; data[o + 3] = 255; }
  }
  return {width, height, data, coordinates: [[west, north], [east, north], [east, south], [west, south]]};
}
/** How many cells a side one painted square takes at a zoom, so that a square is not much smaller than a pixel. */
export function factorAt(zoom, grid, lat = 14) {
  const pixel = (40075016.7 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom), need = pixel / (grid.step * 110574);
  return [1, 2, 3, 5].find(f => need <= f * 1.6) ?? 8;
}
/** A circle of radiusM round a point as a lon/lat ring. */
export function circleRing([lon, lat], radiusM, sides = 96) {
  const ky = 110574, kx = 111320 * Math.cos((lat * Math.PI) / 180);
  return Array.from({length: sides + 1}, (_, i) => { const a = (i % sides) * 2 * Math.PI / sides; return [lon + (Math.cos(a) * radiusM) / kx, lat + (Math.sin(a) * radiusM) / ky]; });
}
