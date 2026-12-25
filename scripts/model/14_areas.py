#!/usr/bin/env python3
"""CityMETER · Resident — the figures of every area, the test and the record of the release.
usage: 14_areas.py <data dir>   (after 11_compute, 13_gap and 12_pack)
→ areas.json (country, provinces, districts) · subdistricts.json · method.json (rules, test, sources, files with SHA-256)"""
import glob, hashlib, json, os, sys, time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from importlib import import_module
h = import_module('10_holdout'); ru = h.ru
W = os.environ.get('RES_WORK', 'work'); OUT = f'{W}/out'; dst = sys.argv[1]
calc = json.load(open(f'{OUT}/areas_calc.json')); gaps = json.load(open(f'{OUT}/gaps.json')); names = json.load(open(os.environ.get('RES_POPULATION', '../population') + '/data/areas.json'))['names']
GROUPS = [(10, 11, 12, 19), (13, 20), (14, 15, 16, 18), (17,), (21,), (22,)]
COLUMNS = ['people', 'homes', 'buildings', 'livedKm2', 'halfKm2', 'landKm2', 'out', 'outByArea', 'ages', 'gap']
TUNED = ['BKK', 'CBI', 'CMI', 'KKN', 'NBI', 'NMA', 'NPT', 'PKT', 'PTE', 'RYG', 'SKA', 'SKN', 'SPK']
COLS = 10800

