"""ctypes wrapper of mvtfast.c"""
import ctypes, os
import numpy as np
_lib = ctypes.CDLL(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'libmvtfast.so'))
_d = np.ctypeslib.ndpointer(np.float64, flags='C_CONTIGUOUS')
_i = np.ctypeslib.ndpointer(np.int32, flags='C_CONTIGUOUS')
_lib.mvt_parse.argtypes = [ctypes.c_char_p, ctypes.c_size_t, ctypes.c_char_p, ctypes.c_int, ctypes.c_int, ctypes.c_int, _d, _i, _i, _i, _i, _i]
_lib.mvt_parse.restype = ctypes.c_int
_lib.pip_match.argtypes = [ctypes.c_int, _i, _i, _i, _i, _d, ctypes.c_int, _d, _d, ctypes.c_double, _i, _d]
_lib.pip_match.restype = ctypes.c_int
LAYER = b'building-detail'


class Tile:
    __slots__ = ('n', 'out', 'bbox', 'feat_ring', 'ring_off', 'coords', 'extent', 'n_all')


def parse(buf, layer=LAYER):
    """Polygon features of one tile: Tile with out[n,11] = area_full, cx_full, cy_full, area_clip, cx_clip, cy_clip, floor, height, ring length, interior x, interior y."""
    t = Tile()
    if not buf:
        t.n = 0; t.out = np.zeros((0, 11)); t.extent = 4096; t.n_all = 0
        t.bbox = np.zeros((0, 4), np.int32); t.feat_ring = np.zeros(1, np.int32); t.ring_off = np.zeros(1, np.int32); t.coords = np.zeros((0, 2), np.int32)
        return t
    mf = max(1024, len(buf) // 8)
    while True:
        mr, mc = mf * 2, mf * 12
        out = np.zeros((mf, 11)); bbox = np.zeros((mf, 4), np.int32); fr = np.zeros(mf + 1, np.int32); ro = np.zeros(mr + 1, np.int32); co = np.zeros((mc, 2), np.int32)
        cnt = np.zeros(4, np.int32)
        n = _lib.mvt_parse(buf, len(buf), layer, mf, mr, mc, out, bbox, fr, ro, co, cnt)
        if n == -2:
            mf *= 2
            continue
        if n < 0:
            raise ValueError('malformed vector tile')
        break
    t.n = n; t.out = out[:n]; t.bbox = bbox[:n]; t.feat_ring = fr[:n + 1]; t.ring_off = ro[:cnt[0] + 1]; t.coords = co[:cnt[1]]
    t.extent = int(cnt[2]); t.n_all = int(cnt[3])
    return t


def match(t, px, py, tol):
    """For each point (tile units): index of the feature that contains it (the smallest such), else the nearest within tol; -1 = none."""
    px = np.ascontiguousarray(px, np.float64); py = np.ascontiguousarray(py, np.float64)
    of = np.full(len(px), -1, np.int32); od = np.full(len(px), -1.0)
    if t.n and len(px):
        _lib.pip_match(t.n, np.ascontiguousarray(t.bbox), np.ascontiguousarray(t.feat_ring), np.ascontiguousarray(t.ring_off), np.ascontiguousarray(t.coords),
                       np.ascontiguousarray(t.out[:, 0]), len(px), px, py, float(tol), of, od)
    return of, od
