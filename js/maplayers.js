/**
 * CityMETER · Resident — the map's own layers and labels (the family's, from Company and Administrative Area).
 *
 * Three outline sources, each promoted on `id` (public area codes): the 77 provinces
 * (../administrativearea/data/provinces.geojson), and the districts and subdistricts of the open province
 * (../pharmacy/data/frames/<PROVINCE>.json, the family's outlines of all 7,436 subdistricts). Fills take their colour
 * from feature-state (`fill`, a sample of the reading's LDS scale, the same HEX on both themes, opacity 1). In 3D the
 * level on view rises as columns with the same colours; the height is the number of people.
 *
 * EVID-05 states: `nodata` takes the hatch, `soft` (a projection withheld because its class misses the test) the soft
 * surface with a dashed line. Fills sit above the ground and under the basemap's water lines, roads and labels.
 */
import {DATA_FILL_BEFORE} from './shell/map-style.js';
import {LOOK} from './look.js';

/** Two levels above the map's deepest zoom: MapLibre 5.6.2 stops drawing when a tilted map overscales GeoJSON tiles far past their own. */
export const GEOJSON_MAXZOOM = 24;
export const SOURCES = Object.freeze({provinces: 'rs-provinces', districts: 'rs-districts', units: 'rs-units'});
const KEYS = Object.freeze(Object.keys(SOURCES));
const layer = (key, part) => `${SOURCES[key].slice(0, -1)}-${part}`;
export const fillLayers = key => [layer(key, 'fill'), layer(key, 'nodata')];
export const columnLayer = key => layer(key, '3d');
const HATCH = 'rs-nodata-hatch';
const EMPTY = {type: 'FeatureCollection', features: []};

export function cssVar(name, fallback = '') {
  const value = typeof getComputedStyle === 'function' && typeof document !== 'undefined' ? getComputedStyle(document.documentElement).getPropertyValue(name).trim() : '';
  return value || fallback;
}

/** 135° hatch (EVID-05 no_data): data-no-data ground with border-emphasis strokes, 8 px tile. */
export function hatchImage(ground = '#D5DAD6', stroke = '#7D877F', size = 8) {
  const parse = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const inks = [parse(ground), parse(stroke)], data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) data.set([...inks[((x + y) % size) < 1.5 ? 1 : 0], 255], (y * size + x) * 4);
  return {width: size, height: size, data};
}

const on = (key, yes, no) => ['case', ['boolean', ['feature-state', key], false], yes, no];
const width = (a, b, c) => ['interpolate', ['linear'], ['zoom'], 5, a, 9, b, 14, c];

/** Add the sources and layers to a loaded style (called again after every theme change). */
export function installLayers(map, {provinces, frame = null}) {
  const before = map.getLayer(DATA_FILL_BEFORE) ? DATA_FILL_BEFORE : undefined;
  if (!map.hasImage(HATCH)) map.addImage(HATCH, hatchImage(cssVar('--data-no-data', '#D5DAD6'), cssVar('--data-zero-outline', '#7D877F')));
  const line = cssVar('--border-emphasis', '#7D877F'), hover = cssVar('--map-hover-stroke', '#347DA8'), selected = cssVar('--map-selected-stroke', '#176B82'), ink = cssVar('--text-primary', '#182327');
  const data = {provinces, districts: frame?.districts, units: frame?.areas};
  for (const key of KEYS) map.addSource(SOURCES[key], {type: 'geojson', data: data[key] || EMPTY, promoteId: 'id', maxzoom: GEOJSON_MAXZOOM});
  const fill = ['coalesce', ['feature-state', 'fill'], 'rgba(0,0,0,0)'];
  for (const key of KEYS) {
    map.addLayer({id: layer(key, 'fill'), type: 'fill', source: SOURCES[key], paint: {'fill-color': fill, 'fill-opacity': on('filled', 1, 0)}}, before);
    map.addLayer({id: layer(key, 'nodata'), type: 'fill', source: SOURCES[key], paint: {'fill-pattern': HATCH, 'fill-opacity': on('nodata', 1, 0)}}, before);
  }
  for (const key of KEYS) {
    map.addLayer({id: layer(key, '3d'), type: 'fill-extrusion', source: SOURCES[key], layout: {visibility: 'none'},
      paint: {'fill-extrusion-color': fill, 'fill-extrusion-height': ['coalesce', ['feature-state', 'h'], 0], 'fill-extrusion-base': 0, 'fill-extrusion-opacity': LOOK.place.opacity, 'fill-extrusion-vertical-gradient': true}});
  }
  const lines = {units: width(0.3, 0.6, 1.2), districts: width(0.4, 1.2, 2), provinces: width(on('open', 1.6, 0.5), on('open', 2.6, 1.1), on('open', 3.4, 1.6))};
  for (const key of ['units', 'districts', 'provinces']) {
    map.addLayer({id: layer(key, 'line'), type: 'line', source: SOURCES[key], paint: {'line-color': key === 'units' ? line : on('open', ink, line), 'line-width': lines[key]}});
    map.addLayer({id: layer(key, 'soft'), type: 'line', source: SOURCES[key], paint: {'line-color': line, 'line-width': 1.4, 'line-dasharray': [2.5, 2], 'line-opacity': on('soft', 1, 0)}});
  }
  for (const key of KEYS) map.addLayer({id: layer(key, 'hover'), type: 'line', source: SOURCES[key], paint: {'line-color': hover, 'line-width': 2.6, 'line-opacity': on('hover', 1, 0)}});
  for (const key of KEYS) map.addLayer({id: layer(key, 'selected'), type: 'line', source: SOURCES[key], paint: {'line-color': selected, 'line-width': width(2.4, 3, 4.2), 'line-opacity': on('selected', 1, 0)}});
}

