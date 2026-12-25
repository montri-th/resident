#!/usr/bin/env python3
"""CityMETER · Resident — from evidence to a use class and a weight per building (rule set resident-rules/1).

One building, one class; the first rule that applies decides (RULES, in this order):
  1 condo       a registered condominium stands here (4 floors or more, no hospital, school or mall evidence)  → home
  2 osm         OpenStreetMap says what the building is (building=<use>, or a use tag on the building)
  3 place       a place of the family's datasets, or an OpenStreetMap place, stands on the building
  4 land        the building stands in land with a use (a school's, a temple's, a factory's … outline)
  5 ring        beside a school, temple or hospital whose outline nobody mapped, close enough that at least about 7 in 10
                such buildings belong to the campus where the outline is known (RING)
  6 wide        22 m wide or more and nothing says homes: among buildings whose use is mapped, about 1 in 4 or fewer are homes
  7 small       under 20 m² of ground: a shed, a booth, a shrine
  8 shop        shops on the ground floor: 80 m² per shop comes off; a one-floor shop of up to 400 m² leaves altogether
What is left is a home. Its weight is the square root of its home floor area (GAMMA), and a condominium's floor area
times KAPPA when that is more (its podium apart from its tower: PODIUM_FLOORS, TOWER_M2). People of a subdistrict are shared over its homes by weight."""
import numpy as np
RES, MIX, COM, OFF, HOT, IND, GOV, HEA, EDU, REL, TRA, LEI, AGR, WIDE, SMALL = 1, 2, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22
MIL, SHOP = 30, 40
WHY = {'none': 0, 'condo': 1, 'osm': 2, 'place': 3, 'land': 4, 'ring': 5, 'wide': 6, 'small': 7, 'shop': 8}
P = dict(CAPS=[(9, 5), (12, 8), (15, 12), (20, 20)], RING={EDU: [(25, 0), (60, 350)], REL: [(30, 0), (45, 200), (60, 350)], HEA: [(25, 0), (60, 350)]},
         WIDE_M=22.0, SMALL_M2=20.0, SHOP_M2=80.0, ONE_FLOOR_SHOP_M2=400.0, GAMMA=0.5, KAPPA=0.015, PODIUM_FLOORS=8, TOWER_M2=1500.0, TALL=(30, 0.6))

def cap_floors(width, floor, caps, p=P):
    f = np.maximum(floor.astype(float), 1.0); lo = 0.0
    for w, m in caps:
        s = (width >= lo) & (width < w); f[s] = np.minimum(f[s], m); lo = w
    # Building V4 counts a floor every 2.8–3 m to the very top. Above 30 floors six in ten of its floors are counted: registered
    # condominiums whose box is 85 m or taller have about a fifth fewer floors than it says, the tallest a third fewer.
    n, share = p['TALL']; return np.where(f > n, np.round(n + (f - n) * share), f)

