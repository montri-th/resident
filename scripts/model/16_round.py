#!/usr/bin/env python3
"""CityMETER · Resident — a round between two full computations: places the model has not read yet, on the buildings it knows.

The published files keep the use of every building that evidence spoke of (data/homes/<PROV>.bin). This round reads them back, puts the
places that came since on their buildings by the matching and the rules of 07_evidence.py and 09_rules.py, shares the people again and
writes the same files. Without a place it must give the published files byte for byte (--check): that is its test.
What it cannot do: take back the mark of a place that left its dataset, or look again at the land and the campuses (OpenStreetMap). The next
full computation does both.

usage: 16_round.py --data <published data dir> --out <dir> [--fresh fresh.npz] [--check] [PROV …]
fresh.npz: lon lat cls kind src, sorted by lon (kinds as in 06_points.py)"""
import argparse, json, math, multiprocessing as mp, os, sys, time, uuid
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import crawl_common as c
import mvtfast
from importlib import import_module
b05, ru, pk = import_module('05_buildings'), import_module('09_rules'), import_module('12_pack')
OUT = os.environ.get('RES_WORK', 'work') + '/out'
Z, W = 12, 2 * math.pi * 6378137.0
TOL = {'C': 12.0, 'B': 10.0, 'X': 1.5, 'S': 10.0}
LON0, LAT0, CELL, COLS, ROWS = 97.0, 21.0, 1 / 1200, 10800, 19200
RES, MIX, COM, OFF, HOT, IND, GOV, TRA, LEI, WIDE, SMALL = 1, 2, 10, 11, 12, 13, 14, 18, 19, 21, 22
KINDS, SHOPS0, KIX = pk.KINDS, pk.SHOPS0, pk.KIX
OVER = KIX[('over', 'osm')]
CLS_OF = np.array([k[0] if isinstance(k[0], int) else {'home': RES, 'condo': RES, 'flat': RES, 'ground': MIX, 'over': MIX}[k[0]] for k in KINDS], np.int16)
P = ru.P
LABELS = ('home', 'homeTrade', 'other', 'unknown')      # 0.2.0: what each building is, in four words


def unpack_homes(path):
    """data/homes/<PROV>.bin → [{code, id, pop, gap, weight, gfa, x, y, byte}]"""
    b = open(path, 'rb').read(); assert b[:4] == b'RSH1'
    a = np.frombuffer(b, np.uint8); at = 4
    def one():
        nonlocal at
        v = k = 0
        while True:
            q = b[at]; at += 1; v |= (q & 127) << k; k += 7
            if q < 128: return v
    heads = []
    for _ in range(one()):
        code = f'{one():06d}'; id_ = b[at:at + 16]; at += 16
        heads.append(dict(code=code, id=id_, pop=one(), gap=one() == 1, weight=one() / 100, gfa=one(), n=one(), len=one()))
    for h in heads:
        s = a[at:at + h['len']]; n = h['n']; at += h['len']
        if n:
            body = s[:-n]; end = np.nonzero(body < 128)[0]; start = np.r_[0, end[:-1] + 1]; m = end - start; v = np.zeros(len(end), np.int64)
            for i in range(int(m.max()) + 1):
                k = m >= i; v[k] |= (body[start[k] + i].astype(np.int64) & 127) << (7 * i)
            dy, dx = v[2::2], v[3::2]; dx = (dx >> 1) ^ -(dx & 1); h['y'], h['x'], h['byte'] = v[0] + np.cumsum(dy), v[1] + np.cumsum(dx), s[-n:].astype(np.int16)
        else: h['y'] = h['x'] = np.zeros(0, np.int64); h['byte'] = np.zeros(0, np.int16)
    return heads


