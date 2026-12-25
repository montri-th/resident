#!/usr/bin/env python3
"""CityMETER · Resident — every point of the family's datasets and of OpenStreetMap that says what a building is used for.
out/points.npz: lon, lat, cls, kind, src · out/points_meta.json: sources with counts.
kind  C campus (the building at the point, and the campus round it where no outline is known) · B one building ·
      X a building of a known site (exact: the point stands in it) · S a shop on a ground floor · R known homes"""
import json, os, collections
import numpy as np
F = os.environ.get('RES_WORK', 'work') + '/fam/'
OUT = os.environ.get('RES_WORK', 'work') + '/out/'
RES, MIX, COM, OFF, HOT, IND, GOV, HEA, EDU, REL, TRA, LEI, AGR, MIL, SHOP = 1, 2, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 30, 40
J = lambda p: json.load(open(F + p, encoding='utf-8'))
P, S = [], []
def add(src, cls, kind, pts):
    n = 0; si = len(S)
    for lon, lat in pts:
        if lon is None or lat is None: continue
        lon, lat = float(lon), float(lat)
        if not (97 < lon < 106 and 5 < lat < 21): continue
        P.append((lon, lat, cls, kind, si)); n += 1
    S.append({'src': src, 'cls': cls, 'kind': kind, 'n': n})

d = J('hotel/data/hotels.json'); c = d['cols']; g = [x['id'] for x in d['groups']]
rows = range(len(c['key']))
add('hotel: hotel, resort, guesthouse, bungalow', HOT, 'B', ((c['lon'][i], c['lat'][i]) for i in rows if g[c['group'][i]] in ('hotel', 'resort', 'guesthouse', 'bungalow')))
add('hotel: buildings of multi-building sites', HOT, 'X', (p for k, v in d['siteGroups'].items() if g[c['group'][int(k)]] in ('hotel', 'resort', 'guesthouse', 'bungalow') for p in v['pts']))
d = J('office/data/offices.json'); c = d['cols']
add('office', OFF, 'B', zip(c['lon'], c['lat']))
d = J('factory/data/factories.json'); c = d['cols']
add('factory', IND, 'B', ((c['lon'][i], c['lat'][i]) for i in range(len(c['key'])) if c['moi'][i] != 3))
add('factory: buildings of factory sites', IND, 'X', (p for v in J('factory/data/factory-sites.json')['sites'].values() for p in v['pts']))
d = J('governmentoffice/data/offices.json'); c = d['cols']; T = d['types']
gt = lambda ids: ((c['lon'][i], c['lat'][i]) for i in range(len(c['key'])) if c['type'][i] in ids)
add('government office: administration, courts, prisons, other', GOV, 'B', gt({0, 1, 2, 3, 4, 5, 10, 11, 12, 13, 14, 15, 16, 17, 18, 21}))
add('government office: police and fire stations', GOV, 'B', gt({6, 8, 9}))
add('government office: police posts', GOV, 'X', gt({7}))
add('government office: buildings of sites', GOV, 'X', (p for v in J('governmentoffice/data/sites.json')['sites'].values() for p in v['pts']))
for f, spec in (('education', [('schools, colleges, universities, child centres', EDU, 'C', set(range(22, 40))), ('non-formal education, libraries', EDU, 'X', {40, 41}), ('museums', LEI, 'B', {42})]),
                ('religion', [('temples, monasteries, mosques, churches', REL, 'C', set(range(43, 49))), ('shrines, cemeteries, crematoria', REL, 'X', {49, 50, 51, 52}), ('historic sites', LEI, 'X', {53, 54})]),
                ('community', [('village halls', GOV, 'X', {57})])):
    d = J(f'governmentoffice/data/groups/{f}.json'); c = d['cols']
    for name, cls, kind, ids in spec:
        add(f'government office/{f}: {name}', cls, kind, gt(ids))
