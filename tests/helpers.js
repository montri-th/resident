/** The page's state as js/app.js builds it, from the committed files. */
import {readFileSync} from 'node:fs';
const root = new URL('../', import.meta.url);
export const bytes = path => { const b = readFileSync(new URL(path, root)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
export const text = path => readFileSync(new URL(path, root), 'utf8');
export const read = path => JSON.parse(text(path));
export async function buildState() {
  const {createAreas} = await import('../js/areas.js'), {createFigures} = await import('../js/context.js');
  const method = read('data/method.json'), areasDoc = read('data/areas.json'), subsDoc = read('data/subdistricts.json'), areas = createAreas(areasDoc.names), by = {};
  for (const [code, row] of Object.entries(subsDoc.rows)) (by[row[2]] ||= {})[code] = row;
  for (const [p, list] of Object.entries(by)) areas.addProvince(p, list);
  return {at: 'TH', show: 'cells', how: 'homes', by: 'district', pin: null, radius: 1000, picking: false, circle: null, picked: null, tab: 'areas', tableOpen: false, method, areas, subsReady: true, figures: createFigures({areas: areasDoc, subdistricts: subsDoc})};
}
export const plain = html => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