def read(p, sds, prog, F):
    """every building of a province, and the fresh places that stand on one: {row: [shops, best evidence]}"""
    cols = [[] for _ in range(7)]; sdi = []; off = 0; best = {}
    for i, s in enumerate(sds):
        if not s['count'] or s['code'] not in prog: continue
        for (x, y, *_r) in prog[s['code']]['tiles']:
            t = mvtfast.parse(open(c.path_of(b05.url(x, y, s['id']), True), 'rb').read())
            if not t.n: continue
            E = t.extent; o = t.out; k = (o[:, 1] >= 0) & (o[:, 1] < E) & (o[:, 2] >= 0) & (o[:, 2] < E)
            if not k.any(): continue
            n = 2 ** Z; px = x + o[k, 1] / E; py = y + o[k, 2] / E
            lon = px / n * 360 - 180; lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * py / n))))
            e2 = 0.00669437999014; sl = np.sin(np.radians(lat)) ** 2; ell = (1 - e2) / (1 - e2 * sl) ** 2; unit = W / n / E * np.cos(np.radians(lat))
            area = o[k, 0] * unit * unit * ell; per = o[k, 8] * unit * np.sqrt(ell); h = per / 4; width = h - np.sqrt(np.maximum(h * h - area, 0))
            ix = (x + o[k, 9] / E) / n * 360 - 180; iy = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * (y + o[k, 10] / E) / n))))
            for a, b in zip(cols, (lon, lat, area.astype(np.float32), width.astype(np.float32), o[k, 6].astype(np.int16), ix, iy)): a.append(b)
            sdi.append(np.full(int(k.sum()), i, np.int32))
            if F is not None:
                a0, a1 = np.searchsorted(F['lon'], (lon.min() - .002, lon.max() + .002))
                idx = np.arange(a0, a1)[(F['lat'][a0:a1] >= lat.min() - .002) & (F['lat'][a0:a1] <= lat.max() + .002)]
                if len(idx):
                    fx = ((F['lon'][idx] + 180) / 360 * n - x) * E; fy = ((1 - np.arcsinh(np.tan(np.radians(F['lat'][idx]))) / np.pi) / 2 * n - y) * E; u = float(unit.mean())
                    rowof = np.full(t.n, -1, np.int64); rowof[k] = off + np.arange(int(k.sum())); f, d = mvtfast.match(t, fx, fy, 15.0 / u)
                    for j in np.nonzero(f >= 0)[0]:
                        r = rowof[f[j]]; pt = int(idx[j]); dm = d[j] * u
                        if r >= 0 and dm <= TOL[str(F['kind'][pt])] and (pt not in best or dm < best[pt][0]): best[pt] = (dm, int(r))
            off += int(k.sum())
    e = dict(zip(('lon', 'lat', 'area', 'width', 'floor', 'ix', 'iy'), (np.concatenate(a) for a in cols))); e['sd'] = np.concatenate(sdi)
    return e, best


def judge(e, code, tall=None):
    """js/model.js `judge` for all buildings together, in the numbers of 09_rules.py: cls, home, weight, floors, gfa"""
    area = e['area'].astype(float); width = e['width'].astype(float); fl = ru.cap_floors(width, e['floor'], P['CAPS']); gfa = area * fl
    cls = np.full(len(area), RES, np.int16); cls[width >= P['WIDE_M']] = WIDE; cls[area < P['SMALL_M2']] = SMALL
    k = (code >= 0) & (code < SHOPS0); cls[k] = CLS_OF[code[k]]; shop = code >= SHOPS0; cls[shop] = MIX
    ground = (code == KIX[('ground', 'osm')]) | (code == KIX[('ground', 'land')]) | (code == OVER); flat = (code == KIX[('condo', 'condo')]) | (code == KIX[('flat', 'osm')]) | (code == OVER)
    if tall is not None: flat |= tall
    home = np.where(np.isin(cls, [RES, MIX]), gfa, 0.0); home[ground] = np.maximum(gfa - area, 0)[ground]
    home[shop] = np.maximum(gfa - np.minimum(P['SHOP_M2'] * (code - SHOPS0), area), 0)[shop]
    w = np.maximum(home, 0) ** P['GAMMA']; box = np.where((fl > P['PODIUM_FLOORS']) & (area > P['TOWER_M2']), area * P['PODIUM_FLOORS'] + P['TOWER_M2'] * (fl - P['PODIUM_FLOORS']), gfa)
    w = np.where(flat, np.maximum(w, P['KAPPA'] * np.minimum(home, box)), w)
    return cls, home, w, fl, gfa


