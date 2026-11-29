# Lists the Character Creator files Sherlock's people need offline (the shapes, the skins, eyes, brows,
# lashes, and the parts in Sherlock's wardrobe: js/wardrobe.js) and writes them into Sherlock's service
# worker (the CC_DATA list in experiments/sherlock/sw.js). Run it after changing the wardrobe:
#   python3 _tools/sherlock/creator-files.py
import json, os, re
ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), '..', '..'))
m = json.load(open(os.path.join(ROOT, 'experiments/character-creator/data/manifest.json')))
src = open(os.path.join(ROOT, 'experiments/sherlock/js/wardrobe.js')).read()
ids = set(re.findall(r"'([a-z0-9_\-]+)'", src[src.index('const TOPS'):src.index('export const WARDROBE')]))
files = ['manifest.json', 'base.bin', 'targets.bin'] + ['tex/' + s['tex'] for s in m['skins']] + ['tex/' + e['tex'] for e in m['eyes']]
for a in m['assets']:
    if a['kind'] in ('eyes', 'teeth', 'tongue', 'brows', 'lashes') or a['id'] in ids:
        files.append(a['file'])
        if a.get('tex', {}).get('map'): files.append('tex/' + a['tex']['map'])
files = sorted(set(files))
sw = os.path.join(ROOT, 'experiments/sherlock/sw.js')
s = open(sw).read()
lines = ',\n  '.join(', '.join("'%s'" % f for f in files[i:i + 4]) for i in range(0, len(files), 4))
s = re.sub(r"var CC_DATA = \[[\s\S]*?\];", "var CC_DATA = [\n  " + lines + "];", s)
open(sw, 'w').write(s)
size = sum(os.path.getsize(os.path.join(ROOT, 'experiments/character-creator/data', f)) for f in files)
print(len(files), 'files,', round(size / 1e6, 1), 'MB')