/** The districts and subdistricts of one province on the map (or none). */
export function setFrame(map, frame) {
  map.getSource(SOURCES.districts)?.setData(frame?.districts || EMPTY);
  map.getSource(SOURCES.units)?.setData(frame?.areas || EMPTY);
}

/** Paint one source: `fills` Map id → {fill, nodata, soft, h}; every id not listed is cleared. */
export function paintStates(map, key, ids, fills) {
  if (!map.getSource(SOURCES[key])) return;
  for (const id of ids) {
    const f = fills.get(id);
    map.setFeatureState({source: SOURCES[key], id}, {fill: f?.fill || null, filled: Boolean(f?.fill), nodata: Boolean(f?.nodata), soft: Boolean(f?.soft), h: f?.h || 0});
  }
}

/** Which source carries the reading, flat or as columns. The outlines of subdistricts stay hidden while districts are read. */
export function setLevel(map, key, columns) {
  const show = (id, visible) => { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none'); };
  for (const k of KEYS) {
    for (const id of fillLayers(k)) show(id, k === key && !columns);
    show(columnLayer(k), k === key && columns);
    show(layer(k, 'soft'), k === key);
  }
  show(layer('units', 'line'), key === 'units');
}

/** One feature-state flag on exactly one feature of a source (hover, selected, open); null clears it. */
export function flag(map, key, name, id, previous) {
  const source = SOURCES[key];
  if (!map.getSource(source)) return;
  if (previous != null && previous !== id) map.setFeatureState({source, id: previous}, {[name]: false});
  if (id != null) map.setFeatureState({source, id}, {[name]: true});
}

/**
 * HTML chips over the map (MapLibre does not shape Thai marks), laid out on every move: a chip that would cover another
 * chip, the toolbar, the legend or the map's own controls is not shown (the family's installAreaLabels).
 */
export function installAreaLabels(map, container, {onSelect, reservedBottom = () => 0, className = 'neighborhood-label', hostId = 'area-labels', hostLabel = '', verb = '', maxLabels = 40} = {}) {
  const host = document.createElement('div');
  host.id = hostId;
  host.className = 'area-labels';
  host.setAttribute('aria-label', hostLabel);
  container.append(host);
  let labels = [], frame = 0;
  const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

  function layout() {
    const wide = container.clientWidth, height = container.clientHeight - reservedBottom(), rect = container.getBoundingClientRect();
    const chrome = [...container.closest('.map-panel').querySelectorAll('.map-toolbar, .map-legend, .map-status, .map-aha, .maplibregl-ctrl-top-right')]
      .filter(e => e.offsetWidth && e.offsetHeight)
      .map(e => { const b = e.getBoundingClientRect(); return {left: b.left - rect.left - 4, right: b.right - rect.left + 4, top: b.top - rect.top - 4, bottom: b.bottom - rect.top + 4}; });
    const placed = [];
    let shown = 0;
    for (const e of labels) {
      const p = map.project(e.center);
      e.button.hidden = !(shown < maxLabels && p.x > 0 && p.x < wide && p.y > 48 && p.y < height);
      if (e.button.hidden) continue;
      e.size ||= {w: e.button.offsetWidth, h: e.button.offsetHeight};
      const {w, h} = e.size;
      let position = null;
      for (const [dx, dy] of [[0, 0], [0, -24], [0, 24], [-34, 0], [34, 0]]) {
        const x = p.x + dx, y = p.y + dy, box = {left: x - w / 2 - 4, right: x + w / 2 + 4, top: y - h / 2 - 3, bottom: y + h / 2 + 3};
        if (box.left < 4 || box.right > wide - 4 || box.top < 48 || box.bottom > height || placed.some(b => overlaps(box, b)) || chrome.some(b => overlaps(box, b))) continue;
        position = {x, y, box};
        break;
      }
      e.button.hidden = !position;
      if (position) { e.button.style.left = `${position.x}px`; e.button.style.top = `${position.y}px`; placed.push(position.box); shown++; }
    }
  }
  const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(layout); };

  /** items: [{id, name, value, title, quiet, selected, swatch, thai, center: [lng, lat]}] in priority order. */
  function update(items) {
    host.replaceChildren();
    labels = [];
    for (const a of items) {
      if (!Array.isArray(a.center)) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `area-label ${className}${a.selected ? ' is-selected' : ''}${a.quiet ? ' is-quiet' : ''}`;
      button.innerHTML = '<span class="label-name"></span><span class="label-count data-number" aria-hidden="true"></span>';
      button.querySelector('.label-name').textContent = a.name;
      const count = button.querySelector('.label-count');
      if (a.value) count.textContent = a.value; else count.remove();
      if (a.thai) { button.lang = 'th'; button.setAttribute('translate', 'no'); }
      button.setAttribute('aria-label', `${a.title} ${verb}`);
      button.title = a.title;
      button.setAttribute('aria-pressed', String(Boolean(a.selected)));
      if (a.swatch) button.style.setProperty('--label-swatch', a.swatch); else button.classList.add('no-swatch');
      button.onclick = () => onSelect?.(a.id);
      host.append(button);
      labels.push({button, center: a.center});
    }
    schedule();
  }
  map.on('move', schedule);
  map.on('resize', schedule);
  return {update, layout: schedule};
}