def flats_over_shops(p, a, sds, e, code, heads):
    """Up to 0.1.9 the record of a block of flats over shops kept its shops only, while the computation still gave it the weight of flats: the
    sum of weights of its subdistrict and the people of its square say which ones they are."""
    tall = np.zeros(len(code), bool); cls, home, w, fl, gfa = judge(e, code); sd = e['sd']; sw = np.bincount(sd, w, len(sds)); area = e['area'].astype(float)
    off = [j for j, s in enumerate(sds) if heads[s['code']]['weight'] - sw[j] > 0.02 and not heads[s['code']]['gap']]
    if not off: return tall
    box = np.where((fl > P['PODIUM_FLOORS']) & (area > P['TOWER_M2']), area * P['PODIUM_FLOORS'] + P['TOWER_M2'] * (fl - P['PODIUM_FLOORS']), gfa); extra = P['KAPPA'] * np.minimum(home, box) - w
    old = cells(f'{a.data}/cells/{p}.bin'); cell = np.floor((LAT0 - e['lat']) / CELL).astype(np.int64) * COLS + np.floor((e['lon'] - LON0) / CELL).astype(np.int64)
    for j in off:
        h = heads[sds[j]['code']]; share = h['pop'] / h['weight']; here = np.nonzero(sd == j)[0]; cand = here[(code[here] >= SHOPS0) & (fl[here] >= 5) & (extra[here] > 0)]; q, t = old[h['code']]; said = dict(zip(q.tolist(), (t / 10).tolist())); left = h['weight'] - sw[j]
        doubt = []
        for k in np.unique(cell[cand]):
            c_ = cand[cell[cand] == k][:12]; miss = said.get(int(k), 0) / share - w[here[cell[here] == k]].sum(); tol = 0.12 / share + 0.02
            sums = [(abs(sum(extra[c_[b]] for b in range(len(c_)) if m >> b & 1) - miss), m) for m in range(2 ** len(c_))]; m = min(sums)[1]
            pick = c_[[b for b in range(len(c_)) if m >> b & 1]]; tall[pick] = True; left -= extra[pick].sum(); doubt += [b for b in c_ if extra[b] <= 2 * tol]
        if abs(left) > 0.02 and doubt:                                                                              # too small for its square to tell: the subdistrict's own sum does
            d_ = np.array(doubt[:16]); sign = np.where(tall[d_], -1.0, 1.0); m = min((abs(left - sum(sign[b] * extra[d_[b]] for b in range(len(d_)) if m >> b & 1)), m) for m in range(2 ** len(d_)))[1]
            flip = d_[[b for b in range(len(d_)) if m >> b & 1]]; left -= float(np.sum(np.where(tall[flip], -1.0, 1.0) * extra[flip])); tall[flip] = ~tall[flip]
        if abs(left) > 0.02: print('  unexplained', p, h['code'], round(left, 2), 'of', round(h['weight'], 2), 'candidates', len(cand), flush=True)
    return tall


