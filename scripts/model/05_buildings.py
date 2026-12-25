#!/usr/bin/env python3
"""CityMETER · Resident — one row per building of CityMETER Building V4, province by province, from the cached tiles.

A building straddling two tiles comes with both; the row is taken from the tile its centre lies in, where the tile's
buffer holds its whole footprint. Area and widths are ground metres (Mercator × cos² / cos of the latitude).
out/b/<PROV>.npz: lon, lat (float64) · area (m²) · width (m, short side of the rectangle with the same area and ring
length) · floor · height (m) · sd (index into the province's subdistricts, sds.json order)"""
import json, math, os, sys, time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import crawl_common as c
import mvtfast
Z, W = 12, 2 * math.pi * 6378137.0
OUT = os.environ.get('RES_WORK', 'work') + '/out'

def url(x, y, sid):
    return f'{c.API}/building/detailMvt/{Z}/{x}/{y}?inTileType=SUBDISTRICT&inTileId={sid}&version=V4'

def rows_of(x, y, buf):
    t = mvtfast.parse(buf)
    if not t.n: return None
    E = t.extent; o = t.out
    k = (o[:, 1] >= 0) & (o[:, 1] < E) & (o[:, 2] >= 0) & (o[:, 2] < E)
    o = o[k]
    n = 2 ** Z
    px = x + o[:, 1] / E; py = y + o[:, 2] / E
    lon = px / n * 360 - 180
    lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * py / n))))
    unit = W / n / E * np.cos(np.radians(lat))
    # spherical Mercator on the WGS84 ellipsoid: ground area = area · cos² φ · (1 − e²) / (1 − e² sin² φ)²
    e2 = 0.00669437999014
    ell = (1 - e2) / (1 - e2 * np.sin(np.radians(lat)) ** 2) ** 2
    area = o[:, 0] * unit * unit * ell
    per = o[:, 8] * unit * np.sqrt(ell)
    # equivalent rectangle: area = w·l, ring = 2(w + l)
    h = per / 4; d = np.sqrt(np.maximum(h * h - area, 0)); width = h - d
    return lon, lat, area, width, o[:, 6], o[:, 7]

def main(provs):
    tb = json.load(open(f'{OUT}/tables.json'))
    prog = {}
    for line in open(f'{OUT}/crawl_progress.jsonl'):
        r = json.loads(line); prog[r['code']] = r
    os.makedirs(f'{OUT}/b', exist_ok=True)
    for p in provs:
        sds = [s for s in tb['subdistricts'] if s['prov'] == p]
        t0 = time.time(); cols = [[] for _ in range(7)]; miss = 0
        for i, s in enumerate(sds):
            if not s['count']: continue
            r = prog.get(s['code'])
            if r is None: miss += 1; continue
            for (x, y, *_r) in r['tiles']:
                v = rows_of(x, y, open(c.path_of(url(x, y, s['id']), True), 'rb').read())
                if v is None: continue
                for a, b in zip(cols, v): a.append(b)
                cols[6].append(np.full(len(v[0]), i, np.int32))
        if miss: print(p, 'not read yet:', miss, 'subdistricts'); continue
        a = [np.concatenate(x) for x in cols]
        np.savez(f'{OUT}/b/{p}.npz', lon=a[0], lat=a[1], area=a[2].astype(np.float32), width=a[3].astype(np.float32), floor=a[4].astype(np.int16), height=a[5].astype(np.float32), sd=a[6])
        gfa = np.bincount(a[6], a[2] * np.maximum(a[4], 0), len(sds)); ref = np.array([s['gfa'] or 0 for s in sds])
        cnt = np.bincount(a[6], minlength=len(sds)); rc = np.array([s['count'] or 0 for s in sds])
        q = gfa[ref > 0] / ref[ref > 0]
        print(f"{p} {len(a[0]):,} buildings (API {rc.sum():,}) · GFA {gfa.sum():,.0f} / {ref.sum():,.0f} = {gfa.sum() / ref.sum():.4f} · per subdistrict median {np.median(q):.4f} p5 {np.quantile(q, .05):.3f} p95 {np.quantile(q, .95):.3f} · no floor {(a[4] < 0).sum()} · {time.time() - t0:.1f}s", flush=True)

if __name__ == '__main__':
    main(sys.argv[1:])