def classify(e, tags, p=P, skip=()):
    """→ dict(cls, why, floors, gfa, home, weight, shops, condo)"""
    area = e['area'].astype(float); width = e['width'].astype(float); n = len(area)
    fl = cap_floors(width, e['floor'], p['CAPS']) if 'caps' not in skip else np.maximum(e['floor'].astype(float), 1.0)
    gfa = area * fl
    bt = np.array(list(tags['building']) + [''], dtype=object); lt = np.array(list(tags['land']) + [''], dtype=object)
    pc, pk, ns, bc, lc, la, lr, cond = (e[k] for k in ('pc', 'pk', 'ns', 'bc', 'lc', 'la', 'lr', 'cond'))
    btag, ltag = bt[e['bt']], lt[e['lt']]
    cls = np.full(n, RES, np.int16); why = np.zeros(n, np.int8); shops = ns.astype(float).copy()
    def put(m, c, w):
        cls[m] = c if np.isscalar(c) else c[m]; why[m] = WHY[w]
    terrace = (area >= 300) & (width <= 20) & (area >= 4 * np.maximum(width, 1) ** 2)       # a row of units drawn as one building
    slight = (width < 12) & (area < 250)
    if 'small' not in skip: put(area < p['SMALL_M2'], SMALL, 'small')
    if 'wide' not in skip: put((width >= p['WIDE_M']) & ~((lr == 1) & (fl >= 5)), WIDE, 'wide')
    if 'ring' not in skip:
        for c, steps in p['RING'].items():
            near = (e['cc'] == c) & (e['cg'] == 0) & (lc == 0) & (bc == 0)
            for r, a0 in steps: put(near & (e['cd'] <= r) & (area >= max(a0, 1)), c, 'ring')
    mixed_land = np.zeros(n, bool)
    if 'land' not in skip:
        com = (lc == COM) & np.isin(ltag, ['landuse=commercial', 'landuse=retail']); ind = (lc == IND) & (ltag == 'landuse=industrial')
        big = (width >= 20) | (area >= 1500)
        put((lc >= 10) & (lc < 30) & ~com & ~ind & (lc != OFF), lc, 'land')
        put((lc == OFF) & big, OFF, 'land')
        put(ind & ~(slight & (la > 500000)), IND, 'land')                                    # houses inside an industrial district stay
        put(com & (big | (fl <= 1)), COM, 'land')
        mixed_land = com & ~big & (fl > 1); put(mixed_land, MIX, 'land')
    if 'place' not in skip:
        q = (pc >= 10) & (pc < 30)
        unit = q & (pk == 'B') & ((terrace & np.isin(pc, [HOT, OFF, COM, GOV, IND, LEI, TRA])) | ((pc == IND) & slight))
        shops[unit] += 1; put(q & ~unit, pc, 'place')
    if 'osm' not in skip:
        b = bc > 0; roof = btag == 'building=roof'
        put(b & ~roof & np.isin(bc, [COM, OFF, HOT, IND, GOV, HEA, EDU, REL, TRA, LEI, AGR]), bc, 'osm'); put(roof, SMALL, 'osm')
        put((bc == RES) | (bc == MIL), RES, 'osm'); put(bc == MIX, MIX, 'osm')
        shops[bc == SHOP] = np.maximum(shops[bc == SHOP], 1)
    known = (cond > 0) & (fl >= 4) & ~np.isin(cls, [HEA, EDU, COM])
    if 'condo' not in skip: put(known, RES, 'condo')
    home = np.where(np.isin(cls, [RES, MIX]), gfa, 0.0)
    if 'shop' not in skip:
        s = (cls == RES) & (shops > 0) & ~known
        one = s & (fl <= 1) & (area <= p['ONE_FLOOR_SHOP_M2']); put(one, COM, 'shop'); home[one] = 0
        up = s & ~one; home[up] = np.maximum(gfa - np.minimum(p['SHOP_M2'] * shops, area), 0)[up]; put(up, MIX, 'shop')
        full = (cls == MIX) & (mixed_land | (bc == MIX)); home[full] = np.maximum(gfa - area, 0)[full]
        put(up & (home <= 0), COM, 'shop')                                                     # nothing left above or behind the shops
    w = np.maximum(home, 0) ** p['GAMMA']
    flat = home > 0
    flat &= known | ((bc == RES) & np.isin(btag, ['building=apartments', 'building=condominium', 'building=dormitory', 'building=condo', 'building=flats']) & (fl >= 5))
    # a tower on a podium is drawn as one box: above the 8th floor a flat's box counts at most 1,500 m² a floor
    box = np.where((fl > p['PODIUM_FLOORS']) & (area > p['TOWER_M2']), area * p['PODIUM_FLOORS'] + p['TOWER_M2'] * (fl - p['PODIUM_FLOORS']), gfa)
    w = np.where(flat, np.maximum(w, p['KAPPA'] * np.minimum(home, box)), w)
    return dict(cls=cls, why=why, floors=fl, gfa=gfa, home=home, weight=w, shops=shops, flat=flat)