def km2(cell): lat = 21 - (cell // COLS + .5) / 1200; return (110.574 / 1200) * (111.32 / 1200) * np.cos(np.radians(lat))
def lived(cell, t, homes):
    """km² of the cells with a home that has people (cells people are only spread over do not count), and of the fewest cells that hold half of the people"""
    if not len(cell): return 0.0, 0.0
    a = km2(cell); o = np.argsort(-t / a, kind='stable'); c = np.cumsum(t[o]); i = int(np.searchsorted(c, c[-1] / 2)); return float(a[homes > 0].sum()), float(a[o][:i + 1].sum())
def row(rs, cell, t, homes, land):
    lv, hf = lived(cell, t, homes)
    out = [sum(r['cls'].get(str(c), [0])[0] for r in rs for c in g) for g in GROUPS]; by = [round(sum(r['cls'].get(str(c), [0, 0, 0])[2] for r in rs for c in g)) for g in GROUPS]
    ag = [round(sum((r['ages'] or [0, 0, 0])[k] for r in rs)) for k in range(3)]; g = [r for r in rs if r['gap']]
    return [sum(r['pop'] for r in rs), sum(r['homes'] for r in rs if not r['gap']), sum(r['buildings'] for r in rs), round(lv, 2), round(hf, 3), round(land / 1e6, 2), out, by, ag, sum(r['pop'] for r in g)]

subs, areas, allc, allt, allh = {}, {}, [], [], []; land_of = {}
POP = os.environ.get('RES_POPULATION', '../population') + '/data/subdistricts'      # English names: the building table's, else the ones the Population demo found
for s in h.tb['subdistricts']: land_of[s['code']] = s['areaSqm'] or 0
for p in sorted(calc):
    z = np.load(f'{OUT}/cells/{p}.npz'); sd, cell, t, hm = z['sd'], z['cell'], z['tenths'] / 10, z['homes']
    byd = {}; en = {k.split('/')[-1]: a.get('en') or '' for k, a in json.load(open(f'{POP}/{p}.json'))['areas'].items() if '/S/' in k}
    for j, (s, r) in enumerate(zip(h.SD[p], calc[p])):
        i = sd == j; subs[s['code']] = [s['th'], s['en'] or en.get(s['code'], ''), p] + row([r], cell[i], t[i], hm[i], land_of[s['code']]); byd.setdefault(s['code'][:4], []).append(j)
    for d, js in byd.items():
        i = np.isin(sd, js); u, inv = np.unique(cell[i], return_inverse=True)
        areas[f'{p}/D/{d}'] = row([calc[p][j] for j in js], u, np.bincount(inv, t[i], len(u)), np.bincount(inv, hm[i], len(u)), sum(land_of[h.SD[p][j]['code']] for j in js))
    u, inv = np.unique(cell, return_inverse=True); q = np.bincount(inv, t, len(u)); w = np.bincount(inv, hm, len(u)); areas[p] = row(calc[p], u, q, w, sum(land_of[s['code']] for s in h.SD[p])); allc.append(u); allt.append(q); allh.append(w)
u, inv = np.unique(np.concatenate(allc), return_inverse=True)
areas['TH'] = row([r for p in calc for r in calc[p]], u, np.bincount(inv, np.concatenate(allt), len(u)), np.bincount(inv, np.concatenate(allh), len(u)), sum(land_of.values()))

# the test: only district totals known, every subdistrict predicted
WAYS = {'land': 'land area', 'area': 'floor area, every building', 'homesArea': 'floor area, homes only', 'root': '√ floor area, every building', 'homes': '√ floor area, homes only (this method)'}
V = {k: {} for k in WAYS}
for p in sorted(calc):
    e = h.load(p); r = np.load(f'{OUT}/r/{p}.npz'); n = len(h.SD[p]); raw = e['area'].astype(float) * np.maximum(e['floor'], 1); sd = e['sd']
    V['land'][p] = np.array([s['areaSqm'] or 0 for s in h.SD[p]], float); V['area'][p] = np.bincount(sd, raw, n); V['homesArea'][p] = np.bincount(sd, r['home'], n); V['root'][p] = np.bincount(sd, raw ** .5, n); V['homes'][p] = np.bincount(sd, r['weight'], n)
def pooled(ps): return {k: {a: round(b, 2) for a, b in h.score({p: V[k][p] for p in ps}).items() if a != 'per'} for k in WAYS}
full = {k: h.score(V[k]) for k in WAYS}; rest = [p for p in sorted(calc) if p not in TUNED]
test = {'question': 'Only the total of each district is known: which subdistrict does each way put its people in?', 'misplaced': 'share of people put in the wrong subdistrict, %', 'ways': WAYS,
        'all': pooled(sorted(calc)), 'tuned': pooled([p for p in TUNED if p in calc]), 'untouched': pooled(rest), 'tunedOn': TUNED,
        'provinces': {p: [round(full['area']['per'][p], 2), round(full['homes']['per'][p], 2)] for p in full['homes']['per']}}

os.makedirs(dst, exist_ok=True)
def write(name, doc): open(f'{dst}/{name}', 'w').write(json.dumps(doc, ensure_ascii=False, separators=(',', ':')))
write('areas.json', {'schema': 'citymeter-resident-areas/1', 'asOf': '2026-11', 'columns': COLUMNS, 'names': {k: v for k, v in names.items()}, 'areas': areas})
write('subdistricts.json', {'schema': 'citymeter-resident-subdistricts/1', 'asOf': '2026-11', 'columns': ['th', 'en', 'province'] + COLUMNS, 'rows': subs})
files = {}
for f in sorted(glob.glob(f'{dst}/**/*', recursive=True)):
    n = os.path.relpath(f, dst)
    if os.path.isfile(f) and n != 'method.json': b = open(f, 'rb').read(); files[n] = {'bytes': len(b), 'sha256': hashlib.sha256(b).hexdigest()}
P = ru.P; ring = {{14: 'government', 15: 'health', 16: 'school', 17: 'worship'}[k]: v for k, v in P['RING'].items()}
pins = json.load(open(f'{W}/fam/pins.json'))
write('method.json', {'schema': 'citymeter-resident-method/1', 'rules': 'resident-rules/1', 'people': {'measure': 'registered people (t_tot) of every subdistrict', 'period': '2026-11', 'source': 'Civil registration, Department of Provincial Administration, via CityMETER production'},
    'buildings': {'source': 'CityMETER Building V4 (3D-GloBFP, CC BY 4.0, with Open Buildings v3 where it has none), production API', 'readOn': '2026-12-25', 'zoom': 12, 'buildings': areas['TH'][2]},
    'evidence': {'openstreetmap': {'file': 'Geofabrik thailand-261224.osm.pbf', 'sha256': 'b35330c2ef9438ebd4f2cae90680e1a3f560be61a5a8bf0de9f2a32817d580ed', 'dataTo': '2026-12-24T21:21:14Z', 'licence': 'ODbL 1.0, © OpenStreetMap contributors'},
                 'family': {k: v['commit'][:7] for k, v in sorted(pins.items())}},
    'parameters': {'floorsCap': P['CAPS'], 'ring': ring, 'wideM': P['WIDE_M'], 'smallM2': P['SMALL_M2'], 'shopM2': P['SHOP_M2'], 'oneFloorShopM2': P['ONE_FLOOR_SHOP_M2'], 'gamma': P['GAMMA'], 'kappa': P['KAPPA'], 'podiumFloors': P['PODIUM_FLOORS'], 'towerM2': P['TOWER_M2'], 'tallFloors': P['TALL'][0], 'tallShare': P['TALL'][1]},
    'test': test, 'gaps': gaps, 'cells': {'inside': '3 arc-seconds from 97°E 21°N, 10800 columns', 'country': '60 arc-seconds from 97°E 21°N, 540 columns'}, 'files': files})
a = areas['TH']; print('TH', a); print({k: v['misplaced'] for k, v in test['all'].items()}, 'untouched', {k: v['misplaced'] for k, v in test['untouched'].items()}, 'n', test['all']['homes']['n'], test['untouched']['homes']['n'])
print({f: round(os.path.getsize(f'{dst}/{f}') / 1e3) for f in ('areas.json', 'subdistricts.json', 'method.json')}, 'KB · files', len(files), '·', round(sum(v['bytes'] for v in files.values()) / 1e6, 1), 'MB')
