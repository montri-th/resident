#!/usr/bin/env python3
"""CityMETER · Resident — read every building of CityMETER Building V4 once, subdistrict by subdistrict (read only).

z12 tiles of production's building/detailMvt, clipped by the API to one subdistrict. A subdistrict's tiles are read from
the middle of its extent outwards and reading stops as soon as the buildings whose centre lies in the tiles read add up
to production's own count of the subdistrict (building/info/lv1), so tiles that hold none of its buildings are mostly
never asked for. Responses are cached outside any repository and logged (crawl_common)."""
import json, math, os, sys, time, threading
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import crawl_common as c
import mvtfast
import numpy as np

Z = 12
W = 2 * math.pi * 6378137.0
OUT = os.environ.get('RES_WORK', 'work') + '/out'
FIRST = ['BKK', 'NBI', 'PTE', 'SPK', 'NPT', 'SKN', 'CMI', 'KKN', 'CBI', 'PKT', 'NMA', 'SKA', 'RYG', 'UDN']


def tiles(ext, z=Z):
    n = 2 ** z
    x0, y0, x1, y1 = ext
    fx0 = (x0 + W / 2) / W * n; fx1 = (x1 + W / 2) / W * n; fy0 = (W / 2 - y1) / W * n; fy1 = (W / 2 - y0) / W * n
    cx, cy = (fx0 + fx1) / 2, (fy0 + fy1) / 2
    ts = [(x, y) for x in range(int(fx0), int(fx1) + 1) for y in range(int(fy0), int(fy1) + 1)]
    ts.sort(key=lambda t: (t[0] + 0.5 - cx) ** 2 + (t[1] + 0.5 - cy) ** 2)
    return ts


def url(x, y, sid):
    return f'{c.API}/building/detailMvt/{Z}/{x}/{y}?inTileType=SUBDISTRICT&inTileId={sid}&version=V4'


def one(s):
    got, used, asked = 0, [], 0
    ts = tiles(s['extent'])
    for (x, y) in ts:
        u = url(x, y, s['id'])
        was = c.cached(u, True)
        b = c.get(u, binary=True)
        asked += 0 if was else 1
        t = mvtfast.parse(b)
        E = t.extent
        n_in = int(((t.out[:, 1] >= 0) & (t.out[:, 1] < E) & (t.out[:, 2] >= 0) & (t.out[:, 2] < E)).sum()) if t.n else 0
        used.append([x, y, t.n, n_in, len(b)])
        got += n_in
        if got >= s['count']:
            break
    return {'code': s['code'], 'id': s['id'], 'prov': s['prov'], 'count': s['count'], 'got': got, 'tiles': used, 'planned': len(ts), 'asked': asked}


def main():
    tb = json.load(open(f'{OUT}/tables.json'))
    sds = [s for s in tb['subdistricts'] if s['count']]
    order = {p: i for i, p in enumerate(FIRST)}
    sds.sort(key=lambda s: (order.get(s['prov'], 99), s['prov'], s['code']))
    only = [a for a in sys.argv[1:] if not a.startswith('-')]
    if only:
        sds = [s for s in sds if s['prov'] in only]
    done, t0, asked, planned, read = [], time.time(), 0, 0, 0
    lock = threading.Lock()
    logp = f'{OUT}/crawl_progress.jsonl'
    seen = set()
    if os.path.exists(logp):
        for line in open(logp):
            try:
                seen.add(json.loads(line)['code'])
            except Exception:
                pass
    todo = [s for s in sds if s['code'] not in seen]
    print(f'{len(sds)} subdistricts, {len(todo)} to read', flush=True)
    with ThreadPoolExecutor(int(os.environ.get('RES_WORKERS', '5'))) as ex, open(logp, 'a') as lf:
        for n, r in enumerate(ex.map(one, todo)):
            lf.write(json.dumps(r) + '\n'); lf.flush()
            asked += r['asked']; planned += r['planned']; read += len(r['tiles'])
            if n % 100 == 0 or n == len(todo) - 1:
                print(f"{n + 1}/{len(todo)} {r['prov']} {r['code']} · tiles read {read} of {planned} planned · requests {asked} · {time.time() - t0:.0f}s", flush=True)
    print('done', time.time() - t0, flush=True)


if __name__ == '__main__':
    main()