def evidence(e, code, best, F):
    """the fresh places, by the rules: a shop takes its part of the ground floor, any other place takes the building"""
    area = e['area'].astype(float); width = e['width'].astype(float); fl = ru.cap_floors(width, e['floor'], P['CAPS']); gfa = area * fl; new = code.copy(); rank = {'C': 0, 'B': 1, 'X': 2}
    shops, place = {}, {}
    for pt, (dm, r) in best.items():
        kd = str(F['kind'][pt])
        if kd == 'S': shops[r] = shops.get(r, 0) + 1
        else:
            key = (dm > 1.0, rank[kd], dm)
            if r not in place or key < place[r][0]: place[r] = (key, int(F['cls'][pt]), kd)
    terrace = (area >= 300) & (width <= 20) & (area >= 4 * np.maximum(width, 1) ** 2); slight = (width < 12) & (area < 250); n = [0, 0, 0]
    told = lambda r: KINDS[code[r]] if 0 <= code[r] < SHOPS0 else ('shops', 'shop') if code[r] >= SHOPS0 else None
    for r, (_, cl, kd) in place.items():
        t = told(r)
        if t and (isinstance(t[0], int) or t[1] in ('osm', 'condo')): continue                                      # known already, or the map says a home
        if kd == 'B' and ((terrace[r] and cl in (HOT, OFF, COM, GOV, IND, LEI, TRA)) or (cl == IND and slight[r])): shops[r] = shops.get(r, 0) + 1
        elif (cl, 'place') in KIX: new[r] = KIX[(cl, 'place')]; n[0] += 1
    for r, m in shops.items():
        if new[r] != code[r]: continue
        t = told(r)
        if t is None:
            if area[r] < P['SMALL_M2'] or width[r] >= P['WIDE_M']: continue
        elif t[0] != 'shops' and t[0] != 'home': continue                                                            # flats and condominiums stay what they are
        k = m + (int(code[r]) - SHOPS0 if t and t[0] == 'shops' else 0)
        if fl[r] <= 1 and area[r] <= P['ONE_FLOOR_SHOP_M2'] or gfa[r] - min(P['SHOP_M2'] * k, area[r]) <= 0: new[r] = KIX[(COM, 'shop')]; n[2] += 1
        else: new[r] = SHOPS0 + min(k, 100); n[1] += t is None or t[0] != 'shops'
    return new, n


