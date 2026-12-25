#!/usr/bin/env python3
"""Keep index.html on one release: every module of js/ in the import map, and one cache tag on every address.

  python3 scripts/build-pages.py                       rewrite the import map with the tag the page has
  python3 scripts/build-pages.py --tag 20261225-r4     move the page to a new tag (then handoff/product-brief.json)
  python3 scripts/build-pages.py --check               stop when something is left behind
"""
import argparse
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    parser.add_argument('--tag')
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    page = ROOT / 'index.html'
    original = page.read_text('utf-8')
    tag = args.tag or re.search(r'js/app\.js\?v=([0-9]{8}-r\d+)', original)[1]
    if not re.fullmatch(r'\d{8}-r\d+', tag):
        raise SystemExit('a tag reads YYYYMMDD-rN')
    # js/shell/launch.js is a plain script that starts before the modules
    modules = [p.relative_to(ROOT).as_posix() for p in [*sorted((ROOT / 'js').glob('*.js')), *sorted((ROOT / 'js/shell').glob('*.js')), *sorted((ROOT / 'js/vendor').glob('*.js'))] if p.name != 'launch.js']
    entries = ',\n'.join(f'        "./{m}": "./{m}?v={tag}"' for m in modules)
    built = re.sub(r'("imports": \{\n).*?(\n    \}\n  \}\n  </script>|\n      \}\n    \}\n  </script>)', lambda m: m[1] + entries + m[2], original, count=1, flags=re.S)
    built = re.sub(r'\?v=\d{8}-r\d+', f'?v={tag}', built)
    if json.loads(re.search(r'<script type="importmap">(.*?)</script>', built, re.S)[1])['imports'].keys() != {f'./{m}' for m in modules}:
        raise SystemExit('the import map was not found')
    if args.check:
        if built != original:
            raise SystemExit('index.html is behind js/: run scripts/build-pages.py')
        return
    page.write_text(built, 'utf-8')
    print(f'{len(modules)} modules · {tag}')


if __name__ == '__main__':
    main()
