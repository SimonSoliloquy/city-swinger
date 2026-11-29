#!/bin/sh
# Build a preview copy of the game for a host that cannot serve .bin files and takes at most about
# 256 files per upload (send the folder in batches). Same files as the Cloudflare build
# (tools/cf-build.sh), with the contents of .cf/city-swinger/ at the top of the folder, but:
#   - each NYC chunk's .bin (as base64) and its names .json are packed into ONE file,
#     nyc/data/c/<ci>_<cj>.json = {"b": "<base64 of the .bin>", "n": <the names json, or null>}
#   - any other .bin becomes <name>.json = {"b": "<base64>"} the same way (there are none today)
#   - the preview copy of nyc/index.html is patched to fetch the packed file and decode it.
# The repo's nyc/index.html is not touched: it keeps loading the plain .bin and .json files.
#   sh tools/preview-build.sh [out folder]      (default /home/user/cs-preview2)
set -e
cd "$(dirname "$0")/.."
OUT="${1:-/home/user/cs-preview2}"
sh tools/cf-build.sh
rm -rf "$OUT" && mkdir -p "$OUT"
cp -R .cf/city-swinger/. "$OUT/"
python3 - "$OUT" <<'PY'
import base64, json, os, sys
out = sys.argv[1]
packed = other = 0
for dirpath, _, files in os.walk(out):
    for f in sorted(files):
        if not f.endswith('.bin'):
            continue
        p = os.path.join(dirpath, f)
        names = p[:-4] + '.json'
        b = base64.b64encode(open(p, 'rb').read()).decode('ascii')
        if os.path.basename(dirpath) == 'c' and os.path.basename(os.path.dirname(dirpath)) == 'data':
            n = json.load(open(names, encoding='utf-8')) if os.path.exists(names) else None
            doc = {'b': b, 'n': n}; packed += 1
        else:
            if os.path.exists(names):
                sys.exit('a .json is already there for ' + p)
            doc = {'b': b}; other += 1
        with open(names, 'w', encoding='utf-8') as fh:
            json.dump(doc, fh, ensure_ascii=False, separators=(',', ':'))
        os.remove(p)
# group the packed chunks, 4 x 4 to a file, so the preview host takes few files
import glob, math
cdir = os.path.join(out, 'nyc', 'data', 'c'); gdir = os.path.join(out, 'nyc', 'data', 'g'); os.makedirs(gdir, exist_ok=True)
groups = {}
for f in glob.glob(os.path.join(cdir, '*.json')):
    i, j = map(int, os.path.basename(f)[:-5].split('_'))
    groups.setdefault(f'{math.floor(i / 4)}_{math.floor(j / 4)}', {})[f'{i}_{j}'] = json.load(open(f, encoding='utf-8'))
    os.remove(f)
for k, d in groups.items():
    with open(os.path.join(gdir, k + '.json'), 'w', encoding='utf-8') as fh: json.dump(d, fh, ensure_ascii=False, separators=(',', ':'))
os.rmdir(cdir)
print(f'{len(groups)} group files')
# the loader: one fetch of the packed file instead of the .bin and the .json
page = os.path.join(out, 'nyc', 'index.html')
s = open(page, encoding='utf-8').read()
old = """  Promise.all([fetch(base + '.bin').then(r => { if (!r.ok) throw new Error(base + '.bin ' + r.status); return r.arrayBuffer(); }),
    fetch(base + '.json').then(r => r.ok ? r.json() : null).catch(() => null)])
"""
new = """  (CITY.pg ||= new Map(), CITY.pg.get(`${Math.floor(i / 4)}_${Math.floor(j / 4)}`) || CITY.pg.set(`${Math.floor(i / 4)}_${Math.floor(j / 4)}`,   // preview build: the .bin as base64 and the names, 4 x 4 chunks to a file
    fetch(`${DATA}g/${Math.floor(i / 4)}_${Math.floor(j / 4)}.json`).then(r => { if (!r.ok) throw new Error('group ' + r.status); return r.json(); })).get(`${Math.floor(i / 4)}_${Math.floor(j / 4)}`))
    .then(g => { const pk = g[`${i}_${j}`]; if (!pk) throw new Error(base + ' not in its group'); const s = atob(pk.b), u = new Uint8Array(s.length); for (let q = 0; q < s.length; q++) u[q] = s.charCodeAt(q); return [u.buffer, pk.n || null]; })
"""
if s.count(old) != 1:
    sys.exit('the chunk loader in nyc/index.html was not found exactly once: not patched')
s = s.replace(old, new)
if ".bin'" in s or '.bin"' in s or '.bin`' in s:
    sys.exit('nyc/index.html still names a .bin after the patch')
open(page, 'w', encoding='utf-8').write(s)
print(f'packed {packed} chunks, {other} other .bin files; nyc/index.html patched')
PY
# the preview host: each page's game script as its own file next to it, as in the advent preview that works there
python3 - "$OUT" <<'PY'
import os, re, sys
out = sys.argv[1]
for page in ('index.html', 'nyc/index.html'):
    p = os.path.join(out, page); s = open(p, encoding='utf-8').read()
    m = re.search(r'<script type="module">([\s\S]*?)</script>', s)
    if not m: sys.exit(page + ': no inline module script')
    open(os.path.join(os.path.dirname(p), 'game.js'), 'w', encoding='utf-8').write(m.group(1))
    s = s[:m.start()] + '<script type="module" src="game.js"></script>' + s[m.end():]
    open(p, 'w', encoding='utf-8').write(s)
print('game scripts moved to game.js')
PY
left=$(find "$OUT" -name '*.bin' | wc -l | tr -d ' ')
[ "$left" = 0 ] || { echo "still $left .bin files in $OUT"; exit 1; }
grep -q "preview build: the .bin as base64 and the names, 4 x 4" "$OUT/nyc/game.js" || { echo "the patch is not in $OUT/nyc/index.html"; exit 1; }
echo "$OUT: $(find "$OUT" -type f | wc -l | tr -d ' ') files, $(du -sh "$OUT" | cut -f1)"
