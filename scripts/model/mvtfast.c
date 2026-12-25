// CityMETER · Resident — fast reader of CityMETER Building V4 vector tiles (Mapbox Vector Tile 2.1, one layer).
// Per polygon feature: area and centroid of the whole feature and of its part inside the tile proper [0,extent]^2
// (Sutherland–Hodgman per ring; signed areas, so holes subtract), the floor and height attributes, its bounding box
// and its rings (for point matching). Also: match points to the feature that contains them or is nearest within a
// tolerance. No allocation is kept between calls.
// Build: gcc -O3 -march=native -shared -fPIC -o libmvtfast.so mvtfast.c -lm
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>

typedef struct { const uint8_t *p, *end; } R;

static int rd_varint(R *r, uint64_t *v) {
    uint64_t x = 0; int s = 0;
    while (r->p < r->end) {
        uint8_t b = *r->p++;
        x |= (uint64_t)(b & 0x7f) << s;
        if (!(b & 0x80)) { *v = x; return 1; }
        s += 7; if (s > 63) return 0;
    }
    return 0;
}
static int skip_field(R *r, int wt) {
    uint64_t v;
    switch (wt) {
        case 0: return rd_varint(r, &v);
        case 1: if (r->end - r->p < 8) return 0; r->p += 8; return 1;
        case 2: if (!rd_varint(r, &v) || (uint64_t)(r->end - r->p) < v) return 0; r->p += v; return 1;
        case 5: if (r->end - r->p < 4) return 0; r->p += 4; return 1;
    }
    return 0;
}
static inline int32_t unzig(uint32_t n) { return (int32_t)(n >> 1) ^ -(int32_t)(n & 1); }

// ---- polygon clip of one ring against the box [0,E]^2 (double coords), returns vertex count
static int clip_edge(const double *in, int n, double *out, int axis, double bound, int keep_less) {
    int m = 0;
    for (int i = 0; i < n; i++) {
        const double *a = in + 2 * i, *b = in + 2 * ((i + 1) % n);
        double av = a[axis], bv = b[axis];
        int ain = keep_less ? av <= bound : av >= bound;
        int bin = keep_less ? bv <= bound : bv >= bound;
        if (ain) { out[2 * m] = a[0]; out[2 * m + 1] = a[1]; m++; }
        if (ain != bin) {
            double t = (bound - av) / (bv - av);
            out[2 * m] = a[0] + t * (b[0] - a[0]); out[2 * m + 1] = a[1] + t * (b[1] - a[1]);
            out[2 * m + axis] = bound; m++;
        }
    }
    return m;
}
static void ring_moments(const double *c, int n, double *A, double *Cx, double *Cy) {
    double a = 0, cx = 0, cy = 0;
    for (int i = 0; i < n; i++) {
        const double *p = c + 2 * i, *q = c + 2 * ((i + 1) % n);
        double w = p[0] * q[1] - q[0] * p[1];
        a += w; cx += (p[0] + q[0]) * w; cy += (p[1] + q[1]) * w;
    }
    *A += a / 2; *Cx += cx / 6; *Cy += cy / 6;
}

// a point inside the feature: its centroid when that is inside, else the middle of the widest crossing of five scan lines
static void interior(const int32_t *co, const int32_t *ro, int r0, int r1, int ncoord, double cx, double cy, int bx0, int by0, int bx1, int by1, double *out) {
    double xs[512];
    double tries[6] = { cy, by0 + (by1 - by0) * 0.5, by0 + (by1 - by0) * 0.31, by0 + (by1 - by0) * 0.69, by0 + (by1 - by0) * 0.17, by0 + (by1 - by0) * 0.83 };
    double bestw = -1, bxx = cx, byy = cy;
    for (int t = 0; t < 6; t++) {
        double y = tries[t] + 1e-7; int n = 0;
        for (int r = r0; r < r1; r++) {
            int a = ro[r], b = (r + 1 < r1) ? ro[r + 1] : ncoord, m = b - a;
            for (int k = 0, j = m - 1; k < m; j = k++) {
                double yi = co[2 * (a + k) + 1], yj = co[2 * (a + j) + 1];
                if ((yi > y) != (yj > y) && n < 512) { double xi = co[2 * (a + k)], xj = co[2 * (a + j)]; xs[n++] = xi + (y - yi) / (yj - yi) * (xj - xi); }
            }
        }
        for (int i = 1; i < n; i++) { double v = xs[i]; int j = i - 1; while (j >= 0 && xs[j] > v) { xs[j + 1] = xs[j]; j--; } xs[j + 1] = v; }
        for (int i = 0; i + 1 < n; i += 2) {
            if (t == 0 && xs[i] < cx && cx < xs[i + 1]) { out[0] = cx; out[1] = cy; return; }
            double w = xs[i + 1] - xs[i]; if (w > bestw) { bestw = w; bxx = (xs[i] + xs[i + 1]) / 2; byy = tries[t]; }
        }
    }
    (void)bx0; (void)bx1; out[0] = bxx; out[1] = byy;
}

