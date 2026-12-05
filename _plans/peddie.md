# Peddie: walk around the Peddie School

A walk around the Peddie School campus in Hightstown, NJ, and South Main Street beside it, on an iPad,
in a VR headset (Quest browser) or on a computer. You can go inside the chapel, the dining hall and the
dorms. One page, `_experiments/peddie.html`; files in `experiments/peddie/`.

## Where the layout comes from

- **Footprints, roads, paths, the lake, fields and woods**: OpenStreetMap (main API, bbox
  -74.5345,40.2575 → -74.5085,40.2745, downloaded December 2026). `_tools/peddie/extract.py` turns
  the `.osm` file into `experiments/peddie/js/campus-data.js` (local metres: origin 40.2650 N,
  74.5225 W; x east, z south). Re-run it to refresh the map:
  `python3 _tools/peddie/extract.py big.osm` (it writes `campus-data.js`).
- **What each building is, when it was built and how it looks**: `js/places.js`. Taken from the
  school's own history pages, Wikipedia, the NRHP listing for the Samuel Sloan House and descriptions
  of photos. Things nobody wrote down (number of storeys, roof shapes, wall colours of most faculty
  houses) are educated guesses: red brick and slate on campus, clapboard on South Main.
- **Not in the map data, placed by hand**: the Samuel Sloan House (238 South Main Street; its spot on
  the street is approximate) and the Wilson Hall plaque on the quad.
- **Placeholder houses**: where OSM has no buildings along a named street outside the campus, the
  game fills the gaps with plain houses so South Main Street isn't empty. Their panel says
  "placeholder". Real outlines replace them as soon as they're added to OSM and the data is re-run.
- The corner of **Etra Road and South Main Street** (Rivenburg House and its neighbours) is in, with
  a Places entry of its own.

## How it is built

- `world.js`: ground (tiled: one huge ground triangle lost so much depth precision that the roads
  vanished at eye height), areas, roads with sidewalks and yellow lines, buildings (walls in bays and
  storeys, a door on the side nearest a path), roofs, signs, trees (instanced), the walking grid
  (0.5 m cells: blocked, paved, water, indoors).
- Roofs: gable or hip over the outline's bounding rectangle only when the outline is nearly a
  rectangle (≥ 0.9 of it); otherwise a mansard that follows the outline, or flat.
- `interiors.js`: double-skinned walls with doorways for the buildings you can enter. Chapel (pews,
  aisle, chancel, altar, organ, the multi-faith altar wall, lanterns), dining hall (servery, tables),
  dorms (a corridor along the long axis with rooms on both sides).
- Specials: the chapel's steeple and portico, Annenberg (Memorial) Hall's temple front, Longstreet's
  observatory dome, Masters House's cupola, the Octagon House (regular octagon, wraparound porch,
  pyramid roof with lantern), the Samuel Sloan House (cross plan, cupola, verandah).
- `map.js`: the Map panel, drawn from the same data, with a you-are-here arrow; tap it to go there.
- `ui.js`: one description of each panel drawn as HTML on screen and as a canvas in VR.
- Test: `NODE_PATH=$(npm root -g) node _tools/peddie/test.mjs [outdir] [--full]` (about 30 s;
  `--full` walks into every dorm). Offline: `node _tools/offline-check.mjs peddie`.

## Version 1.0 (first pass)

- The campus, South Main Street and downtown Hightstown from OSM; 47 places, a 17-stop tour that
  ticks off as you visit.
- Inside: Ayer Memorial Chapel, the dining hall (Caspersen Campus Center), all the dorms.
- Places list (Tour, Dorms, Campus, S. Main St, Town), map, info panels, morning/afternoon/evening.
- VR: smooth walking, snap or smooth turning, X = Places, Y = map, B = close, wrist panel with the
  version and where you are.
- Problems found and fixed on the way:
  - The door marker faced away from the door (yaw from the outward normal, not its opposite).
  - The steeple's base blocked the chapel doorway, then poked through the ceiling: it now stands on
    the roof behind the front wall.
  - Roads disappeared at eye height: depth precision on one giant ground quad. Tiled the ground.
  - Longstreet's dome floated beside the building: it now sits on the outline's rounded corner.
  - Interiors were too dark: an indoor ambient light and exposure that ramp up when you go in.
  - Gable ends had windows: they use plain siding or plain brick.
  - Gable roofs on L-shaped buildings (Potter North and South, Masters…) covered the bounding
    rectangle, so their eaves hung in the air past the walls as black lines. Those get a mansard
    that follows the outline now.
  - Coleman's door opened into Trask, which is built onto its end: a dorm door is dropped when there
    is another building just outside it. The test checks every door leads outside.
  - Trees were the biggest cost (170k triangles): 12-sided crowns and 5-sided open trunks halved it.
    About 97 draw calls and 200k triangles in total.

## The 1980s (next)

The game can be set in the 1980s by rolling the campus back. What we know so far:

- Wilson Hall (1869) was demolished in 1978: the quad was already open in the 1980s.
- Annenberg Hall was **Memorial Hall** until 1992.
- Mills Memorial Gymnasium (1950–2004) stood where the Annenberg Science Center is (2005).
- The Caspersen History House was the **Caspersen Science Center** (1964, with a planetarium).
- Coates-Coleman was the **library** (the 1950s Annenberg Library).
- Swig Arts Center was finished in 1989; the dining hall addition is from 1989.
- The library addition and several newer buildings are after 1993; check each building's `since`.

To do: a `year` switch that hides buildings newer than it, adds back Mills Gym (outline from old
aerial photos), renames the ones above, and older cars/signs. Old aerials (historicaerials.com, USGS
1980s photos) and yearbooks would pin down the rest. The user's own memories and photos are the best
source for what the dorm rooms, chapel and dining hall looked like inside.
