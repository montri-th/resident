#!/usr/bin/env python3
"""CityMETER · Resident — the country in squares of 60 arc-seconds (data/cells/TH.bin) from the squares of the provinces of a round.
usage: 18_country_cells.py --round <out dir of 16_round.py> --to <data dir to write>     the same sums as the end of 12_pack.py"""
import argparse, glob, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from importlib import import_module
pk = import_module('12_pack'); COLS = 10800
ap = argparse.ArgumentParser(); ap.add_argument('--round', required=True); ap.add_argument('--to', required=True); a = ap.parse_args(); nat = {}
for f in sorted(glob.glob(f'{a.round}/[A-Z][A-Z][A-Z].npz')):
    c = np.load(f); row, col = c['cell'] // COLS, c['cell'] % COLS; u, inv = np.unique((row // 20) * (COLS // 20) + col // 20, return_inverse=True)
    for k, v in zip(u, np.bincount(inv, c['tenths'], len(u))): nat[int(k)] = nat.get(int(k), 0) + v
k = np.array(sorted(nat), np.int64); t = np.maximum(np.round(np.array([nat[int(q)] for q in k]) / 10), 0).astype(np.int64); q = t > 0; k, t = k[q], t[q]
inter = np.empty(2 * len(k), np.uint64); inter[0::2] = np.diff(k, prepend=0).astype(np.uint64); inter[1::2] = t.astype(np.uint64); data = b'RSN1' + pk.varints([len(k)]) + pk.varints(inter)
open(f'{a.to}/cells/TH.bin', 'wb').write(data); print('TH', f'{len(k):,} squares · {len(data) / 1e3:,.0f} KB · people {int(t.sum()):,}')
