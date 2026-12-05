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

## Version 1.1: the 1982 photos, and a year switch

The user found Corey Seeman's Flickr album of slides from the class of 1982's graduation
(flickr.com/photos/cseeman/sets/72157625529783115, CC BY-NC-SA). The photos aren't copied into the
game. They were used as reference only, for:

- **The chapel.** Photo of the front steps: a portico of very tall white columns the full height of
  the wall, a white-painted brick wall behind them, a classical doorway, a stone plaque reading
  "AYER MEMORIAL CHAPEL", and a multi-pane window above it.
  Photo of the side (red Oldsmobile in front): tall rectangular 12-over-12 windows in white frames,
  a white cornice and a slate roof, with lit chandeliers showing through.
  What changed: the arched windows (my guess) became `brick_colonial`, and the short columns became
  full-height ones. Inside, plain white walls (`plaster_colonial`), clear windows and brass
  chandeliers replaced the stained glass and lanterns.
- **The dining hall** (five photos). Big white globe lamps hang at a few heights from a dark ceiling,
  with a rust-orange band below it. The walls are green glazed tile, one side is all windows between
  brick piers, and the counter front is white tile. The furniture is white tables on chrome legs and
  orange plastic chairs, with red trays and amber tumblers. Banners with a bold 1970s pattern hang
  from the ceiling.
  How it's built: `diner_tile` on the counter wall, `diner_glass` (inside) and `diner_ext`
  (outside) on the other long walls. `shell()` now takes a material per wall.
  The same look is used for "Today" as well, since nobody has described today's.
- **A low brick building with a huge brown metal roof band and deep dark windows** (two photos).
  Probably the 1971 athletic center (the dining hall is far from the tennis courts seen through a
  window in one photo). Drawn as `gym_1971` on the Graham Athletic Center. To confirm with the user.
- **South Main Street.** Wooden telephone poles and wires, a mailbox, and big 1970s cars. The houses
  include a dark red clapboard house with a slate roof, a yellow colonial with black shutters, a
  foursquare, and a brown bungalow.
  What was added: poles and wires along the named streets, `clapboard_red`, `clapboard_brown`, slate
  roofs on a third of the houses, period cars in the parking lots, black lamp posts on the campus
  paths, and basketball hoops on the courts.

**The year switch.** Menu → Year: 1982 (the default) or Today. Changing it saves your place and
reloads the page, because the world is built once for its year.

- `places.js` gives each building a `since` and a `y1982` overlay of what was different, applied in
  `building()`. Anything built after the year is left out, on the map too (`builtBy`).
