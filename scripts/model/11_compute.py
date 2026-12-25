#!/usr/bin/env python3
"""CityMETER · Resident — the national computation: people of every subdistrict shared over its homes.

people(building) = P(subdistrict) × weight(building) / Σ weight(subdistrict)      (09_rules.py; closes on P exactly)
P = registered people of November 2026 (popCount of Building V4 = t_tot of the register).
A subdistrict whose Building V4 is all but empty (GAP) keeps its people out of the buildings: they are spread over its
residential land (OpenStreetMap) or, without any, its whole area, and every figure says so.

in:  out/e/<PROV>.npz · out/tables.json · out/evidence_tags.json · population/data/subdistricts/<PROV>.json (ages)
out: out/r/<PROV>.npz (people, cls, why, home, weight per building) · out/areas_calc.json · out/cells/<PROV>.npz
"""
import glob, json, math, os, sys, time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from importlib import import_module
ru = import_module('09_rules')
W = os.environ.get('RES_WORK', 'work'); OUT = f'{W}/out'
POPD = os.environ.get('RES_POPULATION', '../population') + '/data/subdistricts'
# 3 arc-second cells from 97°E 21°N, rows south, columns east
LON0, LAT0, CELL, COLS, ROWS = 97.0, 21.0, 1 / 1200, 10800, 19200
GAP_PEOPLE_PER_HOME = 25.0; GAP_MAX_HOMES = 1500
tb = json.load(open(f'{OUT}/tables.json')); tags = json.load(open(f'{OUT}/evidence_tags.json'))
SD = {}
for s in tb['subdistricts']: SD.setdefault(s['prov'], []).append(s)
CLS = [1, 2, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22]
FLOOR_STEPS = [(1, 2), (3, 4), (5, 8), (9, 999)]

def ages(p):
    out = {}
    for k, a in json.load(open(f'{POPD}/{p}.json'))['areas'].items():
        if '/S/' in k and a.get('pyr') and a['pyr'][-1]:
            v = np.array(a['pyr'][-1], float); v = v[:21] + v[21:]
            out[k.split('/')[-1]] = [float(v[:3].sum()), float(v[3:12].sum()), float(v[12:].sum())]
    return out

def tenths(x, total):
    """x ≥ 0 summing to total → integers in tenths summing to 10·total (largest remainders)"""
    y = x * 10; f = np.floor(y); need = int(round(total * 10 - f.sum()))
    if need > 0: f[np.argsort(-(y - f), kind='stable')[:need]] += 1
    return f.astype(np.int64)

def run(p):
    t0 = time.time(); a = np.load(f'{OUT}/e/{p}.npz'); e = {k: a[k] for k in a.files}
    r = ru.classify(e, tags); sd = e['sd']; n = len(SD[p]); N = len(sd)
    pop = np.array([s['pop'] or 0 for s in SD[p]], float)
    sw = np.bincount(sd, r['weight'], n); homes = np.bincount(sd, (r['home'] > 0).astype(float), n)
    raw = e['area'].astype(float) * np.maximum(e['floor'], 1); sg = np.bincount(sd, raw, n)
    cnt = np.bincount(sd, None, n)
    gap = (pop > 0) & ((sw <= 0) | ((pop > GAP_PEOPLE_PER_HOME * homes) & (homes < GAP_MAX_HOMES)))
    share = np.where(gap | (sw <= 0), 0, pop / np.maximum(sw, 1e-9))
    people = r['weight'] * share[sd]
    prod = raw * (pop / np.maximum(sg, 1e-9))[sd]                       # the Building page's way, for comparison
    np.savez(f'{OUT}/r/{p}.npz', people=people.astype(np.float32), prod=prod.astype(np.float32), cls=r['cls'].astype(np.int8), why=r['why'], home=r['home'].astype(np.float32),
             weight=r['weight'].astype(np.float32), floors=r['floors'].astype(np.int16), shops=r['shops'].astype(np.int16), flat=r['flat'])
    # cells: one record per subdistrict and cell
    col = np.floor((e['lon'] - LON0) / CELL).astype(np.int64); row = np.floor((LAT0 - e['lat']) / CELL).astype(np.int64)
    h = people > 0; key = sd[h].astype(np.int64) * (ROWS * COLS) + row[h] * COLS + col[h]
    uk, inv = np.unique(key, return_inverse=True); cp = np.bincount(inv, people[h], len(uk)); ch = np.bincount(inv, None, len(uk))
    cs = (uk // (ROWS * COLS)).astype(np.int32); cc = (uk % (ROWS * COLS)).astype(np.int64)
    t10 = np.zeros(len(uk), np.int64)
    for s in np.unique(cs):
        i = np.nonzero(cs == s)[0]; t10[i] = tenths(cp[i], pop[s])
    np.savez(f'{OUT}/cells/{p}.npz', sd=cs, cell=cc, tenths=t10, homes=ch.astype(np.int32))
    ag = ages(p); rows = []
    byc = {c: (np.bincount(sd[r['cls'] == c], None, n), np.bincount(sd[r['cls'] == c], r['gfa'][r['cls'] == c], n), np.bincount(sd[r['cls'] == c], prod[r['cls'] == c], n)) for c in CLS}
    fl = [np.bincount(sd, people * ((r['floors'] >= lo) & (r['floors'] <= hi)), n) for lo, hi in FLOOR_STEPS]
    condo = np.bincount(sd, people * (r['why'] == ru.WHY['condo']), n)
    osm = np.bincount(sd, None, n) * 0 + np.bincount(sd, (e['bc'] > 0).astype(float), n)
    for j, s in enumerate(SD[p]):
        rows.append({'code': s['code'], 'pop': int(pop[j]), 'buildings': int(cnt[j]), 'homes': int(homes[j]), 'weight': round(float(sw[j]), 3), 'gfa': round(float(sg[j]), 1),
                     'homeGfa': round(float(np.bincount(sd, r['home'], n)[j]), 1) if False else 0, 'gap': bool(gap[j]), 'cls': {str(c): [int(byc[c][0][j]), round(float(byc[c][1][j])), round(float(byc[c][2][j]), 1)] for c in CLS if byc[c][0][j]},
                     'floors': [round(float(x[j]), 1) for x in fl], 'condo': round(float(condo[j]), 1), 'ages': ag.get(s['code'])})
    hg = np.bincount(sd, r['home'], n)
    for j, x in enumerate(rows): x['homeGfa'] = round(float(hg[j]), 1)
    print(f"{p} buildings {N:,} homes {int(homes.sum()):,} people {pop.sum():,.0f} placed {people.sum():,.0f} gap {int(gap.sum())} · cells {len(uk):,} · max per building {people.max():.0f} · {time.time() - t0:.1f}s", flush=True)
    return rows

if __name__ == '__main__':
    os.makedirs(f'{OUT}/r', exist_ok=True); os.makedirs(f'{OUT}/cells', exist_ok=True)
    ps = sys.argv[1:] or sorted(os.path.basename(f)[:3] for f in glob.glob(f'{OUT}/e/*.npz'))
    f = f'{OUT}/areas_calc.json'; d = json.load(open(f)) if os.path.exists(f) and sys.argv[1:] else {}
    for p in ps: d[p] = run(p)
    json.dump(d, open(f, 'w'), ensure_ascii=False)