// out11: per feature [area_full, cx_full, cy_full, area_clip, cx_clip, cy_clip, floor(-1 = none), height(-1 = none), length of the rings, interior x, interior y]
// bbox: per feature [minx, miny, maxx, maxy]; feat_ring: nfeat+1 offsets into ring_off; ring_off: nring+1 offsets into coords (pairs)
// returns number of polygon features, or -1 (malformed), -2 (buffers too small). *counts = [nring, ncoord, extent, nfeat_all]
int mvt_parse(const uint8_t *buf, size_t len, const char *layer_name, int max_feat, int max_ring, int max_coord,
              double *out8, int32_t *bbox, int32_t *feat_ring, int32_t *ring_off, int32_t *coords, int32_t *counts) {
    R t = { buf, buf + len };
    int nfeat = 0, nring = 0, ncoord = 0, nfeat_all = 0, extent = 4096;
    size_t lname = strlen(layer_name);
    double *tmp1 = NULL, *tmp2 = NULL; int tmpcap = 0;
    int rc = 0;
    while (t.p < t.end) {
        uint64_t key, l;
        if (!rd_varint(&t, &key)) { rc = -1; goto done; }
        if ((key >> 3) != 3 || (key & 7) != 2) { if (!skip_field(&t, key & 7)) { rc = -1; goto done; } continue; }
        if (!rd_varint(&t, &l) || (uint64_t)(t.end - t.p) < l) { rc = -1; goto done; }
        R L = { t.p, t.p + l }; t.p += l;
        // pass 1: name, keys, values, extent
        int is_layer = 0; int nkeys = 0, nvals = 0;
        int key_floor = -1, key_height = -1;
        R s = L;
        // count values to allocate
        int vcap = 0; { R c = L; while (c.p < c.end) { uint64_t k, n; if (!rd_varint(&c, &k)) { rc = -1; goto done; } if ((k >> 3) == 4) vcap++; if ((k & 7) == 2) { if (!rd_varint(&c, &n) || (uint64_t)(c.end - c.p) < n) { rc = -1; goto done; } c.p += n; } else if (!skip_field(&c, k & 7)) { rc = -1; goto done; } } }
        double *vals = (double *)malloc(sizeof(double) * (vcap + 1));
        if (!vals) { rc = -2; goto done; }
        while (s.p < s.end) {
            uint64_t k, n;
            if (!rd_varint(&s, &k)) { free(vals); rc = -1; goto done; }
            int f = k >> 3, wt = k & 7;
            if (wt == 2) {
                if (!rd_varint(&s, &n) || (uint64_t)(s.end - s.p) < n) { free(vals); rc = -1; goto done; }
                const uint8_t *d = s.p; s.p += n;
                if (f == 1) { is_layer = (n == lname && memcmp(d, layer_name, n) == 0); }
                else if (f == 3) {
                    if (n == 15 && memcmp(d, "estimated_floor", 15) == 0) key_floor = nkeys;
                    else if (n == 8 && memcmp(d, "height_m", 8) == 0) key_height = nkeys;
                    nkeys++;
                } else if (f == 4) {
                    R v = { d, d + n }; double x = NAN;
                    while (v.p < v.end) {
                        uint64_t vk, vv;
                        if (!rd_varint(&v, &vk)) break;
                        int vf = vk >> 3, vw = vk & 7;
                        if (vf == 1 && vw == 2) { if (!rd_varint(&v, &vv) || (uint64_t)(v.end - v.p) < vv) break; char b[40]; size_t m = vv < 39 ? vv : 39; memcpy(b, v.p, m); b[m] = 0; char *e; double q = strtod(b, &e); x = (e == b) ? NAN : q; v.p += vv; }
                        else if (vf == 2 && vw == 5) { float fl; memcpy(&fl, v.p, 4); x = fl; v.p += 4; }
                        else if (vf == 3 && vw == 1) { double dl; memcpy(&dl, v.p, 8); x = dl; v.p += 8; }
                        else if ((vf == 4 || vf == 5) && vw == 0) { if (!rd_varint(&v, &vv)) break; x = (double)(int64_t)vv; }
                        else if (vf == 6 && vw == 0) { if (!rd_varint(&v, &vv)) break; x = (double)((int64_t)(vv >> 1) ^ -(int64_t)(vv & 1)); }
                        else if (vf == 7 && vw == 0) { if (!rd_varint(&v, &vv)) break; x = vv ? 1 : 0; }
                        else if (!skip_field(&v, vw)) break;
                    }
                    vals[nvals++] = x;
                }
            } else if (f == 5 && wt == 0) { if (!rd_varint(&s, &n)) { free(vals); rc = -1; goto done; } extent = (int)n; }
            else if (!skip_field(&s, wt)) { free(vals); rc = -1; goto done; }
        }
        if (!is_layer) { free(vals); continue; }
        double E = extent;
        // pass 2: features
        s = L;
        while (s.p < s.end) {
            uint64_t k, n;
            if (!rd_varint(&s, &k)) { free(vals); rc = -1; goto done; }
            int f = k >> 3, wt = k & 7;
            if (!(f == 2 && wt == 2)) { if (!skip_field(&s, wt)) { free(vals); rc = -1; goto done; } continue; }
            if (!rd_varint(&s, &n) || (uint64_t)(s.end - s.p) < n) { free(vals); rc = -1; goto done; }
            R F = { s.p, s.p + n }; s.p += n;
            nfeat_all++;
            int type = 0; double fl = -1, hm = -1; R G = { 0, 0 };
            while (F.p < F.end) {
                uint64_t fk, m;
                if (!rd_varint(&F, &fk)) { free(vals); rc = -1; goto done; }
                int ff = fk >> 3, fw = fk & 7;
                if (ff == 2 && fw == 2) {
                    if (!rd_varint(&F, &m) || (uint64_t)(F.end - F.p) < m) { free(vals); rc = -1; goto done; }
                    R T = { F.p, F.p + m }; F.p += m;
                    while (T.p < T.end) { uint64_t a, b; if (!rd_varint(&T, &a) || !rd_varint(&T, &b)) break; if ((int)b < nvals) { if ((int)a == key_floor) fl = vals[b]; else if ((int)a == key_height) hm = vals[b]; } }
                } else if (ff == 3 && fw == 0) { if (!rd_varint(&F, &m)) { free(vals); rc = -1; goto done; } type = (int)m; }
                else if (ff == 4 && fw == 2) { if (!rd_varint(&F, &m) || (uint64_t)(F.end - F.p) < m) { free(vals); rc = -1; goto done; } G.p = F.p; G.end = F.p + m; F.p += m; }
                else if (!skip_field(&F, fw)) { free(vals); rc = -1; goto done; }
            }
            if (type != 3 || !G.p) continue;
            if (nfeat >= max_feat) { free(vals); rc = -2; goto done; }
            int32_t x = 0, y = 0; int ring_start = -1;
            int bx0 = INT32_MAX, by0 = INT32_MAX, bx1 = INT32_MIN, by1 = INT32_MIN;
            double Af = 0, Cxf = 0, Cyf = 0, Ac = 0, Cxc = 0, Cyc = 0, Per = 0;
            feat_ring[nfeat] = nring;
            #define CLOSE_RING() do { \
                if (ring_start >= 0) { int rn = ncoord - ring_start; \
                    if (rn >= 3) { \
                        if (rn * 2 + 16 > tmpcap) { tmpcap = rn * 4 + 64; tmp1 = (double *)realloc(tmp1, sizeof(double) * 2 * tmpcap); tmp2 = (double *)realloc(tmp2, sizeof(double) * 2 * tmpcap); } \
                        for (int i = 0; i < rn; i++) { tmp1[2 * i] = coords[2 * (ring_start + i)]; tmp1[2 * i + 1] = coords[2 * (ring_start + i) + 1]; } \
                        ring_moments(tmp1, rn, &Af, &Cxf, &Cyf); \
                        for (int i = 0; i < rn; i++) { int j = (i + 1) % rn; Per += hypot(tmp1[2 * i] - tmp1[2 * j], tmp1[2 * i + 1] - tmp1[2 * j + 1]); } \
                        int m1 = clip_edge(tmp1, rn, tmp2, 0, 0.0, 0); m1 = clip_edge(tmp2, m1, tmp1, 0, E, 1); m1 = clip_edge(tmp1, m1, tmp2, 1, 0.0, 0); m1 = clip_edge(tmp2, m1, tmp1, 1, E, 1); \
                        if (m1 >= 3) ring_moments(tmp1, m1, &Ac, &Cxc, &Cyc); \
                        if (nring >= max_ring) { free(vals); rc = -2; goto done; } ring_off[nring++] = ring_start; \
                    } else { ncoord = ring_start; } \
                    ring_start = -1; } } while (0)
            while (G.p < G.end) {
                uint64_t ci;
                if (!rd_varint(&G, &ci)) break;
                int cmd = ci & 7, cnt = (int)(ci >> 3);
                if (cmd == 1) {
                    for (int i = 0; i < cnt; i++) {
                        uint64_t dx, dy; if (!rd_varint(&G, &dx) || !rd_varint(&G, &dy)) goto geomdone;
                        CLOSE_RING();
                        x += unzig((uint32_t)dx); y += unzig((uint32_t)dy);
                        if (ncoord >= max_coord) { free(vals); rc = -2; goto done; }
                        ring_start = ncoord; coords[2 * ncoord] = x; coords[2 * ncoord + 1] = y; ncoord++;
                        if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
                    }
                } else if (cmd == 2) {
                    for (int i = 0; i < cnt; i++) {
                        uint64_t dx, dy; if (!rd_varint(&G, &dx) || !rd_varint(&G, &dy)) goto geomdone;
                        x += unzig((uint32_t)dx); y += unzig((uint32_t)dy);
                        if (ncoord >= max_coord) { free(vals); rc = -2; goto done; }
                        coords[2 * ncoord] = x; coords[2 * ncoord + 1] = y; ncoord++;
                        if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
                    }
                } else if (cmd == 7) { CLOSE_RING(); }
            }
            geomdone:
            CLOSE_RING();
            if (nring == feat_ring[nfeat]) continue;  // no usable ring
            double *o = out8 + 11 * (size_t)nfeat;
            double af = fabs(Af), ac = fabs(Ac);
            o[0] = af; o[1] = Af != 0 ? Cxf / Af : (bx0 + bx1) / 2.0; o[2] = Af != 0 ? Cyf / Af : (by0 + by1) / 2.0;
            o[3] = ac; o[4] = Ac != 0 ? Cxc / Ac : o[1]; o[5] = Ac != 0 ? Cyc / Ac : o[2];
            o[6] = isnan(fl) ? -1 : fl; o[7] = isnan(hm) ? -1 : hm; o[8] = Per;
            interior(coords, ring_off, feat_ring[nfeat], nring, ncoord, o[1], o[2], bx0, by0, bx1, by1, o + 9);
            bbox[4 * nfeat] = bx0; bbox[4 * nfeat + 1] = by0; bbox[4 * nfeat + 2] = bx1; bbox[4 * nfeat + 3] = by1;
            nfeat++;
        }
        free(vals);
    }
    rc = nfeat;
