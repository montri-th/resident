#!/usr/bin/env python3
"""Hold-out: only the district totals are known; how well does each way of spreading people find the subdistricts?
misplaced = share of people put in the wrong subdistrict (half of the summed absolute differences over all people).
Left out: the five subdistricts Building V4 has no table for, and subdistricts alone in their district."""
import glob, json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from importlib import import_module
ru = import_module('09_rules')
OUT = os.environ.get('RES_WORK', 'work') + '/out'
tb = json.load(open(f'{OUT}/tables.json')); tags = json.load(open(f'{OUT}/evidence_tags.json'))
SD = {}
for s in tb['subdistricts']: SD.setdefault(s['prov'], []).append(s)

def provinces(): return sorted(os.path.basename(f)[:3] for f in glob.glob(f'{OUT}/e/*.npz'))
def load(p):
    a = np.load(f'{OUT}/e/{p}.npz'); return {k: a[k] for k in a.files}

def score(W):
    """W: {province: weight per subdistrict} → pooled figures"""
    tot = miss = 0.0; ape = []; per = {}
    for p, w in W.items():
        sds = SD[p]; pop = np.array([(s['pop'] or 0) if s['count'] else 0 for s in sds], float); dc = np.array([s['code'][:4] for s in sds]); t0 = m0 = 0.0
        for d in np.unique(dc):
            i = np.nonzero((dc == d) & (pop > 0))[0]
            if len(i) < 2 or w[i].sum() <= 0: continue
            est = pop[i].sum() * w[i] / w[i].sum(); e = np.abs(est - pop[i])
            t0 += pop[i].sum(); m0 += e.sum() / 2; ape += list(e / pop[i])
        tot += t0; miss += m0; per[p] = m0 / max(t0, 1) * 100
    ape = np.array(ape)
    return {'misplaced': miss / tot * 100, 'mdape': float(np.median(ape)) * 100, 'p90': float(np.quantile(ape, .9)) * 100, 'n': len(ape), 'per': per}
def say(n, r): print(f"{n:56s} misplaced {r['misplaced']:5.2f}% · MdAPE {r['mdape']:5.1f}% · p90 {r['p90']:5.1f}% · n {r['n']}", flush=True)
