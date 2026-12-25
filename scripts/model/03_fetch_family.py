#!/usr/bin/env python3
"""CityMETER · Resident — the use evidence of the family's datasets, pinned by commit (public repositories, read only)."""
import hashlib, json, os, subprocess, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
OUT = os.environ.get('RES_WORK', 'work') + '/fam'
WANT = {
 'hotel': ['data/hotels.json'],
 'office': ['data/offices.json'],
 'factory': ['data/factories.json', 'data/factory-sites.json', 'industrialestate/data/estates.json', 'industrialestate/data/boundaries.geojson'],
 'governmentoffice': ['data/offices.json', 'data/sites.json', 'data/groups/community.json', 'data/groups/education.json', 'data/groups/religion.json'],
 'hospital': ['data/hospitals.json'],
 'school': ['data/schools.json', 'data/learning.json'],
 'university': ['data/universities.json', 'data/campus.json'],
 'temple': ['data/places.json', 'data/areas.json'],
 'marketfoodcourt': ['data/markets.json'],
 'park': ['data/parks.json'],
 'artsedutainment': ['data/arts-edutainment.json'],
 'condominium': ['data/condos.json', 'data/record-points.json', 'data/records.json'],
 'housingestate': ['data/estates.json', 'data/extents.json', 'data/record-extents.json', 'data/record-points.json', 'data/records.json'],
 'shoppingcenter': ['data/venues.json', 'data/venue-sites.json', 'data/venue-buildings.geojson'],
 'transit': ['data/transit.json'],
 'touristdestination': ['data/tourism.json', 'data/destinations.json'],
}
# demos whose main file name is not known here: their build-report / data folder is listed by git
MORE = ['grocery', 'restaurant', 'pharmacy', 'fitness', 'camera', 'luxurybrands', 'opticalshops', 'cinematheatre', 'furniture', 'carservice', 'bank', 'sportstores', 'hobbystores', 'playground', 'company', 'touristdestination', 'transit', 'temple', 'shophouserent', 'shophousesale', 'beautyclinic', 'apparel', 'beautystores', 'goldshops', 'massagespa', 'nail', 'pet', 'salonbarber']

def head(repo):
    o = subprocess.run(['git', 'ls-remote', f'https://github.com/montri-th/{repo}', 'refs/heads/main'], capture_output=True, text=True, timeout=60, stdin=subprocess.DEVNULL).stdout.split()
    return o[0] if o else None

def grab(a):
    repo, sha, p = a
    dst = f'{OUT}/{repo}/{p}'
    url = f'https://raw.githubusercontent.com/montri-th/{repo}/{sha}/{p}'
    try:
        with urllib.request.urlopen(url, timeout=180) as r:
            b = r.read()
    except Exception as e:
        return repo, p, None, str(e)[:80]
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    open(dst, 'wb').write(b)
    return repo, p, {'bytes': len(b), 'sha256': hashlib.sha256(b).hexdigest()}, ''

repos = sorted(set(WANT) | set(MORE))
with ThreadPoolExecutor(6) as ex:
    heads = dict(zip(repos, ex.map(head, repos)))
jobs = [(r, heads[r], p) for r, ps in WANT.items() for p in ps]
with ThreadPoolExecutor(6) as ex:
    res = list(ex.map(grab, jobs))
rec = {r: {'commit': heads[r], 'files': {}} for r in repos}
for r, p, m, e in res:
    if m: rec[r]['files'][p] = m
    print(f"{r:20s} {p:45s} {m['bytes'] if m else 'MISSING ' + e}")
json.dump(rec, open(f'{OUT}/pins.json', 'w'), indent=1)
print({r: (h or '')[:7] for r, h in heads.items()})
