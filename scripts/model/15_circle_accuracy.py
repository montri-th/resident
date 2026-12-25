#!/usr/bin/env python3
"""How close a circle counted from 3″ cells by quarters is to one counted building by building: 500 retail places drawn at random
from Shopping Center, less those within 5.2 km of a subdistrict without a building table. → out/circle_accuracy.json"""
import glob, json, os
import numpy as np
W = os.environ.get('RES_WORK', 'work'); O = f'{W}/out'; h = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../data/method.json'))); gaps = {int(c) for c in h['gaps']}
import sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from importlib import import_module; SD = import_module('10_holdout').SD
lon, lat, pp, C, T, G = [], [], [], [], [], []
for p in sorted(SD):
    e = np.load(f'{O}/e/{p}.npz'); r = np.load(f'{O}/r/{p}.npz'); m = r['people'] > 0; lon.append(e['lon'][m].astype(float)); lat.append(e['lat'][m].astype(float)); pp.append(r['people'][m].astype(float))
    c = np.load(f'{O}/cells/{p}.npz'); C.append(c['cell'].astype(np.int64)); T.append(c['tenths'] / 10); code = np.array([int(s['code']) for s in SD[p]])[c['sd']]; G.append(np.isin(code, list(gaps)))
lon, lat, pp, C, T, G = map(np.concatenate, (lon, lat, pp, C, T, G)); o = np.argsort(lat); lon, lat, pp = lon[o], lat[o], pp[o]
gc = np.unique(C[G]); gla, glo = 21 - (gc // 10800 + .5) / 1200, 97 + (gc % 10800 + .5) / 1200
u, inv = np.unique(C, return_inverse=True); T = np.bincount(inv, T, len(u)); C = u; row, col = C // 10800, C % 10800; KY = 110574.0
rows = json.load(open(os.environ.get('RES_SHOPPINGCENTER', '../shoppingcenter') + '/data/venues.json'))['rows']; P = [(r['lat'], r['lon']) for r in rows if isinstance(r.get('lat'), (int, float)) and r.get('group') in ('mall', 'community', 'hoststore', 'market')]
pick = [P[i] for i in np.random.default_rng(7).choice(len(P), 500, replace=False)]
pick = [(a, b) for a, b in pick if not (((gla - a) * KY) ** 2 + ((glo - b) * 111320 * np.cos(np.radians(a))) ** 2 < 5200 ** 2).any()]
def truth(la, lo, R):
    a, b = np.searchsorted(lat, [la - R / KY, la + R / KY]); x = (lon[a:b] - lo) * 111320 * np.cos(np.radians(la)); y = (lat[a:b] - la) * KY; return pp[a:b][x * x + y * y <= R * R].sum()
def cells(la, lo, R):
    a, b = np.searchsorted(C, [(int((21 - la - R / KY) * 1200) - 1) * 10800, (int((21 - la + R / KY) * 1200) + 2) * 10800]); w = np.zeros(b - a); kx = 111320 * np.cos(np.radians(la))
    for fy in (.25, .75):
        for fx in (.25, .75): w += ((97 + (col[a:b] + fx) / 1200 - lo) * kx) ** 2 + ((21 - (row[a:b] + fy) / 1200 - la) * KY) ** 2 <= R * R
    return (T[a:b] * w).sum() / 4
out = {}
for R in (400, 800, 1000, 2000, 3000, 5000):
    t = np.array([truth(a, b, R) for a, b in pick]); c = np.array([cells(a, b, R) for a, b in pick]); k = t >= 200; e = np.abs(c[k] / t[k] - 1) * 100
    out[str(R)] = {'places': int(k.sum()), 'median': round(float(np.median(e)), 2), 'p90': round(float(np.quantile(e, .9)), 2), 'max': round(float(e.max()), 1), 'bias': round(float(np.mean(c[k] / t[k] - 1) * 100), 2)}; print(R, out[str(R)])
json.dump({'places': len(pick), 'peopleAtLeast': 200, 'unit': '%', 'radii': out}, open(f'{O}/circle_accuracy.json', 'w'), indent=1)