d = J('hospital/data/hospitals.json'); c = d['cols']; g = [x['id'] for x in d['groups']]
rows = range(len(c['key']))
add('hospital: hospitals', HEA, 'C', ((c['lon'][i], c['lat'][i]) for i in rows if g[c['group'][i]] in ('regional', 'private', 'community', 'public_other')))
add('hospital: subdistrict hospitals and health centres', HEA, 'B', ((c['lon'][i], c['lat'][i]) for i in rows if g[c['group'][i]] in ('subdistrict', 'center')))
add('hospital: clinics', SHOP, 'S', ((c['lon'][i], c['lat'][i]) for i in rows if g[c['group'][i]] == 'clinic'))
add('hospital: buildings of hospital sites', HEA, 'X', (p for k, v in d['siteGroups'].items() if g[c['group'][int(k)]] != 'clinic' for p in v['pts']))
d = J('school/data/schools.json'); c = d['cols']
add('school', EDU, 'C', zip(c['lon'], c['lat']))
d = J('university/data/universities.json')['sites']
add('university sites', EDU, 'C', zip(d['lon'], d['lat']))
d = J('temple/data/places.json'); fi = {k: i for i, k in enumerate(d['fields'])}
add('temple', REL, 'C', ((r[fi['lon']], r[fi['lat']]) for r in d['rows'] if len(r) > fi['lat'] and r[fi['lat']] is not None))
d = J('marketfoodcourt/data/markets.json')
add('market', COM, 'B', ((r[7], r[8]) for r in d['rows'] if r[3] in (0, 1, 2, 3)))
V = [r for r in J('shoppingcenter/data/venues.json')['rows'] if r.get('located') and r.get('countable') and r.get('status') == 'supply']
add('shopping centre: malls, community malls, outlets, host stores', COM, 'B', ((r['lon'], r['lat']) for r in V if r['group'] in ('mall', 'community', 'outlet', 'hoststore', 'other', 'component')))
add('shopping centre: markets', COM, 'B', ((r['lon'], r['lat']) for r in V if r['group'] == 'market'))
add('shopping centre: fuel stations with shops', TRA, 'B', ((r['lon'], r['lat']) for r in V if r['group'] == 'fuel'))
add('shopping centre: buildings of sites', COM, 'X', (p for v in J('shoppingcenter/data/venue-sites.json')['sites'].values() for p in v['points']))
d = J('grocery/data/grocery.json'); big = {1, 2, 3}
add('grocery: hypermarkets, supermarkets, wholesale', COM, 'B', ((r[5], r[6]) for r in d['rows'] if r[2] in big))
add('grocery: convenience stores', SHOP, 'S', ((r[5], r[6]) for r in d['rows'] if r[2] not in big))
d = J('restaurant/data/restaurants.json')['cols']; n = 4194304
gx, gy = np.array(d['gx'], float), np.array(d['gy'], float)
add('restaurant', SHOP, 'S', zip(gx / n * 360 - 180, np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * gy / n))))))
for r, f, cls, kind in (('furniture', 'shops.json', COM, 'B'), ('carservice', 'shops.json', COM, 'B'), ('cinematheatre', 'shops.json', LEI, 'B'), ('bank', 'shops.json', SHOP, 'S'), ('apparel', 'shops.json', SHOP, 'S'), ('beautystores', 'shops.json', SHOP, 'S'), ('beautyclinic', 'shops.json', SHOP, 'S'), ('goldshops', 'shops.json', SHOP, 'S'), ('hobbystores', 'shops.json', SHOP, 'S'), ('massagespa', 'shops.json', SHOP, 'S'), ('nail', 'shops.json', SHOP, 'S'), ('pet', 'shops.json', SHOP, 'S'), ('salonbarber', 'shops.json', SHOP, 'S'), ('sportstores', 'shops.json', SHOP, 'S'), ('camera', 'camera.json', SHOP, 'S')):
    add(r, cls, kind, ((x.get('longitude'), x.get('latitude')) for x in J(f'{r}/data/{f}')['rows'] if not x.get('mallId')))
add('transit stations', TRA, 'B', ((s['lng'], s['lat']) for s in J('transit/data/transit.json')['stations'] if s['status'] == 'operating'))
d = J('touristdestination/data/tourism.json'); c = d['cols']
keep = {i for i, t in enumerate(d['types']) if t['th'].startswith(('พิพิธภัณฑ์', 'ห้างสรรพสินค้า', 'ศูนย์กีฬา', 'สวนสัตว์', 'ธีมปาร์ค', 'สวนสนุก', 'ศูนย์วัฒนธรรม', 'พระตำหนัก', 'โรงละคร', 'ศูนย์ประชุมฯ', 'ศูนย์ศึกษาธรรมชาติ', 'ศูนย์วิจัย'))}
add('tourist destination: museums, theme parks, sports, culture', LEI, 'X', ((c['lon'][i], c['lat'][i]) for i in range(len(c['key'])) if c['type'][i] in keep))
# known homes
d = J('condominium/data/record-points.json'); add('condominium', RES, 'R', ((x / 1e5, y / 1e5) for x, y in zip(d['x'], d['y']) if x and y))
d = J('housingestate/data/record-points.json'); add('housing estate permits', RES, 'R', ((x / 1e5, y / 1e5) for x, y in zip(d['x'], d['y']) if x and y))
# OpenStreetMap nodes (the family's own points are often the same places; a place counted twice changes nothing)
N = np.load(os.environ.get('RES_WORK', 'work') + '/osm/node.npz', allow_pickle=True)
tg = N['tags'][N['tag']]
skip = {'power=generator', 'man_made=water_tower', 'tourism=attraction', 'tourism=apartment', 'historic=memorial', 'historic=monument', 'amenity=parking', 'tourism=camp_site', 'tourism=caravan_site', 'leisure=playground', 'leisure=pitch', 'leisure=park', 'leisure=swimming_pool'}
KIND = {SHOP: 'S', EDU: 'C', REL: 'C'}
for cls in sorted(set(N['cls'].tolist())):
    m = (N['cls'] == cls) & ~np.isin(tg, list(skip))
    kind = KIND.get(cls, 'B')
    if cls == HEA:
        h = m & (tg == 'amenity=hospital'); add('OpenStreetMap node: hospital', HEA, 'C', zip(N['lon'][h], N['lat'][h]))
        m = m & (tg != 'amenity=hospital')
    if cls == COM:
        kind = 'B'
    add(f'OpenStreetMap node: class {cls}', cls, kind, zip(N['lon'][m], N['lat'][m]))
a = np.array([(p[0], p[1]) for p in P]); order = np.argsort(a[:, 0], kind='stable')
np.savez(OUT + 'points.npz', lon=a[order, 0], lat=a[order, 1], cls=np.array([P[i][2] for i in order], np.int16), kind=np.array([P[i][3] for i in order]), src=np.array([P[i][4] for i in order], np.int16))
json.dump(S, open(OUT + 'points_meta.json', 'w'), ensure_ascii=False, indent=1)
print(len(P), 'points'); [print(f"{s['n']:>8,} {s['kind']} {s['cls']:>3} {s['src']}") for s in S]
