#!/usr/bin/env python3
"""CityMETER · Resident — the figures of every area after a round (16_round.py): areas.json, subdistricts.json, method.json.
usage: 17_round_areas.py --data <published data dir> --round <out dir of 16_round.py> --to <data dir to write> [--check] [--record round.json]
Names, ages, land and the subdistricts without usable buildings stay as published. --check: every figure of a round without a place must be the published one.
0.2.0: two columns more. `labels`: buildings that are homes and nothing else, homes over a shop, other uses, unknown (22 m wide or more, or under
20 m², with nothing that says what they are); `overShops`: the people of homes over a shop."""
import argparse, glob, hashlib, json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from importlib import import_module
os.environ.setdefault('RES_WORK', 'work')
ap = argparse.ArgumentParser(); ap.add_argument('--data', required=True); ap.add_argument('--round', required=True); ap.add_argument('--to'); ap.add_argument('--check', action='store_true'); ap.add_argument('--record'); a = ap.parse_args()
OUT = os.environ['RES_WORK'] + '/out'; COLS = 10800; GROUPS = [(10, 11, 12, 19), (13, 20), (14, 15, 16, 18), (17,), (21,), (22,)]
tb = json.load(open(f'{OUT}/tables.json')); SD = {}
for s in tb['subdistricts']: SD.setdefault(s['prov'], []).append(s)
A = json.load(open(f'{a.data}/areas.json')); S = json.load(open(f'{a.data}/subdistricts.json')); M = json.load(open(f'{a.data}/method.json')); C = A['columns'][:10]; at = {c: i for i, c in enumerate(C)}


def km2(cell): lat = 21 - (cell // COLS + .5) / 1200; return (110.574 / 1200) * (111.32 / 1200) * np.cos(np.radians(lat))
def lived(cell, t, homes):
    if not len(cell): return 0.0, 0.0
    k = km2(cell); o = np.argsort(-t / k, kind='stable'); c = np.cumsum(t[o]); i = int(np.searchsorted(c, c[-1] / 2)); return float(k[homes > 0].sum()), float(k[o][:i + 1].sum())
def row(rs, cell, t, homes, land, ages):
    lv, hf = lived(cell, t, homes); cl = lambda r, c, i: (r['cls'].get(str(c)) or [0, 0])[i]
    out = [sum(cl(r, c, 0) for r in rs for c in g) for g in GROUPS]; by = [round(sum(cl(r, c, 1) for r in rs for c in g)) for g in GROUPS]
    return [sum(r['pop'] for r in rs), sum(r['homes'] for r in rs if not r['gap']), sum(r['buildings'] for r in rs), round(lv, 2), round(hf, 3), land, out, by, ages, sum(r['pop'] for r in rs if r['gap']),
            [sum(r['labels'][k] for r in rs) for k in range(4)], round(sum(r['trade'] for r in rs))]


areas, subs, allc, allt, allh, W, every = {}, {}, [], [], [], {}, []
for p in sorted(SD):
    z = np.load(f'{a.round}/{p}.npz'); sd, cell, t, hm = z['sd'], z['cell'], z['tenths'] / 10, z['homes']; R = json.load(open(f'{a.round}/{p}.json')); byd = {}; W[p] = np.array([R[s['code']]['w'] for s in SD[p]])
    for j, s in enumerate(SD[p]):
        i = sd == j; old = S['rows'][s['code']]; subs[s['code']] = old[:3] + row([R[s['code']]], cell[i], t[i], hm[i], old[3 + at['landKm2']], old[3 + at['ages']]); byd.setdefault(s['code'][:4], []).append(j)
    for d, js in byd.items():
        i = np.isin(sd, js); u, inv = np.unique(cell[i], return_inverse=True); old = A['areas'][f'{p}/D/{d}']
        areas[f'{p}/D/{d}'] = row([R[SD[p][j]['code']] for j in js], u, np.bincount(inv, t[i], len(u)), np.bincount(inv, hm[i], len(u)), old[at['landKm2']], old[at['ages']])
    u, inv = np.unique(cell, return_inverse=True); q = np.bincount(inv, t, len(u)); w = np.bincount(inv, hm, len(u)); old = A['areas'][p]; rs = [R[s['code']] for s in SD[p]]; every += rs
    areas[p] = row(rs, u, q, w, old[at['landKm2']], old[at['ages']]); allc.append(u); allt.append(q); allh.append(w)
u, inv = np.unique(np.concatenate(allc), return_inverse=True); old = A['areas']['TH']
areas['TH'] = row(every, u, np.bincount(inv, np.concatenate(allt), len(u)), np.bincount(inv, np.concatenate(allh), len(u)), old[at['landKm2']], old[at['ages']])


def score(V):
    """the test of 10_holdout.py: only the district totals are known"""
    tot = miss = 0.0; ape = []; per = {}
    for p, w in V.items():
        sds = SD[p]; pop = np.array([(s['pop'] or 0) if s['count'] else 0 for s in sds], float); dc = np.array([s['code'][:4] for s in sds]); t0 = m0 = 0.0
        for d in np.unique(dc):
            i = np.nonzero((dc == d) & (pop > 0))[0]
            if len(i) < 2 or w[i].sum() <= 0: continue
            e = np.abs(pop[i].sum() * w[i] / w[i].sum() - pop[i]); t0 += pop[i].sum(); m0 += e.sum() / 2; ape += list(e / pop[i])
        tot += t0; miss += m0; per[p] = m0 / max(t0, 1) * 100
    ape = np.array(ape); return {'misplaced': round(miss / tot * 100, 2), 'mdape': round(float(np.median(ape)) * 100, 2), 'p90': round(float(np.quantile(ape, .9)) * 100, 2), 'n': len(ape)}, per


full, per = score(W); TUNED = M['test']['tunedOn']; parts = {'all': full, 'tuned': score({p: W[p] for p in TUNED})[0], 'untouched': score({p: W[p] for p in sorted(W) if p not in TUNED})[0]}
bad = [k for k in areas if areas[k][:10] != A['areas'][k][:10]] + [k for k in subs if subs[k][:13] != S['rows'][k][:13]]
print('differs from the published figures:', len(bad), bad[:4], [areas.get(k, subs.get(k)) for k in bad[:1]]); print('TH', areas['TH']); print('test', parts, 'was', {k: M['test'][k]['homes'] for k in parts})
if a.check: sys.exit(1 if bad or any(parts[k]['misplaced'] != M['test'][k]['homes']['misplaced'] for k in parts) else 0)
if a.to:
    write = lambda n, d: open(f'{a.to}/{n}', 'w').write(json.dumps(d, ensure_ascii=False, separators=(',', ':')))
    A['columns'] = C + ['labels', 'overShops']; A['areas'] = {k: areas[k] for k in A['areas']}; S['columns'] = S['columns'][:13] + ['labels', 'overShops']; S['rows'] = {k: subs[k] for k in S['rows']}
    write('areas.json', A); write('subdistricts.json', S)
    for k in parts: M['test'][k]['homes'] = parts[k]
    for p in M['test']['provinces']: M['test']['provinces'][p][1] = round(per[p], 2)
    M['buildings']['buildings'] = areas['TH'][2]
    if a.record: M['round'] = json.load(open(a.record))
    files = {}
    for f in sorted(glob.glob(f'{a.to}/**/*', recursive=True)):
        n = os.path.relpath(f, a.to)
        if os.path.isfile(f) and n in M['files'] and n != 'method.json': b = open(f, 'rb').read(); files[n] = {'bytes': len(b), 'sha256': hashlib.sha256(b).hexdigest()}
    M['files'] = files; write('method.json', M); print('files', len(files))
