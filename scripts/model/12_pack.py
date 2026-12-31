#!/usr/bin/env python3
"""CityMETER · Resident — the public files of the demo from the national computation.

out/r, out/cells, out/areas_calc.json, out/e → data/…
  cells/TH.bin        60″ cells of the country
  cells/<PROV>.bin    3″ cells of a province, one record per subdistrict and cell
  homes/<PROV>.bin    what a subdistrict's 3D view needs: tile id, people, Σ weight, Σ GFA and the buildings whose use is known
Integers are LEB128 varints; every file starts with its magic."""
import json, math, os, sys, uuid, glob
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from importlib import import_module
ru = import_module('09_rules')
W = os.environ.get('RES_WORK', 'work'); OUT = f'{W}/out'
COLS = 10800
Q = 1e6                                   # homes: positions in millionths of a degree… stored on a 1e-5° grid (about 1.1 m)

def varints(a):
    """unsigned integers → LEB128 bytes (numpy, vectorised)"""
    a = np.asarray(a, np.uint64);
    if not len(a): return b''
    n = np.ones(len(a), np.int64); x = a >> np.uint64(7)
    while x.any(): n += x > 0; x >>= np.uint64(7)
    m = int(n.max()); out = np.zeros((len(a), m), np.uint8); v = a.copy()
    for i in range(m): out[:, i] = (v & np.uint64(127)).astype(np.uint8); v >>= np.uint64(7)
    k = np.arange(m)[None, :]; more = k < (n[:, None] - 1); out[more] |= 128
    return out[k < n[:, None]].tobytes()
zig = lambda a: ((np.asarray(a, np.int64) << 1) ^ (np.asarray(a, np.int64) >> 63)).astype(np.uint64)

# how a known building changes the default (js/homes.js reads the same table) — index = code byte
KINDS = [['home', 'osm'], ['condo', 'condo'], ['flat', 'osm'], ['ground', 'osm'], ['ground', 'land']]
for c in (10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 22):
    for w in ('osm', 'place', 'land', 'ring'): KINDS.append([c, w])
KINDS += [[10, 'shop'], ['home', 'land'], ['over', 'osm']]          # over: a block of flats over shops (0.2.0)
SHOPS0 = 128                              # codes 128 + n: n shops on the ground floor (1–100)
KIX = {tuple(k): i for i, k in enumerate(KINDS)}

def codes(e, r, tags):
    """code byte per building, −1 where the default rule (js) gives the same answer"""
    n = len(e['area']); out = np.full(n, -1, np.int16); cls, why, sh = r['cls'], r['why'], r['shops']
    W_ = {v: k for k, v in ru.WHY.items()}
    fl, width, area = r['floors'], e['width'], e['area']
    small = area < ru.P['SMALL_M2']; wide = (width >= ru.P['WIDE_M'])
    dflt = ~small & ~wide
    btag = np.array(list(tags['building']) + [''], dtype=object)[e['bt']]
    for c in np.unique(cls):
        for w in np.unique(why[cls == c]):
            m = (cls == c) & (why == w); name = W_[int(w)]
            if c >= 10:
                if name in ('wide', 'small'): continue
                out[m] = KIX[(int(c), name)]
            elif c == ru.RES:
                if name == 'condo': out[m] = KIX[('condo', 'condo')]; continue
                f = m & r['flat']; out[f] = KIX[('flat', 'osm')]
                h = m & ~r['flat'] & ~dflt; out[h] = KIX[('home', 'osm' if name == 'osm' else 'land')]
            else:                                                     # MIX: shops or a ground floor of trade
                full = np.isclose(r['home'], np.maximum(r['gfa'] - area, 0)) & np.isin(name, ['osm', 'land'])
                g = m & full; out[g] = KIX[('ground', 'osm' if name == 'osm' else 'land')]
                s = m & ~g; out[s] = SHOPS0 + np.clip(np.round(sh[s]), 1, 100).astype(np.int16); out[s & r['flat']] = KIX[('over', 'osm')]
    return out

GROUPS = [(10, 11, 12, 19), (13, 20), (14, 15, 16, 18), (17,), (21,), (22,)]