done:
    feat_ring[nfeat > 0 && rc >= 0 ? nfeat : 0] = nring; ring_off[nring] = ncoord;
    counts[0] = nring; counts[1] = ncoord; counts[2] = extent; counts[3] = nfeat_all;
    free(tmp1); free(tmp2);
    return rc;
}

// ---- point matching: for each point the feature that contains it (even-odd over all its rings), else the nearest
// feature edge within tol; out_feat = index or -1, out_dist = 0 inside, else distance (tile units).
static double seg_d2(double px, double py, double ax, double ay, double bx, double by) {
    double vx = bx - ax, vy = by - ay, wx = px - ax, wy = py - ay;
    double c = vx * vx + vy * vy, t = c > 0 ? (wx * vx + wy * vy) / c : 0;
    if (t < 0) t = 0; else if (t > 1) t = 1;
    double dx = px - (ax + t * vx), dy = py - (ay + t * vy);
    return dx * dx + dy * dy;
}
int pip_match(int nfeat, const int32_t *bbox, const int32_t *feat_ring, const int32_t *ring_off, const int32_t *coords,
              const double *area, int npts, const double *px, const double *py, double tol, int32_t *out_feat, double *out_dist) {
    if (nfeat <= 0) { for (int i = 0; i < npts; i++) { out_feat[i] = -1; out_dist[i] = -1; } return 0; }
    // grid over the bbox of all features
    int gx0 = INT32_MAX, gy0 = INT32_MAX, gx1 = INT32_MIN, gy1 = INT32_MIN;
    for (int i = 0; i < nfeat; i++) { if (bbox[4*i] < gx0) gx0 = bbox[4*i]; if (bbox[4*i+1] < gy0) gy0 = bbox[4*i+1]; if (bbox[4*i+2] > gx1) gx1 = bbox[4*i+2]; if (bbox[4*i+3] > gy1) gy1 = bbox[4*i+3]; }
    int N = 128; double cw = (gx1 - gx0 + 1) / (double)N, ch = (gy1 - gy0 + 1) / (double)N;
    if (cw <= 0) cw = 1; if (ch <= 0) ch = 1;
    int *cnt = (int *)calloc((size_t)N * N + 1, sizeof(int));
    #define CELLX(v) ({ int c_ = (int)(((v) - gx0) / cw); c_ < 0 ? 0 : (c_ >= N ? N - 1 : c_); })
    #define CELLY(v) ({ int c_ = (int)(((v) - gy0) / ch); c_ < 0 ? 0 : (c_ >= N ? N - 1 : c_); })
    for (int i = 0; i < nfeat; i++) { int a = CELLX(bbox[4*i] - tol), b = CELLX(bbox[4*i+2] + tol), c = CELLY(bbox[4*i+1] - tol), d = CELLY(bbox[4*i+3] + tol); for (int yy = c; yy <= d; yy++) for (int xx = a; xx <= b; xx++) cnt[yy * N + xx + 1]++; }
    for (int i = 0; i < N * N; i++) cnt[i + 1] += cnt[i];
    int total = cnt[N * N];
    int *items = (int *)malloc(sizeof(int) * (total + 1)), *fill = (int *)calloc((size_t)N * N, sizeof(int));
    for (int i = 0; i < nfeat; i++) { int a = CELLX(bbox[4*i] - tol), b = CELLX(bbox[4*i+2] + tol), c = CELLY(bbox[4*i+1] - tol), d = CELLY(bbox[4*i+3] + tol); for (int yy = c; yy <= d; yy++) for (int xx = a; xx <= b; xx++) { int ce = yy * N + xx; items[cnt[ce] + fill[ce]++] = i; } }
    int matched = 0;
    for (int p = 0; p < npts; p++) {
        double x = px[p], y = py[p];
        int best = -1; double bestd = tol * tol + 1e-9; int best_in = 0; double best_area = 0;
        if (x >= gx0 - tol && x <= gx1 + tol && y >= gy0 - tol && y <= gy1 + tol) {
            int ce = CELLY(y) * N + CELLX(x);
            for (int q = cnt[ce]; q < cnt[ce + 1]; q++) {
                int i = items[q];
                if (x < bbox[4*i] - tol || x > bbox[4*i+2] + tol || y < bbox[4*i+1] - tol || y > bbox[4*i+3] + tol) continue;
                int inside = 0; double d2 = 1e300;
                for (int r = feat_ring[i]; r < feat_ring[i + 1]; r++) {
                    int a = ring_off[r], b = ring_off[r + 1], n = b - a;
                    for (int k = 0, j = n - 1; k < n; j = k++) {
                        double xi = coords[2 * (a + k)], yi = coords[2 * (a + k) + 1], xj = coords[2 * (a + j)], yj = coords[2 * (a + j) + 1];
                        if (((yi > y) != (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
                        double d = seg_d2(x, y, xi, yi, xj, yj); if (d < d2) d2 = d;
                    }
                }
                if (inside) { if (!best_in || area[i] < best_area) { best = i; bestd = 0; best_in = 1; best_area = area[i]; } }
                else if (!best_in && d2 < bestd) { best = i; bestd = d2; }
            }
        }
        out_feat[p] = best; out_dist[p] = best < 0 ? -1 : sqrt(bestd);
        if (best >= 0) matched++;
    }
    free(cnt); free(items); free(fill);
    return matched;
}