def run(job):
    p, a = job; t0 = time.time(); tb = json.load(open(f'{OUT}/tables.json')); sds = [s for s in tb['subdistricts'] if s['prov'] == p]; prog = {}
    for line in open(f'{OUT}/crawl_progress.jsonl'):
        r = json.loads(line); prog[r['code']] = r
    F = np.load(a.fresh) if a.fresh else None; e, best = read(p, sds, prog, F); n = len(sds); sd = e['sd']; N = len(sd)
    x = np.round(e['ix'] * 1e5).astype(np.int64); y = np.round(e['iy'] * 1e5).astype(np.int64)
    heads = {h['code']: h for h in unpack_homes(f'{a.data}/homes/{p}.bin')}; code = np.full(N, -1, np.int16)
    key = (sd.astype(np.int64) << 44) | ((y & 0x3FFFFF) << 22) | ((x - 9_700_000) & 0x3FFFFF); o = np.argsort(key, kind='stable'); ks = key[o]; lost = 0
    for j, s in enumerate(sds):
        h = heads[s['code']]
        if not h['n']: continue
        k = (np.int64(j) << 44) | ((h['y'] & 0x3FFFFF) << 22) | ((h['x'] - 9_700_000) & 0x3FFFFF); i = np.searchsorted(ks, k); same = np.r_[False, k[1:] == k[:-1]]; run_ = np.zeros(len(k), np.int64)
        for q in np.nonzero(same)[0]: run_[q] = run_[q - 1] + 1                                                       # two buildings round one grid point keep their order
        i = np.minimum(i + run_, N - 1); hit = ks[i] == k; lost += int((~hit).sum()); code[o[i[hit]]] = h['byte'][hit]
    tall = flats_over_shops(p, a, sds, e, code, heads); changed = [0, 0, 0]
    if F is not None:
        code[tall] = OVER; code, changed = evidence(e, code, best, F)
    cls, home, w, fl, gfa = judge(e, code, tall if F is None else None); pop = np.array([s['pop'] or 0 for s in sds], float); gap = np.array([heads[s['code']]['gap'] for s in sds])
    sw = np.bincount(sd, w, n); raw = e['area'].astype(float) * np.maximum(e['floor'], 1); sg = np.bincount(sd, raw, n); share = np.where(gap | (sw <= 0), 0, pop / np.maximum(sw, 1e-9)); people = w * share[sd]
    off = max(abs(round(float(sw[j]), 3) - heads[s['code']]['weight']) for j, s in enumerate(sds)) if not a.fresh else 0.0
    calc = [{'pop': int(pop[j]), 'gap': bool(gap[j]), 'weight': round(float(sw[j]), 3), 'gfa': round(float(sg[j]), 1)} for j in range(n)]
    # homes/<PROV>.bin
    keep = np.nonzero(code >= 0)[0]; keep = keep[np.lexsort((x[keep], y[keep], sd[keep]))]; lo = np.searchsorted(sd[keep], np.arange(n), 'left'); hi = np.searchsorted(sd[keep], np.arange(n), 'right')
    order = sorted(range(n), key=lambda j: sds[j]['code']); head = b'RSH1' + pk.varints([n]); blocks = []
    for j in order:
        i = keep[lo[j]:hi[j]]; b = b''
        if len(i):
            y0, x0 = int(y[i[0]]), int(x[i].min()); inter = np.empty(2 * len(i), np.uint64); inter[0::2] = np.diff(y[i], prepend=y0).astype(np.uint64); inter[1::2] = pk.zig(np.diff(x[i], prepend=x0))
            b = pk.varints([y0, x0]) + pk.varints(inter) + code[i].astype(np.uint8).tobytes()
        q = calc[j]; s = sds[j]; head += pk.varints([int(s['code'])]) + (uuid.UUID(s['id']).bytes if s['id'] else bytes(16)) + pk.varints([q['pop'], int(q['gap']), int(round(q['weight'] * 100)), int(round(q['gfa'])), len(i), len(b)]); blocks.append(b)
    os.makedirs(f'{a.out}/homes', exist_ok=True); os.makedirs(f'{a.out}/cells', exist_ok=True); open(f'{a.out}/homes/{p}.bin', 'wb').write(head + b''.join(blocks))
    # the cells; a subdistrict without usable buildings keeps the ones it was given
    col = np.floor((e['lon'] - LON0) / CELL).astype(np.int64); row = np.floor((LAT0 - e['lat']) / CELL).astype(np.int64); h = people > 0; ck = sd[h].astype(np.int64) * (ROWS * COLS) + row[h] * COLS + col[h]
    uk, inv = np.unique(ck, return_inverse=True); cp = np.bincount(inv, people[h], len(uk)); ch = np.bincount(inv, None, len(uk)); cs = (uk // (ROWS * COLS)).astype(np.int32); cc = (uk % (ROWS * COLS)).astype(np.int64); t10 = np.zeros(len(uk), np.int64)
    for s in np.unique(cs):
        i = np.nonzero(cs == s)[0]; v = cp[i] * 10; f = np.floor(v); left = int(round(pop[s] * 10 - f.sum()))
        if left > 0: f[np.argsort(-(v - f), kind='stable')[:left]] += 1
        t10[i] = f.astype(np.int64)
    if gap.any():
        old = cells(f'{a.data}/cells/{p}.bin'); add = [(j, *old[sds[j]['code']]) for j in np.nonzero(gap)[0] if sds[j]['code'] in old]
        cs = np.concatenate([cs] + [np.full(len(q), j, np.int32) for j, q, _ in add]); cc = np.concatenate([cc] + [q for _, q, _ in add]); t10 = np.concatenate([t10] + [t for _, _, t in add]); ch = np.concatenate([ch] + [np.zeros(len(q), np.int64) for _, q, _ in add]); z = np.lexsort((cc, cs)); cs, cc, t10, ch = cs[z], cc[z], t10[z], ch[z]
    pk.pack_cells(p, sds, {'sd': cs, 'cell': cc, 'tenths': t10}, f'{a.out}/cells/{p}.bin')
    # what each subdistrict holds
    prod = raw * (pop / np.maximum(sg, 1e-9))[sd]; CL = [1, 2, *range(10, 23)]; label = np.where(cls == RES, 0, np.where(cls == MIX, 1, np.where((cls == WIDE) | ((cls == SMALL) & (code < 0)), 3, 2)))
    label = np.where((cls == MIX) & (home <= 0), 2, label)
    count = {q: np.bincount(sd[cls == q], None, n) for q in CL}; by = {q: np.bincount(sd[cls == q], prod[cls == q], n) for q in CL}; lab = np.stack([np.bincount(sd[label == q], None, n) for q in range(4)], 1); trade = np.bincount(sd, people * (label == 1), n)
    rows = {s['code']: {'pop': int(pop[j]), 'gap': bool(gap[j]), 'homes': 0, 'buildings': int(np.sum([count[q][j] for q in CL])), 'cls': {q: [int(count[q][j]), round(float(by[q][j]), 1)] for q in CL if count[q][j]}, 'labels': [int(v) for v in lab[j]], 'trade': float(trade[j]), 'w': float(sw[j])} for j, s in enumerate(sds)}
    hm = np.bincount(sd, (home > 0).astype(float), n)
    for j, s in enumerate(sds): rows[s['code']]['homes'] = int(hm[j])
    np.savez(f'{a.out}/{p}.npz', sd=cs, cell=cc, tenths=t10, homes=ch.astype(np.int32)); json.dump(rows, open(f'{a.out}/{p}.json', 'w'))
    same = [open(f'{a.out}/{d}/{p}.bin', 'rb').read() == open(f'{a.data}/{d}/{p}.bin', 'rb').read() for d in ('homes', 'cells')]
    return p, N, len(best), changed, lost, off, same, time.time() - t0


def cells(path):
    b = open(path, 'rb').read(); at = 4; out = {}
    def one():
        nonlocal at
        v = k = 0
        while True:
            q = b[at]; at += 1; v |= (q & 127) << k; k += 7
            if q < 128: return v
    heads = [(f'{one():06d}', one(), one(), one()) for _ in range(one())]
    for code, _, n, _ in heads:
        q = np.zeros(n, np.int64); t = np.zeros(n, np.int64); v = 0
        for i in range(n): v += one(); q[i] = v; t[i] = one()
        out[code] = (q, t)
    return out


if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--data', required=True); ap.add_argument('--out', required=True); ap.add_argument('--fresh'); ap.add_argument('--check', action='store_true'); ap.add_argument('prov', nargs='*'); a = ap.parse_args()
    size = {}
    for s in json.load(open(f'{OUT}/tables.json'))['subdistricts']: size[s['prov']] = size.get(s['prov'], 0) + (s['count'] or 0)
    todo = a.prov or sorted(size, key=lambda q: -size[q]); os.makedirs(a.out, exist_ok=True); tot = [0, 0, 0]; bad = []
    with mp.Pool(int(os.environ.get('JOBS', os.cpu_count()))) as pool:
        for p, N, m, ch, lost, off, same, dt in pool.imap_unordered(run, [(p, a) for p in todo]):
            tot = [u + v for u, v in zip(tot, ch)]; print(f'{p} {N:,} buildings · {m} places on one · other use {ch[0]} · shop below {ch[1]} · shop only {ch[2]} · records lost {lost} · weight off {off:.3f} · same bytes {same} · {dt:.0f}s', flush=True)
            if a.check and (lost or not all(same)): bad.append(p)
    print('all', len(todo), 'provinces', tot, 'differs' if bad else 'as published' if a.check else '', bad)
    sys.exit(1 if bad else 0)
