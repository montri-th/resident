import json, sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import crawl_common as c
from concurrent.futures import ThreadPoolExecutor
tr = c.get(f'{c.API}/population/temporalRange')['value']
lv0 = c.get(f'{c.API}/base/info/lv0')['value']
provs = lv0['provinceInfos']
def one(p):
    base = c.get(f"{c.API}/base/info/lv1/{p['id']}")['value']
    bld = c.get(f"{c.API}/building/info/lv1/{p['id']}?currentDetailType=S&version=V4")['value']['subdistrictDatas']
    dist = {d['id']: d for d in base['districtInfos']}
    out = []
    for s in base['subdistrictInfos']:
        row = ((bld.get(s['id']) or {}).get('rows') or [None])[0]
        out.append({'id': s['id'], 'code': s['code'], 'th': s['nameTh'], 'en': s['nameEn'], 'areaSqm': s['areaSqm'], 'extent': s['extent'],
                    'prov': p['abbrEn'], 'provCode': p['code'],
                    'gfa': row['area'] if row else None, 'pop': row['popCount'] if row else None, 'count': row['count'] if row else None,
                    'avgFloor': row['avgFloor'] if row else None})
    return p['abbrEn'], out, len(base['districtInfos']), len(base['municipalityInfos'])
with ThreadPoolExecutor(4) as ex:
    res = list(ex.map(one, provs))
sds = [s for _, o, _, _ in res for s in o]
# a subdistrict Building V4 has no row for keeps its registered people: they come from the register file of the
# Population demo (same measure, same month; equal in every other subdistrict), and 13_gap.py says where they are put
REG = os.environ.get('RES_POPULATION', '../population') + '/data/subdistricts'
def register(code, prov): return json.load(open(f'{REG}/{prov}.json'))['areas'][f'{prov}/S/{code}']['tot'][-1]
for s in sds:
    if s['pop'] is None: s['pop'] = register(s['code'], s['prov']); s['popFrom'] = 'register'
json.dump({'month': f"{tr['maxY']:04d}-{tr['maxM']:02d}", 'provinces': [{k: p[k] for k in ('id','code','nameTh','nameEn','abbrEn','areaSqm','extent')} for p in provs], 'subdistricts': sds}, open('out/tables.json', 'w'), ensure_ascii=False)
print('month', tr, 'provinces', len(provs), 'districts', sum(r[2] for r in res), 'subdistricts', len(sds), 'municipalities', sum(r[3] for r in res))
print('with building row', sum(1 for s in sds if s['count']), 'buildings', sum(s['count'] or 0 for s in sds), 'gfa', sum(s['gfa'] or 0 for s in sds), 'pop', sum(s['pop'] or 0 for s in sds))
print('no building row', [(s['code'], s['th'], s['pop']) for s in sds if not s['count']][:20])
# plan: z12 tiles by extent
W = 2 * math.pi * 6378137.0
def tiles(ext, z):
    n = 2 ** z
    x0, y0, x1, y1 = ext
    tx0 = int((x0 + W / 2) / W * n); tx1 = int((x1 + W / 2) / W * n); ty0 = int((W / 2 - y1) / W * n); ty1 = int((W / 2 - y0) / W * n)
    return [(x, y) for x in range(tx0, tx1 + 1) for y in range(ty0, ty1 + 1)]
for z in (11, 12, 13):
    n = sum(len(tiles(s['extent'], z)) for s in sds if s['count'])
    print('z', z, 'tile×subdistrict pairs', n)
