#!/usr/bin/env python3
"""Turns an OpenStreetMap extract of Hightstown into experiments/peddie/js/campus-data.js.

  curl -o hightstown.osm "https://api.openstreetmap.org/api/0.6/map?bbox=-74.5345,40.2575,-74.5085,40.2745"
  python3 _tools/peddie/extract.py hightstown.osm

Coordinates are metres from the middle of campus (40.2650 N, 74.5225 W): x east, z south (three.js
looks down -z, so north is -z). Map data (c) OpenStreetMap contributors, ODbL.
"""
import sys, math, json, os
import xml.etree.ElementTree as ET

LAT0, LON0 = 40.2650, -74.5225
KX = 111320 * math.cos(math.radians(LAT0)); KY = 110950
# what the model covers: downtown and the lake dam to the north, Etra Road and South Main to the south
X0, X1, N0, N1 = -480, 560, -520, 700

src = sys.argv[1] if len(sys.argv) > 1 else 'hightstown.osm'
out = os.path.join(os.path.dirname(__file__), '..', '..', 'experiments', 'peddie', 'js', 'campus-data.js')
root = ET.parse(src).getroot()
nodes = {n.get('id'): ((float(n.get('lon')) - LON0) * KX, (float(n.get('lat')) - LAT0) * KY) for n in root.iter('node')}
ways = {}
for w in root.iter('way'):
    ways[w.get('id')] = ([nodes[r.get('ref')] for r in w.iter('nd') if r.get('ref') in nodes], {x.get('k'): x.get('v') for x in w.iter('tag')})

def inside(p, m=0): return X0 - m < p[0] < X1 + m and N0 - m < p[1] < N1 + m
def flat(pts): return [v for x, y in pts for v in (round(x, 1), round(-y, 1))]
def area(pts):
    a = 0
    for i in range(len(pts) - 1): a += pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1]
    return a / 2
def ring(pts):
    """closed ring, anticlockwise seen from above (in x/north), without the repeated last point"""
    if len(pts) > 1 and pts[0] == pts[-1]: pts = pts[:-1]
    if area(pts + pts[:1]) < 0: pts = pts[::-1]
    return pts
def join(segs):
    """join a multipolygon's outer ways into closed rings"""
    segs = [list(s) for s in segs if s]; rings = []
    while segs:
        cur = segs.pop(0)
        changed = True
        while cur[0] != cur[-1] and changed:
            changed = False
            for i, s in enumerate(segs):
                if s[0] == cur[-1]: cur += s[1:]
                elif s[-1] == cur[-1]: cur += s[::-1][1:]
                elif s[-1] == cur[0]: cur = s + cur[1:]
                elif s[0] == cur[0]: cur = s[::-1] + cur[1:]
                else: continue
                segs.pop(i); changed = True; break
        rings.append(cur)
    return rings

buildings, roads, areas = [], [], []
def add_building(pts, tg):
    pts = ring(pts)
    if len(pts) < 3 or not any(inside(p) for p in pts): return
    b = {'p': flat(pts), 'k': tg.get('building', 'yes')}
    for k, short in (('name', 'n'), ('building:levels', 'lv'), ('roof:shape', 'roof'), ('addr:housenumber', 'no'), ('addr:street', 'st'), ('amenity', 'am'), ('height', 'h')):
        if k in tg: b[short] = tg[k]
    buildings.append(b)

AREA_KINDS = {
    ('natural', 'water'): 'water', ('leisure', 'pitch'): 'pitch', ('leisure', 'track'): 'track', ('amenity', 'parking'): 'parking',
    ('natural', 'wood'): 'wood', ('natural', 'scrub'): 'wood', ('landuse', 'grass'): 'grass', ('leisure', 'park'): 'grass',
    ('landuse', 'recreation_ground'): 'grass', ('natural', 'wetland'): 'wetland', ('leisure', 'swimming_pool'): 'pool',
}
def area_kind(tg):
    for (k, v), kind in AREA_KINDS.items():
        if tg.get(k) == v: return kind
    return None

ROAD_W = {'primary': 11, 'secondary': 9, 'tertiary': 8, 'residential': 7, 'unclassified': 6, 'service': 4.5,
          'footway': 2, 'path': 1.6, 'cycleway': 2.4, 'steps': 2, 'pedestrian': 4, 'living_street': 6, 'primary_link': 7, 'tertiary_link': 6}

for wid, (pts, tg) in ways.items():
    if not pts: continue
    if 'building' in tg and pts[0] == pts[-1]: add_building(pts, tg); continue
    h = tg.get('highway')
    if h in ROAD_W and tg.get('area') != 'yes':
        if not any(inside(p, 60) for p in pts): continue
        r = {'p': flat(pts), 't': h, 'w': ROAD_W[h]}
        if 'name' in tg: r['n'] = tg['name']
        if tg.get('service') in ('parking_aisle', 'driveway'): r['w'] = 3.5
        if tg.get('tunnel') or tg.get('layer', '0').startswith('-'): continue
        if tg.get('bridge'): r['b'] = 1
        roads.append(r); continue
    if tg.get('waterway') in ('stream', 'ditch') and any(inside(p, 60) for p in pts):
        roads.append({'p': flat(pts), 't': 'stream', 'w': 3}); continue
    k = area_kind(tg)
    if k and pts[0] == pts[-1] and any(inside(p, 100) for p in pts):
        a = {'p': flat(ring(pts)), 'k': k}
        if 'name' in tg: a['n'] = tg['name']
        if tg.get('sport'): a['sport'] = tg['sport']
        areas.append(a)

for r in root.iter('relation'):
    tg = {x.get('k'): x.get('v') for x in r.iter('tag')}
    if tg.get('type') != 'multipolygon': continue
    outer = [ways[m.get('ref')][0] for m in r.iter('member') if m.get('type') == 'way' and m.get('role') == 'outer' and m.get('ref') in ways]
    for pts in join(outer):
        if pts[0] != pts[-1]: continue
        if 'building' in tg: add_building(pts, tg); continue
        k = area_kind(tg)
        if k and any(inside(p, 300) for p in pts):
            a = {'p': flat(ring(pts)), 'k': k}
            if 'name' in tg: a['n'] = tg['name']
            areas.append(a)

with open(out, 'w') as f:
    f.write('// Generated by _tools/peddie/extract.py from OpenStreetMap (c) OpenStreetMap contributors, ODbL.\n')
    f.write('// Metres from the middle of campus: x east, z south. Points are flat [x0, z0, x1, z1, ...].\n')
    f.write('export const BOUNDS = ' + json.dumps({'x0': X0, 'x1': X1, 'z0': -N1, 'z1': -N0}) + ';\n')
    for name, arr in (('BUILDINGS', buildings), ('ROADS', roads), ('AREAS', areas)):
        f.write(f'export const {name} = [\n' + ',\n'.join(json.dumps(o, separators=(',', ':')) for o in arr) + '\n];\n')
print(len(buildings), 'buildings', len(roads), 'roads', len(areas), 'areas', os.path.getsize(out) // 1024, 'KB')
