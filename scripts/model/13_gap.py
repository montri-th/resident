#!/usr/bin/env python3
"""CityMETER · Resident — subdistricts whose Building V4 is all but empty: their people stay out of the buildings and are
spread evenly over the 3″ cells of their residential land (OpenStreetMap landuse=residential, at least 5 cells), or over the
whole subdistrict without it. out/cells/<PROV>.npz gets those cells (homes = 0); out/gaps.json says which way was used."""
import json, os, subprocess, sys
import numpy as np, shapely
from shapely.strtree import STRtree
W = os.environ.get('RES_WORK', 'work'); OUT = f'{W}/out'; COLS, ROWS, CELL = 10800, 19200, 1 / 1200
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from importlib import import_module
co = import_module('11_compute')
calc = json.load(open(f'{OUT}/areas_calc.json')); land = np.load(f'{W}/osm/land.npz', allow_pickle=True)
res = shapely.from_wkb(land['wkb'][land['cls'] == 1]); tree = STRtree(res); out = {}
for p, rows in calc.items():
    gaps = [(j, r) for j, r in enumerate(rows) if r['gap']]
    if not gaps: continue
    f = f'{W}/frames/{p}.json'
    if not os.path.exists(f): subprocess.run(['curl', '-sf', '-o', f, f'https://raw.githubusercontent.com/montri-th/pharmacy/main/data/frames/{p}.json'], check=True)
    geo = {x['properties']['id']: shapely.geometry.shape(x['geometry']) for x in json.load(open(f))['areas']['features']}
    c = np.load(f'{OUT}/cells/{p}.npz'); parts = {k: [c[k][~np.isin(c['sd'], [j for j, _ in gaps])]] for k in c.files}
    for j, r in gaps:
        g = shapely.make_valid(geo[r['code']]); w, s, e, n = g.bounds
        cols = np.arange(int((w - 97) / CELL), int((e - 97) / CELL) + 1); rws = np.arange(int((21 - n) / CELL), int((21 - s) / CELL) + 1)
        cc, rr = [a.ravel() for a in np.meshgrid(cols, rws)]; pts = shapely.points(97 + (cc + .5) * CELL, 21 - (rr + .5) * CELL)
        inside = shapely.contains(g, pts); cc, rr, pts = cc[inside], rr[inside], pts[inside]
        near = res[tree.query(g, predicate='intersects')]; way = 'residential land (OpenStreetMap)'
        k = shapely.contains(shapely.union_all(shapely.make_valid(near)), pts) if len(near) else np.zeros(len(pts), bool)
        if k.sum() < 5: k[:] = True; way = 'whole subdistrict'
        cell = np.sort((rr[k].astype(np.int64)) * COLS + cc[k]); t = co.tenths(np.full(len(cell), r['pop'] / len(cell)), r['pop'])
        parts['sd'].append(np.full(len(cell), j, np.int32)); parts['cell'].append(cell); parts['tenths'].append(t); parts['homes'].append(np.zeros(len(cell), np.int32))
        out[r['code']] = {'province': p, 'people': r['pop'], 'buildings': r['buildings'], 'homes': r['homes'], 'way': way, 'cells': len(cell)}
    a = {k: np.concatenate(v) for k, v in parts.items()}; o = np.lexsort((a['cell'], a['sd'])); np.savez(f'{OUT}/cells/{p}.npz', **{k: v[o] for k, v in a.items()})
json.dump(out, open(f'{OUT}/gaps.json', 'w'), ensure_ascii=False, indent=1)
ways = {}
for v in out.values(): w = ways.setdefault(v['way'], [0, 0]); w[0] += 1; w[1] += v['people']
print(len(out), 'subdistricts without usable buildings ·', f"{sum(v['people'] for v in out.values()):,} people ·", ways)
