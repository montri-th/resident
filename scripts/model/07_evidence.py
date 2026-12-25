#!/usr/bin/env python3
"""CityMETER · Resident — the use evidence of every building, province by province (no rule is applied here).

Reads the cached tiles once, writes out/e/<PROV>.npz with one row per building:
  lon lat area(m²) width(m) floor height sd               the building itself (05_buildings.py)
  bc bt     OpenStreetMap building it stands in: use class and tag (0 / -1 none)
  lc lt la  smallest OpenStreetMap / dataset land area it stands in that names a use other than homes: class, tag, m²
  lr        1 when the smallest of ALL land areas it stands in is landuse=residential
  pc pk ps pd  best point on it (campus, building or site point): class, kind, source, distance m (0 = inside)
  ns        shop points on it · kr 1 = a condominium / housing permit point on it
  cc cd cg  nearest campus point (kind C) within 150 m: class, distance m, 1 when an outline of the same class holds that point"""
import json, math, os, sys, time
import numpy as np, shapely
from scipy.spatial import cKDTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import crawl_common as c
import mvtfast
from importlib import import_module
b05 = import_module('05_buildings')
Z, W = 12, 2 * math.pi * 6378137.0
OUT = os.environ.get('RES_WORK', 'work') + '/out'
OSM = os.environ.get('RES_WORK', 'work') + '/osm'
FAM = os.environ.get('RES_WORK', 'work') + '/fam'
RES, MIX, COM, OFF, HOT, IND, GOV, HEA, EDU, REL, TRA, LEI, AGR, MIL, SHOP = 1, 2, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 30, 40
TOL = {'C': 12.0, 'B': 10.0, 'X': 1.5, 'S': 10.0, 'R': 15.0}
# land tags that say nothing about the buildings standing in them (surfaces, pools inside housing, panels on roofs, whole old towns, farmland, water)
SKIP_LAND = {'leisure=swimming_pool', 'leisure=pitch', 'leisure=track', 'leisure=playground', 'power=generator', 'landuse=aquaculture', 'landuse=salt_pond', 'landuse=plant_nursery',
             'landuse=animal_keeping', 'landuse=railway', 'tourism=camp_site', 'tourism=caravan_site', 'landuse=quarry', 'historic=city_gate', 'historic=memorial', 'historic=monument', 'tourism=apartment'}
CAP_LAND = {'tourism=attraction': 30000, 'historic=archaeological_site': 30000, 'historic=ruins': 30000, 'historic=castle': 60000, 'historic=fort': 60000, 'historic=palace': 200000, 'leisure=marina': 200000, 'leisure=park': 3e6, 'leisure=horse_riding': 200000}

def m2(g, lat):
    return shapely.area(g) * (111319.49 * np.cos(np.radians(lat))) * 110574.0

def load_land():
    L = np.load(f'{OSM}/land.npz', allow_pickle=True)
    g = shapely.from_wkb(L['wkb']); cls = L['cls'].astype(int); tag = L['tags'][L['tag']].astype(object); pid = L['pid']
    g = list(g); cls = list(cls); tag = list(tag); pid = list(pid)
    for x in json.load(open(f'{FAM}/university/data/campus.json'))['geometry']:
        if x['role'] == 'extent' and x['g']['type'] in ('Polygon', 'MultiPolygon'):
            g.append(shapely.geometry.shape(x['g'])); cls.append(EDU); tag.append('CityMETER University campus'); pid.append(x['id'])
    for f in json.load(open(f'{FAM}/factory/industrialestate/data/boundaries.geojson'))['features']:
        g.append(shapely.geometry.shape(f['geometry'])); cls.append(IND); tag.append('CityMETER Industrial Estate'); pid.append(f['properties']['id'])
    g = np.array(g, dtype=object); cls = np.array(cls); tag = np.array(tag, dtype=object)
    bad = ~shapely.is_valid(g); g[bad] = shapely.make_valid(g[bad])
    b = shapely.bounds(g); a = m2(g, (b[:, 1] + b[:, 3]) / 2)
    keep = ~np.isin(tag, list(SKIP_LAND))
    for t, cap in CAP_LAND.items(): keep &= ~((tag == t) & (a > cap))
    keep &= cls != SHOP
    g, cls, tag, a, pid = g[keep], cls[keep], tag[keep], a[keep], np.array(pid, dtype=object)[keep]
    tags = sorted(set(tag.tolist())); ti = {t: i for i, t in enumerate(tags)}
    return g, cls, np.array([ti[t] for t in tag]), tags, a, pid

