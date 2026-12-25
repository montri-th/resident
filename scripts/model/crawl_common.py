"""CityMETER · Resident — read-only reader of CityMETER production (Building V4, base info, population).
Pattern of montri-th/commercialdistrict scripts/residents/crawl.py: paced, cached by SHA-256 of the URL outside any
repository, every response logged (time, status, bytes, SHA-256, URL). Nothing here writes to production."""
import gzip, hashlib, json, os, threading, time, urllib.request

API = 'https://landometer.com/api/v2/citymeter-v3'
CACHE = os.environ.get('RES_CACHE', os.path.join(os.environ.get('RES_WORK', 'work'), 'cache'))
PACE = float(os.environ.get('RES_PACE', '0.25'))
UA = 'citymeter-resident-build (read only)'
_last = [0.0]
_lock = threading.Lock()
os.makedirs(CACHE, exist_ok=True)


def path_of(url, binary):
    return os.path.join(CACHE, hashlib.sha256(url.encode()).hexdigest() + ('.bin' if binary else '.json'))


def cached(url, binary=False):
    return os.path.exists(path_of(url, binary))


def get(url, binary=False, tries=5):
    p = path_of(url, binary)
    if os.path.exists(p):
        b = open(p, 'rb').read()
        return b if binary else json.loads(b)
    err = None
    for t in range(tries):
        with _lock:
            slot = max(time.time(), _last[0] + PACE)
            _last[0] = slot
        w = slot - time.time()
        if w > 0:
            time.sleep(w)
        try:
            req = urllib.request.Request(url, headers={'Accept-Encoding': 'gzip', 'User-Agent': UA})
            t0 = time.time()
            with urllib.request.urlopen(req, timeout=120) as r:
                b = r.read()
                if r.headers.get('Content-Encoding') == 'gzip':
                    b = gzip.decompress(b)
                code = r.status
            dt = time.time() - t0
            break
        except Exception as e:  # noqa
            err = e
            time.sleep(3 * (t + 1))
    else:
        raise err
    tmp = p + f'.tmp{threading.get_ident()}'
    open(tmp, 'wb').write(b)
    os.replace(tmp, p)
    with _lock, open(os.path.join(CACHE, 'fetch_log.tsv'), 'a') as f:
        f.write(f"{time.strftime('%Y-%m-%dT%H:%M:%S%z')}\t{code}\t{len(b)}\t{dt:.3f}\t{hashlib.sha256(b).hexdigest()}\t{url}\n")
    return b if binary else json.loads(b)