def pack_homes(p, sds, e, r, tags, calc, path):
    code = codes(e, r, tags); order = sorted(range(len(sds)), key=lambda j: sds[j]['code'])
    x = np.round(e['ix'] * 1e5).astype(np.int64); y = np.round(e['iy'] * 1e5).astype(np.int64)
    keep = np.nonzero(code >= 0)[0]; keep = keep[np.lexsort((x[keep], y[keep], e['sd'][keep]))]
    lo = np.searchsorted(e['sd'][keep], np.arange(len(sds)), 'left'); hi = np.searchsorted(e['sd'][keep], np.arange(len(sds)), 'right')
    head = b'RSH1' + varints([len(sds)]); body = b''; blocks = []
    for j in order:
        s = sds[j]; a = calc[j]; i = keep[lo[j]:hi[j]]
        if len(i):
            y0, x0 = int(y[i[0]]), int(x[i].min()); dy = np.diff(y[i], prepend=y0); dx = np.diff(x[i], prepend=x0)
            inter = np.empty(2 * len(i), np.uint64); inter[0::2] = dy.astype(np.uint64); inter[1::2] = zig(dx)
            b = varints([y0, x0]) + varints(inter) + code[i].astype(np.uint8).tobytes()
        else: b = b''
        head += varints([int(s['code'])]) + (uuid.UUID(s['id']).bytes if s['id'] else bytes(16)) + varints([a['pop'], int(a['gap']), int(round(a['weight'] * 100)), int(round(a['gfa'])), len(i), len(b)])
        blocks.append(b)
    data = head + b''.join(blocks); open(path, 'wb').write(data); return len(keep), len(data)

def pack_cells(p, sds, c, path):
    order = sorted(range(len(sds)), key=lambda j: sds[j]['code']); head = b'RSC1' + varints([len(sds)]); blocks = []
    lo = np.searchsorted(c['sd'], np.arange(len(sds)), 'left'); hi = np.searchsorted(c['sd'], np.arange(len(sds)), 'right')
    for j in order:
        i = slice(lo[j], hi[j]); cell, t = c['cell'][i], c['tenths'][i]; k = t > 0; cell, t = cell[k], t[k]
        if len(cell):
            inter = np.empty(2 * len(cell), np.uint64); inter[0::2] = np.diff(cell, prepend=0).astype(np.uint64); inter[1::2] = t.astype(np.uint64); b = varints(inter)
        else: b = b''
        head += varints([int(sds[j]['code']), int(t.sum()), len(cell), len(b)]); blocks.append(b)
    data = head + b''.join(blocks); open(path, 'wb').write(data); return len(data)

if __name__ == '__main__':
    out = sys.argv[1]; ps = sys.argv[2:]
    tb = json.load(open(f'{OUT}/tables.json')); tags = json.load(open(f'{OUT}/evidence_tags.json')); calc = json.load(open(f'{OUT}/areas_calc.json'))
    SD = {}
    for s in tb['subdistricts']: SD.setdefault(s['prov'], []).append(s)
    for d in ('cells', 'homes'): os.makedirs(f'{out}/{d}', exist_ok=True)
    nat = {}; ps = ps or sorted(calc)
    for p in ps:
        z = np.load(f'{OUT}/e/{p}.npz'); e = {k: z[k] for k in ('area', 'width', 'sd', 'bt', 'ix', 'iy')}; z = np.load(f'{OUT}/r/{p}.npz'); r = {k: z[k] for k in z.files}
        r['gfa'] = e['area'].astype(float) * r['floors']; z = np.load(f'{OUT}/cells/{p}.npz'); c = {k: z[k] for k in z.files}
        n, hb = pack_homes(p, SD[p], e, r, tags, calc[p], f'{out}/homes/{p}.bin'); cb = pack_cells(p, SD[p], c, f'{out}/cells/{p}.bin')
        row, col = c['cell'] // COLS, c['cell'] % COLS; k60 = (row // 20) * (COLS // 20) + col // 20
        u, inv = np.unique(k60, return_inverse=True)
        for a, b in zip(u, np.bincount(inv, c['tenths'], len(u))): nat[int(a)] = nat.get(int(a), 0) + b
        print(p, f'known buildings {n:,} · homes file {hb / 1e3:,.0f} KB · cells {len(c["cell"]):,} · file {cb / 1e3:,.0f} KB', flush=True)
    k = np.array(sorted(nat), np.int64); v = np.array([nat[int(a)] for a in k]); t = np.maximum(np.round(v / 10), 0).astype(np.int64); q = t > 0; k, t = k[q], t[q]
    inter = np.empty(2 * len(k), np.uint64); inter[0::2] = np.diff(k, prepend=0).astype(np.uint64); inter[1::2] = t.astype(np.uint64)
    data = b'RSN1' + varints([len(k)]) + varints(inter); open(f'{out}/cells/TH.bin', 'wb').write(data); print('TH', f'{len(k):,} cells of 60″ · {len(data) / 1e3:,.0f} KB · people {t.sum():,}')
