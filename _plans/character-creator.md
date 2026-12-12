# Character Creator

A designer for people, like the character creators in sports games (Tiger Woods, the 2K games): a
person stands on a turntable in a photo studio and you change everything about them: sex, age,
height, weight, muscle, ancestry, then 174 detailed sliders for every part of the head, face and
body, plus skin, eyes, eyebrows, eyelashes, hair, clothes, shoes and hats, and an expression. You
name and save them, keep a gallery, and move them to another device or another game with a short
**character code** or a **seed number**. It goes from photo-real to cartoon: a cartoon dial
(proportions) and four drawing styles (Realistic, Animated, Toon, Clay).

It isn't a game: it's the place a character is made, so the next game can start with a copy of it
(`js/` and `data/`) and build any saved person.

Same shape as the other games (see CLAUDE.md): one page (`_experiments/character-creator.html`),
ES modules in `experiments/character-creator/js/`, three.js r180 in `lib/`, the body data in
`data/`, a manifest, a service worker and icons rendered from the designer
(`_tools/character-creator/icons.mjs`). iPad (touch), computer (mouse) and VR (WebXR), offline once
opened online.

## The person: MakeHuman's CC0 human

The user asked for "totally real". The first attempt was a fully procedural head (a skull made of
blended distance fields, features added as bumps, eyelids that hug real eyeballs). It worked and
every slider reshaped it, but it looked like a sculpture, not a person; getting from there to real
would have meant re-inventing decades of anatomy. So the person is built on **MakeHuman**
(makehumancommunity.org), an open-source human creator whose assets were released as **CC0 (public
domain)** in 2020: a realistic base mesh (19,158 vertices, with helper shells that clothes and hair
are fitted to), about 1,200 morph targets measured from real bodies, a 163-bone skeleton with skin
weights, 20 photographed skins, eyes, eyebrows, eyelashes, teeth, tongue, hair, clothes, shoes and
hats. (MakeHuman's program code is AGPL and isn't used: the formats are simple text, read by our own
converter.)

`_tools/character-creator/build_assets.py` (Python, numpy, Pillow) turns them into compact files in
`data/` (17 MB in all, saved for offline use):

- `base.bin`: the base mesh, the body's triangles and texture coordinates, the skeleton (each joint
  is the average of a few vertices, so it follows the shape), the skin weights.
- `targets.bin`: the macro targets (gender × age × muscle × weight, ethnicity, height, proportions,
  bust), every modelling slider (left and right merged into one symmetric slider), the facial
  expression units (blink, smile, mouth open, brows up and down, squint...). Each target is sparse:
  vertex numbers stored as differences and offsets as 16-bit integers, gzipped (the page unpacks it
  with `DecompressionStream`).