- In 1982:
  - Annenberg Hall → Memorial Hall;
  - Caspersen History House → Caspersen Science Center;
  - Coates-Coleman → the library;
  - the dining hall is "Dining Hall";
  - Swig Arts Center (1989) is left out;
  - the Annenberg Science Center (2005) is replaced by Mills Memorial Gymnasium. Its outline is a
    stand-in (the science center's): the gym's real shape isn't known.
- The test checks both years.

Also: the Builder can merge any three.js geometry (`geo`, used for the globes). About 130 draw calls
and 265k triangles.

## Version 1.2: South Main Street from memory

The user remembers that in the 1980s there were **no houses between the corner house at Etra Road and
337 South Main Street**. What the map data shows:

- Odd numbers are on the campus side: 231 is the Octagon House and 319 is Potter, and the numbers
  rise heading south.
- Going north from the corner house (Rivenburg House), today's map has two unnamed houses, then
  Stults, Deats and Swetland. A web search didn't place 337.
- The user wasn't sure which house is 337, so the likeliest reading is used: Stults. The two unnamed
  houses are left out in 1982 (`NOT_IN_1982` in `places.js`, a point inside each). Today keeps them.
- They're dropped after the placeholder houses are planned, so no placeholder fills the gap.
- The test checks that the gap is open in 1982 and built up Today.

## Version 1.3: 337's driveway and garage

The user remembers 337 South Main Street (probably Stults House, so it's in Stults House's `y1982`
as `drive: true`):

- a driveway up the right side as you face the house from the street (the south side, toward the
  corner house);
- a detached garage at the back of the property;
- a parking bay jutting off the driveway's left side halfway up, running parallel to the back of the
  house.

How `driveway()` in `world.js` builds it:

- It works in the house's own frame: forward is toward the street from the door wall, and right is
  your right as you face the house.
- The asphalt runs from the sidewalk to a 6 × 6.6 m clapboard garage 8 m behind the house, with a
  gable roof and a white panelled door facing the drive.
- The bay is 5.5 × 2.8 m, just behind the back wall (or halfway up, if that's farther back).
- Ground layers: the drive is at 4 cm and the bay at 4.5 cm, clear of grass (1.5 cm) and the
  sidewalk (6 cm).
- 1982 only. The test checks the drive, the bay and the garage.

## Version 1.4: 337 from the user's photo, and Victorian houses on South Main

The user sent a photo of 337 taken from the street: a Queen Anne house, lavender today. In the 1980s it
was pale yellow all over, with the red shingles at the very top. It also has a house close on its right
today, which is one of the two that weren't there in the 1980s. That makes 337 the next house north,
Stults House on the map, as guessed.

`victorian()` in `world.js` builds the house in its own frame (f toward the street, r to the right):

- two storeys of clapboard on a red brick foundation, a hip roof and white corner boards;
- a big front gable on the left: three attic windows and red shingles at the peak for 337 (`qa_gable_337`),
  two attic windows for the others;
- a round two-storey bay on the right in fish-scale shingles, with a window in each facet and a small
  gable overhanging it on brackets;
- a raised porch from the left corner to the bay: red base, turned posts, brackets, a frieze, a low hip
  roof, a little gable over the steps, and a white railing (an alpha-tested texture);
- six steps on the left and a concrete walk to the sidewalk.

The textures are made per colour (`QA` in `textures.js`): pale yellow for 337 in 1982 and lavender
today, plus white, cream, sage, grey, blue, buff and rose for the other houses.

The user says many houses on the street were Victorian, so every other house within 38 m of South
Main Street is now a variation of the same house:

- sized to its outline: half-width 3.6–5.6 m, depth 7.5–12 m;
- coloured from its style or the palette;
- a round bay on two houses in three (when wide enough), and mirrored on every other house;
- set back so its steps stop short of the sidewalk.

The Octagon House and the Samuel Sloan House keep their own models.

What broke: the house's outward directions were passed to the builder as 2 numbers (x, z) instead of
3, so it never turned a wall to face out. The unmirrored house happened to be wound the right way;
on the mirrored ones the walls faced inward and vanished, leaving the inside of the roof showing.
Now 176 draw calls and 286k triangles.

## Version 1.5: the lie of the land

The user remembers the chapel standing on a slight hill, with the ground going down in front of it and
to the side toward 337. The ground heights come from the USGS 3DEP bare-earth lidar (1 m, through the
National Map's elevation service), and they agree:

- from the chapel toward 337 it is flat at first, then falls about 1.2 m over roughly 25 m (about
  1.6 m in all, chapel to 337);
- from the chapel's front to the quad it falls about 1 m (about 2 m to the middle of the quad).

How it's built:

- `_tools/peddie/terrain.py` downloads the elevation raster, smooths it a little and writes
  `js/terrain-data.js` (heights every 5 m, in cm above 34 m). Re-run it to refresh:
  `python3 _tools/peddie/terrain.py` (or give it a downloaded `.tif`).
- `terrain.js` turns that into the ground actually drawn and walked on: flat triangles over a 15 m grid,
  two per cell. `heightAt(x, z)` gives exactly that surface, so your feet are always on what you see.
- The Builder drapes anything laid on the ground (grass, fields, roads, sidewalks, paths, drives): each
  polygon is cut along the grid's columns, rows and diagonals, so every piece lies inside one flat
  terrain triangle, and its corners are lifted. Layers stay exactly parallel, so the 1–6 cm gaps
  between them still work (no z-fighting). Flat surfaces get the smooth lidar normals, so the grid
  doesn't show as facets.
- Rigid things stand level on the ground under them: buildings (anchored where you walk in, with a
  brick foundation down to wherever the ground falls away), boxes, posts, trees, cars. The phone wires
  run straight from pole top to pole top.
- On screen your eyes stay 1.6 m above the ground (eased, so a doorstep isn't a jolt). In VR the play
  space's floor is raised to the ground under your head every frame, so you walk up and down the
  slopes in the headset too. Inside, the floor is the building's floor.

What broke on the way:

- The first try cut every triangle until no edge was over 8 m: 900,000 triangles (from 286,000).
  The headset-emulated test walked only 0.7 m in 2.5 s and failed, because the frames were that slow.
  The grid cutting (whole road quads and joint discs cut as one polygon, ground squares lined up with
  the grid, no disc at nearly straight joins) brought it back to about 350,000.
- Wires were boxes, so they were cut and bent over the ground like roads: 99,000 triangles. They are
  two thin ribbons per span now.

The test checks that the chapel is higher than 337 and the quad, that your eyes stay at eye height,
and that in VR you stand on the ground by the chapel and lower down by 337.

## The 1980s: still to do

The game can be set in the 1980s by rolling the campus back. What we know so far:

- Wilson Hall (1869) was demolished in 1978: the quad was already open in the 1980s.
- Annenberg Hall was **Memorial Hall** until 1992.
- Mills Memorial Gymnasium (1950–2004) stood where the Annenberg Science Center is (2005).
- The Caspersen History House was the **Caspersen Science Center** (1964, with a planetarium).
- Coates-Coleman was the **library** (the 1950s Annenberg Library).
- Swig Arts Center was finished in 1989; the dining hall addition is from 1989.
- The library addition and several newer buildings are after 1993; check each building's `since`.

Still to do for 1982: Mills Gym's real outline and look, from old aerial photos. Check every other
building's date: unnamed buildings from the current map are all still shown. Old aerials (historicaerials.com, USGS
1980s photos) and yearbooks would pin down the rest. The user's own memories and photos are the best
source for what the dorm rooms, chapel and dining hall looked like inside.
