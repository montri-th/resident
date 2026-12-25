#!/usr/bin/env python3
"""python3 -I check_pack.py [folder] — the pack's bytes, totals and links, read by code that shares nothing with reader.mjs."""
import hashlib, json, os, sys

root = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.abspath(__file__))
path = lambda *a: os.path.join(root, *a)
load = lambda name: json.load(open(path(name), encoding='utf-8'))
results = []


def check(name, ok, detail=''):
    results.append(bool(ok)); print('PASS' if ok else 'FAIL', name, detail)


def integers(data, at=4):
    out, value, shift = [], 0, 0
    for byte in data[at:]:
        value |= (byte & 127) << shift
        if byte > 127: shift += 7
        else: out.append(value); value, shift = 0, 0
    return out


# 1 · bytes
listed = dict(reversed(line.split('  ', 1)) for line in open(path('SHA256SUMS'), encoding='utf-8').read().splitlines())
found = {os.path.relpath(os.path.join(d, f), root).replace(os.sep, '/') for d, _, fs in os.walk(root) for f in fs if '__pycache__' not in d} - {'SHA256SUMS'}
wrong = [f for f in listed if f not in found or hashlib.sha256(open(path(f), 'rb').read()).hexdigest() != listed[f]]
check('SHA-256 of every file', not wrong and found == set(listed), f'{len(listed)} files' + (f' · wrong {wrong[:3]} · unlisted {sorted(found - set(listed))[:3]}' if wrong or found != set(listed) else ''))

# 2 · areas add up at every level
contract, areas, subs = load('contract.json'), load('areas.json'), load('subdistricts.json')
ac, sc = areas['columns'], subs['columns']
A = {k: dict(zip(ac, r)) for k, r in areas['rows'].items()}
S = {k: dict(zip(sc, r)) for k, r in subs['rows'].items()}
counts = [f'age{5 * i}-{5 * i + 4}' for i in range(20)] + ['age100plus', 'ageUnknown']
levels = {'province': lambda c, v: v['province'], 'district': lambda c, v: f"{v['province']}/D/{c[:4]}"}
check('the country is the sum of its subdistricts', all(sum(v[f] for v in S.values()) == A['TH'][f] for f in ['people', 'people5yAgo'] + counts), f"{A['TH']['people']:,} people")
for level, key in levels.items():
    total = {}
    for c, v in S.items():
        for f in ['people', 'people5yAgo'] + counts: total[key(c, v), f] = total.get((key(c, v), f), 0) + v[f]
    ids = {k for k, _ in total}
    check(f'every {level} is the sum of its subdistricts', all(A[k][f] == n for (k, f), n in total.items()), f'{len(ids)} areas')
check('ages add up in every area', all(sum(v[f] for f in counts) == v['people'] for v in list(A.values()) + list(S.values())), f'{len(A) + len(S):,} areas')
check('number of areas', len(S) == 7436 and len(A) == 1 + 77 + 928, f'{len(S):,} subdistricts, {len(A):,} larger areas')

# 3 · cells return every subdistrict's total
people, cells, table_ok, order_ok = {}, 0, True, True
for name in contract['cells']['degrees']:
    data = open(path('cells', f'{name}.rsp1'), 'rb').read(); order_ok &= data[:4] == b'RSP1'
    v = integers(data); n = v[0]; rows = [v[1 + 26 * k:27 + 26 * k] for k in range(n)]; at = 1 + 26 * n; blocks = v[at]; at += 1 + 3 * blocks
    for r in rows:
        s = S[str(r[0])]; table_ok &= r[1:] == [s['people'], s['people5yAgo'], s['spreadEvenly']] + [s[f] for f in counts]
    for _ in range(blocks):
        groups = v[at]; at += 1
        for _ in range(groups):
            code, m = str(rows[v[at]][0]), v[at + 1]; at += 2; run = v[at:at + 2 * m]; at += 2 * m; cells += m
            people[code] = people.get(code, 0) + sum(run[1::2]); order_ok &= sum(run[0::2]) < 14400
    order_ok &= at == len(v)
check('cells return the register total of every subdistrict', all(people.get(c, 0) == s['people'] * 10 for c, s in S.items()), f'{cells:,} cells, {sum(people.values()) / 10:,.1f} people')
check('the table inside each file equals subdistricts.json', table_ok)
check('every file is read to its last byte', order_ok, f"{len(contract['cells']['degrees'])} files")
check('subdistricts without a building table are marked', sorted(c for c, s in S.items() if s['spreadEvenly']) == contract['spreadEvenly']['codes'] and all(S[c]['homes'] is None for c in contract['spreadEvenly']['codes']),
      f"{len(contract['spreadEvenly']['codes'])} subdistricts, {sum(S[c]['people'] for c in contract['spreadEvenly']['codes']):,} people")

# 4 · the test circles against buildings added one by one
circles, limit = load('test-circles.json')['circles'], contract['accuracy']['testCircleLimit']
off = [(c['id'], r, c['expected'][r]['people'], b) for c in circles for r, b in c['buildings'].items() if abs(c['expected'][r]['people'] - b) > max(10, limit[r] * b)]
check('cells stay close to buildings added one by one', not off, f"{sum(len(c['buildings']) for c in circles)} circles" + (f' · {off}' if off else ''))
print(f'{sum(results)} of {len(results)} checks pass'); sys.exit(0 if all(results) else 1)