def load_bld():
    B = np.load(f'{OSM}/building.npz', allow_pickle=True)
    g = shapely.from_wkb(B['wkb']); cls = B['cls'].astype(int); tag = B['tag'].astype(int); tags = list(B['tags'])
    V = json.load(open(f'{FAM}/shoppingcenter/data/venue-buildings.geojson'))['features']
    vg = np.array([shapely.geometry.shape(f['geometry']) for f in V], dtype=object)
    tags.append('CityMETER Shopping Center host building')
    g = np.concatenate([g, vg]); cls = np.concatenate([cls, np.full(len(vg), COM)]); tag = np.concatenate([tag, np.full(len(vg), len(tags) - 1)])
    # a shop on a building without a building=<use> tag says only what is on its ground floor
    return g, cls, tag, tags

def main(provs):
    os.makedirs(f'{OUT}/e', exist_ok=True)
    tb = json.load(open(f'{OUT}/tables.json'))
    prog = {}
    for line in open(f'{OUT}/crawl_progress.jsonl'):
        r = json.loads(line); prog[r['code']] = r
    todo = []
    for p in provs:
        sds = [s for s in tb['subdistricts'] if s['prov'] == p]
        if all((not s['count']) or s['code'] in prog for s in sds): todo.append((p, sds))
        else: print(p, 'not read yet')
    if not todo: return
    lg, lcls, ltag, ltags, larea, lpid = load_land(); lb = shapely.bounds(lg)
    bg, bcls, btag, btags = load_bld(); bb = shapely.bounds(bg); bcen = shapely.area(bg)
    json.dump({'land': ltags, 'building': btags}, open(f'{OUT}/evidence_tags.json', 'w'), ensure_ascii=False)
    P = np.load(f'{OUT}/points.npz'); plon, plat, pcls, pkind, psrc = P['lon'], P['lat'], P['cls'], P['kind'], P['src']
    # which campus points stand in an outline of their own class
    ci = np.nonzero(pkind == 'C')[0]
    hasout = np.zeros(len(plon), bool)
    lt = shapely.STRtree(lg)
    q = lt.query(shapely.points(plon[ci], plat[ci]), predicate='intersects')
    ok = lcls[q[1]] == pcls[ci][q[0]]
    hasout[ci[np.unique(q[0][ok])]] = True
    print(f'campus points {len(ci):,}, in an outline of their own class {hasout.sum():,}', flush=True)
    ctree = cKDTree(np.c_[plon[ci] * 111319.49 * math.cos(math.radians(13.5)), plat[ci] * 110574.0])
    for p, sds in todo:
        t0 = time.time(); cols = [[] for _ in range(8)]; sdi = []; off = 0
        best = {}  # point → (dist, row)
        for i, s in enumerate(sds):
            if not s['count']: continue
            for (x, y, *_r) in prog[s['code']]['tiles']:
                t = mvtfast.parse(open(c.path_of(b05.url(x, y, s['id']), True), 'rb').read())
                if not t.n: continue
                E = t.extent; o = t.out
                k = (o[:, 1] >= 0) & (o[:, 1] < E) & (o[:, 2] >= 0) & (o[:, 2] < E)
                if not k.any(): continue
                n = 2 ** Z
                px = x + o[k, 1] / E; py = y + o[k, 2] / E
                lon = px / n * 360 - 180; lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * py / n))))
                e2 = 0.00669437999014; sl = np.sin(np.radians(lat)) ** 2
                ell = (1 - e2) / (1 - e2 * sl) ** 2; unit = W / n / E * np.cos(np.radians(lat))
                area = o[k, 0] * unit * unit * ell; per = o[k, 8] * unit * np.sqrt(ell)
                h = per / 4; width = h - np.sqrt(np.maximum(h * h - area, 0))
                ix = (x + o[k, 9] / E) / n * 360 - 180; iy = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * (y + o[k, 10] / E) / n))))
                for a, b in zip(cols, (lon, lat, area, width, o[k, 6], o[k, 7], ix, iy)): a.append(b)
                sdi.append(np.full(int(k.sum()), i, np.int32))
                # points near this tile
                w0, e0 = lon.min() - 0.002, lon.max() + 0.002; s0, n0 = lat.min() - 0.002, lat.max() + 0.002
                a0, a1 = np.searchsorted(plon, (w0, e0))
                if a1 > a0:
                    idx = np.arange(a0, a1)[(plat[a0:a1] >= s0) & (plat[a0:a1] <= n0)]
                    if len(idx):
                        fx = ((plon[idx] + 180) / 360 * n - x) * E
                        fy = ((1 - np.arcsinh(np.tan(np.radians(plat[idx]))) / np.pi) / 2 * n - y) * E
                        u = float(unit.mean())
                        rowof = np.full(t.n, -1, np.int64); rowof[k] = off + np.arange(int(k.sum()))
                        f, d = mvtfast.match(t, fx, fy, 15.0 / u)
                        for j in np.nonzero(f >= 0)[0]:
                            r = rowof[f[j]]
                            if r < 0: continue
                            dm = d[j] * u; pt = int(idx[j])
                            if dm <= TOL[str(pkind[pt])] and (pt not in best or dm < best[pt][0]): best[pt] = (dm, int(r))
                off += int(k.sum())
        lon, lat, area, width, floor, height, ix, iy = [np.concatenate(a) for a in cols]; sd = np.concatenate(sdi); N = len(lon)
        # points → buildings
        pc = np.zeros(N, np.int16); pk = np.full(N, ' ', '<U1'); ps = np.full(N, -1, np.int16); pd = np.full(N, 99.0, np.float32); ns = np.zeros(N, np.int16); kr = np.zeros(N, np.int8)
        nb = np.zeros(N, np.int16)
        rank = {'C': 0, 'B': 1, 'X': 2}
        for pt, (dm, r) in best.items():
            kd = str(pkind[pt])
            if kd == 'S': ns[r] += 1
            elif kd == 'R':
                if psrc[pt] >= 0: kr[r] = 1 if pcls[pt] == RES else kr[r]
            else:
                nb[r] += 1
                key = (dm > 1.0, rank[kd], dm); cur = (pd[r] > 1.0, rank.get(pk[r], 9), pd[r])
                if key < cur: pc[r], pk[r], ps[r], pd[r] = pcls[pt], kd, psrc[pt], dm
        # condominiums: a register point beside its tower takes the nearest building of 7 floors or more within 60 m
        cs = [i for i, m in enumerate(json.load(open(f'{OUT}/points_meta.json'))) if m['src'] == 'condominium'][0]
        w0, s0, e0, n0 = lon.min() - .001, lat.min() - .001, lon.max() + .001, lat.max() + .001
        cp = np.nonzero((psrc == cs) & (plon >= w0) & (plon <= e0) & (plat >= s0) & (plat <= n0))[0]
        tall = np.nonzero((floor >= 7) & (width >= 10))[0]
        cond = np.zeros(N, np.int8); done = set()
        for pt in cp:
            if pt in best and floor[best[pt][1]] >= 4: cond[best[pt][1]] = 1; done.add(pt)
        rest = np.array([pt for pt in cp if pt not in done], int)
        if len(rest) and len(tall):
            kx = 111319.49 * math.cos(math.radians(float(lat.mean()))); tt = cKDTree(np.c_[lon[tall] * kx, lat[tall] * 110574.0])
            dd, jj = tt.query(np.c_[plon[rest] * kx, plat[rest] * 110574.0], distance_upper_bound=60)
            ok_ = np.isfinite(dd); hit = tall[jj[ok_]]; free = cond[hit] == 0; cond[hit[free]] = 2
        ncond = (len(cp), len(done), int((cond == 2).sum()))
        # polygons → building centres
        pts = shapely.points(lon, lat); tree = shapely.STRtree(pts)
        w0, s0, e0, n0 = lon.min(), lat.min(), lon.max(), lat.max()
        def meet(b): return np.nonzero((b[:, 0] <= e0) & (b[:, 2] >= w0) & (b[:, 1] <= n0) & (b[:, 3] >= s0))[0]
        li = meet(lb); q = tree.query(lg[li], predicate='intersects'); gi, ri = li[q[0]], q[1]
        o = np.argsort(-larea[gi], kind='stable'); gi, ri = gi[o], ri[o]     # large first, so the smallest wins
        allc = np.zeros(N, np.int16); allc[ri] = lcls[gi]
        lr = (allc == RES).astype(np.int8)
        nz = (lcls[gi] != RES)
        lc = np.zeros(N, np.int16); lt_ = np.full(N, -1, np.int16); la = np.zeros(N, np.float32); lid = np.full(N, -1, np.int32)
        lc[ri[nz]] = lcls[gi[nz]]; lt_[ri[nz]] = ltag[gi[nz]]; la[ri[nz]] = larea[gi[nz]]; lid[ri[nz]] = gi[nz]
        bi = meet(bb); q = tree.query(bg[bi], predicate='intersects'); gi, ri = bi[q[0]], q[1]
        o = np.argsort(-bcen[gi], kind='stable'); gi, ri = gi[o], ri[o]
        bc = np.zeros(N, np.int16); bt = np.full(N, -1, np.int16); bc[ri] = bcls[gi]; bt[ri] = btag[gi]
        # nearest campus point
        d, j = ctree.query(np.c_[lon * 111319.49 * math.cos(math.radians(13.5)), lat * 110574.0], distance_upper_bound=170, workers=1)
        near = np.isfinite(d); cc = np.zeros(N, np.int16); cg = np.zeros(N, np.int8); cd = np.full(N, 999.0, np.float32)
        jj = ci[j[near]]
        dx = (lon[near] - plon[jj]) * 111319.49 * np.cos(np.radians(lat[near])); dy = (lat[near] - plat[jj]) * 110574.0
        cc[near] = pcls[jj]; cd[near] = np.hypot(dx, dy); cg[near] = hasout[jj]
        np.savez(f'{OUT}/e/{p}.npz', lon=lon, lat=lat, area=area.astype(np.float32), width=width.astype(np.float32), floor=floor.astype(np.int16), height=height.astype(np.float32), sd=sd,
                 bc=bc, bt=bt, lc=lc, lt=lt_, la=la, lid=lid, lr=lr, pc=pc, pk=pk, ps=ps, pd=pd, nb=nb, ns=ns, kr=kr, cc=cc, cd=cd, cg=cg, cond=cond, ix=ix, iy=iy)
        print(f'{p} {N:,} buildings · OSM building use {(bc > 0).sum():,} · in land with a use {(lc > 0).sum():,} · in residential land {lr.sum():,} · with a point {(pc > 0).sum():,} · shops {(ns > 0).sum():,} · known homes {kr.sum():,} · condominium points {ncond[0]:,} on a building {ncond[1]:,} beside one {ncond[2]:,} · {time.time() - t0:.1f}s', flush=True)

if __name__ == '__main__':
    main(sys.argv[1:])