- `assets.bin`: every fitted part: its mesh, and for each of its vertices three body vertices, their
  weights and an offset (so it follows any body shape), and which body vertices it hides (so skin
  can't poke through clothes).
- `tex/*.webp`: skins at 2048 px; clothes, hair and the rest at 1024 or less. Hair, brow and lash
  textures are made grey (shading kept, colour dropped, the brightest strands near white) and their
  average stored, so any colour can be chosen exactly.
- `manifest.json` (sliders, skins, eye colours) and `files.json` (every data file, for the service
  worker).

## The runtime (portable: js/ + data/)

- `mh.js`: loads the data; blends the targets on the CPU (the macro mix is cached, so dragging a face
  slider only re-adds the sliders); rebuilds the normals over the base vertices (so the texture seams
  don't show); moves the bones to their joints and binds the skin; fits the parts; works out a
  **cavity shading** from the mesh's own curvature (how far each vertex sits behind its neighbours),
  so eye sockets, nostrils, lip corners and ears darken like real ambient occlusion; sets the arms
  down from MakeHuman's A pose; and the idle life: breathing, a slow sway, glances towards the camera
  with little saccades, and blinking as a GPU morph target (the lashes and brows morph with it).
- `looks.js`: the materials. **Realistic**: the photographed skin recoloured to the chosen tone (or,
  on Auto, the three ancestries' skin colours blended by their mix) while keeping its detail, a tiled
  pore normal map, a reddish sheen, and a **subsurface approximation** patched into three.js's
  lighting (direct light wraps softly past the lit side, red first, as it does through real skin);
  wet clearcoat eyes; hair drawn twice (solid where thick, blended at the wispy ends) with
  **anisotropic** highlights along the strands; fabric with its normal and occlusion maps.
  **Animated**: the skin texture blurred smooth (a mipmap bias). **Toon**: three bands of light and
  outlines (an inside-out copy of each mesh pushed out along its normals in the shader, by an amount
  that grows with the distance from the camera, so the line stays the same width on screen). **Clay**:
  one matte colour. Textures nobody wears any more are freed (a 2048 px skin is 16 MB on a headset).
- `spec.js`: what a character is (a small JSON spec), the controls, presets, random people, codes.
- `character.js`: the public API for other games:

```
import { createCharacter, savedCharacters } from './character.js';
const people = savedCharacters();                  // made in the designer (same site, same localStorage)
const c = await createCharacter(people[0].spec);   // or a code 'CC2-…', or a seed number
scene.add(c.root); ... c.update(dt);              // c.bones.head, c.bones['upperarm01.L'] ... to animate
```

## Codes and seed numbers

- **Seed numbers**: every random person has a number from 1 to 999,999; typing it anywhere makes the
  same person (the random generator is seeded).
- **Character codes** (`CC2-…`): a base (the defaults, a seed number's person, or a preset), then
  only what was changed from it, as bytes (each control's number, then its value as one of 200
  steps, which is also the designer's step, so a code loses nothing), then the name; base64. An
  untouched random person is about 10 characters, a tweaked one 20 to 40.
- Because codes and seeds depend on the order of the controls, on the random generator and on the
  presets, those lists are append-only.

## The designer (main.js, ui.js, studio.js, vr.js)

- A studio: a turntable, a soft backdrop, a key light with soft shadows, a rim and a fill, a soft
  light at the camera (a glint in the eyes), reflections from soft boxes; four moods (Studio,
  Daylight, Sunset, Night); neutral tone mapping (ACES pushed skin orange).
- The camera frames what you're editing (body, head, face) and keeps the person clear of the side
  panel. Drag to turn, pinch or the wheel to zoom, Spin.
- Tabs: Start (presets, random person, seed number), Saved (the code, copy, paste a code, the
  gallery), Body, Shape (MakeHuman's torso, arms, legs, neck and measurement sliders), Face, Eyes,
  Nose, Mouth, Ears, Skin, Hair, Clothes, Style. MakeHuman's groups fold away (the first of each tab
  is open). A random and a reset for each tab, random everything, undo and redo (Ctrl+Z / Ctrl+Y),
  double-tap a slider to reset it. The three ancestries always add up to 100%.
- Save: a name, a portrait (the face rendered small), into the gallery; the work in progress is kept
  too, so a reload carries on. Presets get portraits in the background after the start.
- Each tab is described once (`rowsFor`) and drawn two ways: HTML at the side, and in **VR** a board
  beside the life-size person (point and pull the trigger; hold it to drag a slider; right stick
  scrolls the board; grip and swing your hand to turn the turntable; left stick walks, right stick
  snap-turns; B/Y hides the board). The board is placed only once the headset reports a head pose, and
  comes back in front of you if you turn away. Version on the board.

## Tests

`_tools/character-creator/test.mjs` (about three minutes, most of it the software renderer): loading
screen, title and version, sliders really reshape (the nose moves forward, height makes them taller),
undo/redo, an 80-year-old gets an older skin, every tab has controls, parts change, the four styles,
the cartoon dial, codes and seeds round-trip exactly (and every preset), save/gallery/open, an old or
broken save is upgraded, memory stays flat over random people, draw calls, and in VR (IWER's Quest 3):
the board appears in front of you, the trigger picks a tab and drags a slider, B hides the board.
`--full` adds a portrait of every preset.

## Version 1.0

The first version: everything above. Things found and fixed on the way:
- The rest pose was snapshotted with the idle motion applied, so every rebuild added a little more
  bend until the person was folded double. The rest pose now always starts from the bind pose.
- Hair and brow textures were normalised to their average and clipped to white; now to their
  brightest strands, with their real average stored for an exact colour.
- An even ancestry mix tie-broke to the African photo, so mixed people came out dark; now the tone is
  a blend of all three and the photo is European unless another ancestry clearly leads.
- Taken-off clothes kept their meshes and textures: now freed (memory test).
- Toon outlines were a fixed 3.6 mm: invisible at full-body distance.

Next, for even more realism: smoother silhouettes (one subdivision step for close-ups), screen-space
ambient occlusion on a computer, more CC0 hair styles and clothes from MakeHuman's community packs
(only the `_cc0` ones), beards, makeup layers painted into the skin texture.

## Version 1.1: phones

The user said it was hard to use on a phone. On a phone held upright the panel covered the bottom
half and the person was cropped behind it, the bars took most of the screen, the version label sat on
top of the sliders, and held sideways there was only a sliver for everything (and the title screen's
heading was cut off).

- **Held upright**: the person has the top of the screen and the panel is a **sheet** along the
  bottom: drag its top edge (the grab bar) to make it taller or shorter (it settles at tucked away,
  half or tall), or tap ▾ to tuck it away and see the whole person (▴, or choosing a tab, brings it
  back). The tabs ride along the sheet's top edge and scroll sideways (the chosen one is kept in
  view); Body / Head / Face / Spin are a little column in the top corner.
- **Small screens** (phones either way round): slimmer top bar with icons instead of words, narrower
  tabs, the version only on the title, bigger slider knobs and swatches.
- **The camera fits the free space**: the panels report the part of the screen they leave free, and
  the camera frames the body, head or face into it, whatever its shape (your own zoom stays on top).
  When that would put the camera beyond the studio (a short, wide space above the sheet), it stays at
  5.5 m and widens the lens instead.
- **Sliders and scrolling**: a swipe up or down that starts on a slider now scrolls the panel (it used
  to grab the slider); a sideways drag moves it, a tap jumps to the spot, a double tap resets it.
- The title screen scrolls from the top on small screens (it was centred, so its top was cut off) and
  is smaller, and the app can be used upright from the home screen (the manifest said landscape).
- Test: a phone held upright (the sheet, the whole person above it, tucking it away, a tab bringing it
  back, swipe vs drag on a slider) and sideways (the person between the tabs and the panel, a slim top
  bar, the title fitting).

## Version 1.2: sliders drag on a phone, more hair

- **Sliders only jumped to where you touched.** 1.1 let the browser keep vertical swipes on a slider
  (`touch-action: pan-y`) so the panel could still scroll, and only took over once a drag went
  sideways. On phones the browser then claimed the whole gesture after the first move, so the slider
  jumped to the first touch and stopped following the finger. My test hadn't caught it because it sent
  synthetic pointer events, which skip the browser's touch handling. Now the slider takes every touch
  itself (`touch-action: none`): a sideways drag moves it the whole way, a vertical swipe scrolls the
  panel (done by the slider, with a little glide after a flick), a tap jumps, a double tap resets.
  The test now drives a real touchscreen through Chromium's DevTools (touchStart/touchMove/touchEnd)
  and checks that a finger drags a slider all the way and that a swipe scrolls instead.
- **13 more hair styles** (23 in all), from MakeHuman's community pack hair01: shaggy, messy,
  straight with a fringe, curly, swept, choppy, tousled, and six bobs (blunt, curled under, inverted,
  each with or without a fringe). The pack calls everything CC0, but some files' own headers say AGPL
  or CC-BY, so only the styles where both agree (or the file says nothing and its author's entry says
  CC0) are used. Their normal maps made the strands look like chrome, so hair doesn't use them.
- **Seeds and codes don't change**: the new styles come after the old ones in the hair list (codes
  store a choice by its position), and a random person still picks from the first ten (the Hair tab's
  own dice picks from all 23). Checked by loading 1.1's code beside the new one: the same people for
  every seed tried, and 1.1's codes open the same. The test pins Person 1234 so this can't drift.

## Version 1.3: made for children; toon outlines fixed

- **No genital or nipple sliders.** Children use this, so MakeHuman's "Genital volume" (bulge),
  "Nipple size" and "Nipple point" sliders are gone: never shown, never randomised into a person,
  never applied, and their shapes aren't in the data any more. Each keeps its place in the controls
  list as a hidden placeholder, because character codes number the controls; and a random person
  still draws a number for each (and throws it away), so every seed number gives the same person.
  (The base mesh never drew genitals: they're a separate helper MakeHuman uses for clothes, and every
  outfit covers the body.) Test: no such sliders shown, no such shapes in the data.
- **Toon outlines** showed as black marks in every crease of the face: the corners of the mouth, the
  nostrils, the eyelids, the ears. The outline is an inside-out copy of the mesh pushed out along its
  normals; in a crease that shell pokes through in front of the face. It's now also pushed back along
  the line of sight by 3% of its distance, which doesn't move the line on screen but keeps the shell
  behind the face, so only the silhouette (the jaw against the neck, the head against the background)
  gets a line.
- **Toon shading** was three hard bands of light for each light in the studio, which broke the face
  into blotchy patches: now two tones with a narrow soft edge.

## Version 1.4: QR codes, spikes and mohawks, many more clothes

- **QR codes.** Codes for well-edited characters were too long to type. The Saved tab now shows a QR
  code of a link to the designer with the character's code in it (`…/character-creator/#c=CC2-…`):
  point any phone or tablet's camera at it and the link opens the designer with exactly that person
  (the page reads `#c=` at the start, then removes it from the address). 📷 Scan reads a QR code from
  inside the designer (the browser's BarcodeDetector where there is one, as on Android; jsQR otherwise,
  as on an iPhone, only fetched when you scan); 📤 Share link uses the system share sheet. The code
  is still shown, to copy or type. Libraries in `lib/`: qrcode-generator (MIT, Kazuhiko Arase) and
  jsQR (Apache 2.0, licence in `lib/jsQR.LICENSE`); both saved for offline use. Test: the QR code on
  the Saved tab decodes back to the character's link, and opening that link starts the designer with
  the same person.
- **Spiky, Mohawk, Liberty spikes** (`js/prochair.js`). There are no CC0 spikes or mohawks, so they're
  made here: cones rooted in the scalp (spread apart, leaning up and back, a little random), built in
  the same form as MakeHuman's fitted parts (each vertex = a scalp vertex + an offset that stretches
  with the head), so they follow every head shape and move with the head. Spiky styles wear the buzz
  cut under them so the scalp between spikes looks like hair; a mohawk keeps its sides shaved. A
  generated strand texture.
- **Clothes from MakeHuman's CC0 community packs**: 5 tops (T-shirts, a polo shirt, a knit sweater),
  7 bottoms (cargo, wool and patterned trousers, denim shorts, three skirts), 8 dresses (including a
  robe and an evening gown), 8 suits, 5 hats (bucket hat, Santa hat, motorbike, dragon and army
  helmets), 7 pairs of glasses, 10 pairs of shoes and boots. Only items CC0 both in the pack's index and
  in their own file, and nothing revealing (no strapless, cut-out, camisole, halter or keyhole tops,
  mini skirts or skin-tight suits) or political. **Mix and match**: a Whole outfit / Top and bottoms
  choice; tops and bottoms each with a colour. A new **Glasses** choice.
- **Layering**: under a hat, hair is pressed down inside the hat's inner surface (it used to swallow
  the hat); a top draws over the bottoms' waistband and both over the skin (a small depth bias); clothes
  that don't say which skin they cover stand 2.5 mm off the body (the knit sweater showed skin through).
- **Codes and seeds are unchanged.** New controls (the outfit mode, top, bottoms, glasses) go at the
  end of the controls list, new items at the end of their choices, new presets at the end. A random
  person picks only from the clothes and hair there were in 1.0 (the dice on the Clothes and Hair tabs
  use everything): the first try picked from the grown lists, which would have changed old seeds'
  clothes, and the test caught it. Checked against a checkout of 1.3 with its own data (the same people
  for 8 seeds), pinned in the test (Person 1234), and a code made by 1.0 still opens the same person.
- Presets: Punk Pat (a pink mohawk) and Santa. The data is now about 36 MB.

## Version 1.5: facial hair, lots more hair, parts loaded when worn

- **Facial hair**: a Facial hair choice on the Hair tab (pointed beard, Viking beard, bushy moustache,
  curled moustache, scruffy beard, from MakeHuman's community packs bodyparts05 (CC0) and bodyparts06
  (CC-BY)), with a colour that's Auto (the hair's) unless chosen.
- **26 more hair styles** (52 in all, plus bald) from the community packs hair02 and hair03 (CC-BY):
  a fifties updo, side curls, feathered, a braided bun, beaded braids, long straight, swept back, long
  layers, a curly bob, very long, a long fringe, half up, a centre parting, a long braid, wavy short,
  puffs, short layers, eighties, a wavy bob, a topknot, a cartoon swoop, bunches, a kiss curl, long
  waves, a long blunt fringe, a sleek bob. Left out: anything whose own file says AGPL, and two styles
  far too heavy for a phone or headset (70,000 and 123,000 vertices; the whole body is 14,500).
- **Credits**: CC-BY means crediting the authors, so the Saved tab ends with a Credits list made from
  each part's author and licence (and `data/CREDITS.txt` lists every community part).
- **Parts load when they're worn.** All the clothes and hair were in one 27 MB file fetched before
  the designer could start. Now each part is its own small file (`data/parts/`), fetched the first time
  it's worn, and its weights, offsets and texture coordinates are 16-bit numbers: the start downloads
  about 7 MB instead of 33, and the whole offline copy is 41 MB instead of 52. Putting things on is
  asynchronous now, so the person stays hidden until the first build is done (its skeleton isn't
  attached before then; the first frames threw).
- **Stray strips**: a dozen of the new hair styles and beards had long strips flying off them. Some
  MakeHuman fits use weights well outside 0..1 (one is 2.8, extrapolating from its three vertices), and
  the first packing clipped them, first to 0..1, then to ±2 (which also flung one shoe 50 cm into the
  floor and lifted the whole person). Each part now has its own weight scale. Two smaller fixes on the
  way: for the bones only positive weights count (negative ones could cancel and blow up the
  normalised bone weights), and a part vertex hung off a helper vertex with no bone weights borrows its
  nearest body vertex's. Test: every one of the 146 parts is fitted to the body and checked for
  stretched triangles.
- Seeds and codes unchanged (new controls at the end, a random person keeps the original hair).

## Version 1.6: for games with several people at once (Sherlock)

Sherlock now makes all its people with the creator, eight at once, on an iPad or a Quest. That needed:

- **A shared-texture fix.** `looks.js` let go of textures "nobody wears any more", but it decided that
  per character: with several characters, finishing one freed the skin or hair textures the others were
  still wearing. Textures are shared between characters (one cache), so the check now goes over every
  live character's materials (a registry of live looks), plus the textures any of them is still in the
  middle of loading (noted by name before the fetch: one character can be between fetching a texture
  and wearing it when another finishes). All of that is worked out after every fetch has settled, with
  nothing awaited in between. Disposing a character also lets its textures go if nobody else wears them.
- **"Game" quality**: `createCharacter(spec, { quality: 'game' })`. The 2048 px skin photo is shrunk to
  1024 px (16 MB on the graphics card becomes 4 MB; clothes and hair were already 1024), every material
  is a plain standard one (no sheen, clearcoat or hair anisotropy), no pore or fabric normal maps, no
  ambient-occlusion maps, and hair is drawn once (solid with alpha-to-coverage) instead of twice (the
  soft blended layer is left out). The designer itself still uses 'full'.
- **Gestures**: `c.gesture('agree')` (a nod) and `c.gesture('headShake')`, played by `update()` after the
  idle pose (which is set afresh from the rest pose every frame), as extra turns of the neck and head
  that ease in and out (about a second).
- **Height without building**: `bodyHeight(data, shape)` in `mh.js` shapes only the body's vertices and
  measures it; `fitHeight(spec, metres)` (character.js) finds the step of the height slider that comes
  closest to an exact height (a binary search over its 200 steps, a few millimetres each) and returns
  the spec; `specHeight(spec)` says how tall a spec stands. Sherlock's height clue is an exact figure.
- Nothing about the controls, presets or `randomize()` changed: codes and seed numbers are the same.

## Version 1.7: the designer inside other games

Games should have character creators, and Sherlock is the first. Rather than rebuild the designer in
each game, a game opens this one, the whole of it, over itself:

- **`embed.js`**: `const got = await openCreator({ spec | code, name, note, tab, onOpen, onClose })`. It
  puts the designer page in a full-screen frame over the game (its panels, styles and 3D studio can't
  clash with the game's) and resolves with `{ spec, code, name, thumb }` when ✓ Done is pressed, or null
  for ✕. No spec or code: a new random person. The game should stop drawing its own scene meanwhile
  (onOpen / onClose): two 3D views at once is a lot for a tablet.
- **Embedded mode** (`?embed=1`): no title screen; it waits for the game's `cc-open` message (a spec, a
  code, or a random person; a note shown as a message; which tab), then goes straight into the designer.
  ☰ becomes ✓ Done (it frames the head, takes a picture, and sends the person back) and ✕ is added. It
  shares "My characters" (💾 Save still adds to them) but never touches the standalone designer's work in
  progress: only the saved characters are written back (merged into a fresh read of the save).
- Screen only for now (the game's choice: VR inside a game can come later).
- A game that opens it should register the creator's service worker too, so the designer works offline.
- The creator's test opens it embedded: straight into the designer, ✓ Done hands the person back with a
  picture, and the standalone save's work in progress is unchanged.

## Version 1.8: a man or a woman, and men look like men

The user: "we should never see a guy with a chest or a skirt in the character creator." There were
three ways that happened. The Female ↔ Male slider started halfway, so a new or blank person (and the
"Alex" preset) was in between. Random men got a random bust size, and MakeHuman has bust shapes for men
too. And every skirt, dress and pair of heels was offered whoever you were making.

- **Man or woman is two buttons** (👨 Man, 👩 Woman), nothing in between. It's still the same control
  underneath (saved as 1 or 0, with a step of 1), so codes and saves keep working. Blank people and
  "Alex" are men; "Punk Pat" is a woman.
- **A man has an ordinary chest**: the Bust sliders only show for a woman, and a man's are always
  average. That is the plain male chest.
- **A man is never offered women's clothes**: dresses, skirts, women's suits and outfits, the fitted
  T-shirt, heels, flats, strap shoes, women's boots. Switching someone to a man takes off anything
  like that and gives him the men's equivalent. Random men only get men's clothes.
- **Old saves, codes and seed numbers**: everything goes through `upgrade()`, which now calls
  `fitSex()`, so an old in-between person opens as a man or a woman (whichever side they were on), and a
  man is put into trousers. Seed numbers still give the same face and build; a man is now exactly a man,
  so Person 1234's fingerprint in the test changed.
- Resetting the Body tab keeps the person a man or a woman.
- Tests: the two buttons, the Bust slider only for women, a man's skirt coming off, nothing womanly
  offered to a man, 3000 random people and every preset, an old in-between save.
