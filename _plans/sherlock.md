# Sherlock

A murder-mystery detective game, on a night train, in a country house or aboard an ocean liner (since 1.1). You're a famous detective travelling home on the
Midnight Express on a stormy night. The lights go out; there is a crash and a scream; when the lights
come back on, one of the passengers is lying dead. Nobody can get off until the morning. You examine
the crime scene, take everyone's fingerprints, measure footprints, question the six suspects, and
when you're sure, accuse one of them. Right person: case solved. Wrong person: the murderer gets
away and the case is lost (on Easy you get one warning first).

For ages 8 to 13: realistic people and a proper mystery, but nothing gory (the victim is "hit on the
head with something heavy", lying still on the floor; no blood).

Same shape as the other games (see CLAUDE.md): one page (`_experiments/sherlock.html`), ES modules in
`experiments/sherlock/js/`, three.js r180 and its loaders in `lib/`, the 18 Rocketbox people in
`models/people/`, a manifest, a service worker and icons rendered from the game
(`_tools/sherlock/icons.mjs`). Plays on an iPad (touch), a computer and in VR (WebXR), offline once
opened online.

## The train (train.js)

Six carriages you walk through, front to back, joined by gangways, with the car's name in brass over
every door:

- **Baggage car**: crates, trunks and mailbags, the workbench (where the big spanner hangs), an oil
  drum, and the locked door to the engine.
- **Kitchen car**: a counter, the stove with pans hanging over it, the sink, shelves of jars (and the
  rolling pin), sacks of flour, an icebox.
- **Dining car**: tables by every window with white cloths and little shaded lamps, velvet chairs, the
  bar. **The Coke**: a glass contour bottle, half drunk, red label and cap, always on the third table
  on the left. It can be dusted for prints (lots of people had some at dinner) and sipped.
- **Lounge car**: armchairs, the card table, the piano (with a ring in the dust where the candlestick
  stood), the bookcase, a rug, a little table with a glass.
- **Sleeping car**: a side corridor and seven cabins (one for each passenger), each with a bunk, a
  suitcase, a window and its number over the door; a fire-extinguisher bracket in the corridor.
- **Observation car**: big windows, benches down the middle, plants, the umbrella stand, and the open
  **back platform** with brass railings (louder rain out there).

Outside: night, storm clouds and lightning (a flash, then thunder), mountains far off, dark pines and
telegraph poles rushing past, the track's sleepers going by underneath, rain falling outside and running
down every window. The train stands still in its own coordinates; the countryside moves.

Everything static is merged into one mesh per material (`Batch`, about 80 draw calls in all). Walls and
furniture are rectangles for walking into: tall ones (walls) stop your real head in VR, low ones
(tables, beds) only stop the stick. Lights: a dim warm hemisphere, a moon light (which lightning
brightens) and four point lights that follow you to the nearest lamps; the lamps' glow is one shared
material, so the blackout turns every lamp off at once.

## The people (people.js, wardrobe.js)

Since 1.2 everyone is made by the Character Creator (`/experiments/character-creator/`, its "game"
quality): a new face and body for every person in every mystery, and nobody has to design anyone.

- **Made-up people** start from the creator's random person for their own seed number (from the
  mystery's seed), then take on what the clues say about them (`wardrobe.js specFor`): man or woman (the
  seed's own leaning kept on the right side), their age (grey hair goes with 56 to 76), a plain hair
  style in exactly their hair colour, a plain top in exactly their clothes colour, dark trousers, shoes
  that suit their soles (boots, wellies, trainers, smooth leather, a small heel, clogs). The creator's own
  tint leaves a floor of grey (black came out mid-grey), so the top's colour is then set exactly
  (`recolour`: the colour wanted divided by the top's own colour underneath). Their height slider is set
  with the creator's `fitHeight` so they stand exactly as tall as their height clue (1.66 m for a woman,
  1.78 m for a man, times 0.94 short / 1 / 1.07 tall), to the centimetre.
- **The wardrobe** is a short fixed list (bounded for the offline copy, and suitable for children): a
  polo shirt or a tucked T-shirt, wool or cargo trousers, ten hair styles, eleven pairs of shoes, and a
  suit for the butler. Every top was tried with every bottom on men and women: the "crude" T-shirts and
  the long skirt let the trousers or a waistband show through at the hem (one left a gap at the waist),
  so they're out.
- **The staff**: the conductor and the captain in a navy (or white) polo and navy trousers, the butler in
  a suit, with their own hats.
- **A Person** holds the creator's Character: holder (where they stand, which way they face) > tilt (lying
  down) > the character's root (which the creator keeps with its feet on the floor, never moved here).
  They breathe, blink and look at you when you come close (the creator's update), nod and shake their
  heads (its gestures), wear their profession's hat (Sherlock's own hats, on the head bone, placed from
  the measured top of the head). The victim lies on the floor, face up, and isn't updated any more.
- **Saved**: the whole mystery and everyone's spec go into the save, so a case comes back with the same
  faces even if the mystery maker or the wardrobe changes later.

The notebook shows everyone's face: each person is drawn once into a small picture (a camera that only
sees layer 5, with its own lights), done before the victim falls.

## The mystery (mystery.js): always exactly one answer

The crime is made first and the clues follow from it:

1. Seven passengers (your own photo people first, then made-up ones with names, avatars and one of 15
   professions: baker, doctor, teacher, mechanic, author, blacksmith, gardener, fisher, potter, painter,
   jeweller, tailor, beekeeper, chef, candle maker). Each has fingerprints (a loop, a whorl or an arch,
   and details of their own), shoes (a size and a sole: work boots, wellies, trainers, smooth leather,
   small heels, clogs), hair and clothes colour (from their avatar) and a height.
2. One is the victim, one the murderer. The scene is the lounge, observation, baggage or kitchen car or
   the sleeping car's corridor; the weapon something heavy that belongs somewhere on the train (a brass
   candlestick, a heavy book, a lion bookend, a walking stick, a spanner, a rolling pin, a frying pan, a
   fire extinguisher). Its usual place shows it's missing.
3. Where everyone was when the lights went out: two were together (they vouch for each other); on Easy
   the conductor also heard someone in their cabin; the rest were alone. The murderer says they were
   alone somewhere else.
4. The clues: the fingerprint on the weapon, footprints through a spill by the body (lemonade, flour,
   oil, cocoa or rainwater) heading off one way, a trace of the murderer's work on the victim's coat, a
   hair on the collar or a thread on the door frame, footsteps someone heard hurrying towards the front
   or back, a figure seen in a flash of lightning (tall, short or in between).
5. Each innocent person nobody can vouch for is like the murderer in most ways, and differs in their
   own share of the clues. So putting all the clues together leaves only the murderer, but on Medium no
   single clue does it, and on Hard no two clues do. A solver checks this for every mystery.

| | Easy | Medium | Hard |
|---|---|---|---|
| People who can't prove where they were | 3 | 4 | 4 |
| Fingerprint on the weapon | whole: matches one person | part: only the pattern | part: only the pattern |
| Footprints | size and sole | size and sole | smudged: size *or* sole |
| Trace on the coat | exact (e.g. flour: a baker) | its kind (a white powder: flour, talc or chalk) | its kind |
| Also | a hair | footsteps' direction, a hair or a thread | direction, height, a hair or a thread |
| Red herrings | none | someone's prints on the door handle (they went in before dinner) | that, and a glass |
| Sparkles over clues | all of them | when you're close | none |
| Suspect board | says why each person fits or not | says who has an alibi | blank |
| Wrong accusation | one warning, then lost | lost | lost |

Motives come from a note in the victim's pocket: the murderer and one or two innocent people all had a
reason (money owed, a stolen idea, an award, a secret, a shop to be closed), so a motive alone proves
nothing.

## Playing (game.js, case.js)

- **The story**: a card about the night, then the lights flicker and go out, a crash, a scream,
  footsteps in the dark, thunder... and the lights come back on. The conductor says where the scream came
  from and an arrow points the way. Walking into the scene shows the body and how to investigate.
- **Examining**: tap a thing (or the big button for whatever is in front of you; E on a computer;
  point and pull the trigger in VR). Its panel says what it is and offers the right tools: 🔍 look
  closely (the body, the door frame), 👛 check the pockets, 🖌 dust for fingerprints (the weapon, the
  door handle, a glass, the Coke), 📏 measure the footprints. You have to be within about 3 m. Each find
  goes into the notebook with a chime and puts a numbered yellow evidence marker on the floor.
- **People**: each has a panel with their face: ask where they were when the lights went out, what
  they heard or saw, and what they thought of the victim; take their fingerprints; look at their shoes;
  look at them carefully (height, hair, clothes, the trace of their work on their hands). Cross them off
  the suspect list (and put them back).
- **The conductor** (in the dining car): what they did during the blackout, and a hint for what to do
  next.
- **The notebook**: To do (the jobs list, which also shows on the left of the screen), Clues (with
  pictures of the prints), People (everything you know about each of them), Suspects (faces to cross
  off). Compare the weapon's print with everyone's, and the footprints with everyone's shoes.
- **Accusing**: choose a face, confirm, and everyone gathers in the lounge car in front of you. Then the
  ending: solved (the murderer is taken away, with a rank by difficulty and time: Detective, Inspector,
  Chief Inspector, Sherlock!) or lost (they slip off the back of the train). Either way it explains what
  really happened, the clues that proved it and who couldn't have done it.
- **Saving**: the mystery is saved as its seed, the difficulty and your people (so it can be made again
  exactly), plus what you've found, every 10 seconds and on every find (`sherlock-save-1`, with an
  `upgrade()` for later versions). A solved or lost case is cleared.

## Your own people (cast.js)

From the title screen (on a screen, not in VR): **Add your own people**. A name, three photos (the
front of the face, their left side, their right side), taken with the camera or picked from the photo
library (a file input: the iPad offers both, with no camera permission to manage), a body and clothes
(any of the 18 avatars), hair colour, height, a job (or any), and **Never the victim** (on by default;
they can still be a suspect or the murderer).

Each photo is lined up with an outline (an oval with an eye line for the front; for the sides an outline
with an arrow for the nose and a Flip button): drag to move, pinch / the buttons / the mouse wheel to zoom.
That puts every face in the same place, so no face-recognition is needed. The game then paints a 3D head:
a sphere pushed into a head shape (narrower jaw, nose, brow, chin, ears), the front photo projected onto
the face, the side photos onto the sides, blended where they meet, hair colour behind and skin colour
under the chin and on the neck. It rides on the avatar's head bone in place of the avatar's own head and
hair (hidden), under their job's hat.

Photos are stored small (384 px JPEGs) in this browser's IndexedDB and never leave the device. Up to
seven of your people join a new mystery when "Use my people" is ticked; if all seven are "never the
victim", the victim is a made-up passenger.

## VR

Left stick walks (where you look), right stick turns (snap or smooth, in the menu). The notebook is in
your left hand: every panel appears on it; point with the right controller and pull the trigger
(right stick scrolls; B / Y hides it). Point at people and things to examine them (a laser and their
name; checked 20 times a second against simple shapes, and walls stop the ray). Messages appear on a
board in front of you once the headset has reported where your head is. Fading for the gathering is a
black bubble round your head (the same on screen). Everyone stays exactly where they are, so nothing
moves your play space except the gathering, which puts you in the lounge facing everyone. The
notebook's home page shows the version.

## Tests

`_tools/sherlock/test.mjs` (under a minute): 4,500 generated mysteries (exactly one answer, hard enough,
alibis consistent), your own people in the generator, the scenery's boxes checked for flicker, the
loading screen, then a whole Easy case (story, blackout, body, every clue, questioning everyone, the
conductor, the Coke, the notebook and comparisons, the warning, solving it), a Medium case (save and
load half way, a wrong accusation loses), adding a person from three drawn photos and seeing their
photo head on the train, the notebook's reasoning agreeing with the answer once everything is known,
memory flat over several cases, draw calls, then VR (the notebook in your hand, pointing at a button).
`--full` checks more cases.

## Version 1.0

First version, built from the design above (the train instead of the country house we first talked
about; six suspects; Easy, Medium and Hard; realistic people; photo people on screens only; never the
victim on by default). What went wrong on the way and how it was fixed:

- **The generator** first made random people and threw away cases that didn't work out: Medium failed
  most of the time and Hard always. It now builds each case on purpose (each innocent person is like the
  murderer except for their own share of the clues), and averages 2 or 3 tries.
- **Footsteps at the ends of the train**: if the body is in the first or last car, everyone is on the
  same side of it, so "the footsteps went towards the back" can't rule anyone out. Those cases use the
  height clue instead.
- **All seven of your own people**: their hair and clothes are fixed, so a hair or thread clue often
  couldn't be balanced. With two or more of your people a case may do without one.
- **Hats and photo heads**: the avatars are in centimetres, so hats came out a hundred times too small
  and photo heads a hundred times too big (a black disc on the ceiling). Sizes are now worked out in the
  avatar's own units.
- **Memory**: every person has their own skeleton, whose bone texture wasn't freed when a case ended
  (about 24 textures a case). `Person.dispose` now frees it, and the test checks memory stays flat.
- **Flicker**: lamp rims flush with the ceiling, gangway walls inside the cars' end walls, a door frame
  against the sleeping car's cabins, the baggage car's tool board on a window sill (it also covered part
  of a window), the platform rails inside the end wall. All moved apart; the test checks the boxes.
- **The accusation scene** used real-time timers, so it couldn't run faster in tests and ignored the
  game clock; it now runs on the game's own timeline.

## Version 1.1: more places, and fingerprints made obvious

The user asked for more locations, and said it wasn't obvious at first how to take fingerprints.

**Three places** (`locations.js`), chosen when you start a new mystery ("Where?"):

- **The Midnight Express**: the train, as before.
- **Blackwood Manor**: an old country house cut off by a flood. Wider rooms (3.8 m) with 3 m ceilings, green
  damask wallpaper over a wooden dado, tall windows, white door frames, rooms joined by plain doorways. The
  motor garage (an old green car, the workbench), the kitchen, the dining room (the Coke), the drawing room
  (a stone fireplace with a real glow, the piano, the bookcase), the bedroom corridor (seven bedrooms, the
  linen cupboard whose brass cat doorstop can be the weapon), the conservatory (big windows, potted
  plants) and the terrace under an awning. Outside: a lawn, hedges, dark trees, the floodwater and hills.
  The butler instead of the conductor; the murderer is locked in the wine cellar, or escapes into the
  storm.
- **The SS Aurora**: an ocean liner. Cream riveted walls over teak, round brass portholes, steel-plate
  floors between rooms. The engine room (pipes, machinery, the workbench), the galley, the dining saloon,
  the lounge (a telescope stand), the cabin corridor, the promenade deck (big windows, life rings, the
  lantern hook) and the open aft deck. Outside: a moving sea far below and the ship's white hull. The
  captain; the brig, or a lifeboat.

All three share one plan: six places in a row, so the mystery generator, the scene spots and everyone's
places work the same everywhere, and only the words and the look change. Each place has its own room
names, what people were doing there, its weapons (with where they belong: a fire poker, a brass doorstop,
a telescope, a ship's lantern as well as the train's), the spills, the direction words ("towards the
bow", "towards the east end of the house"), the staff member, and how the story starts and ends. The
building (`train.js`) takes a look: sizes, materials, windows, the joins between rooms, extra furniture
and the outside. Switching places frees the old building (geometries, own materials) and builds the new
one; the test checks memory stays flat across places. The save remembers the place (a 1.0 save is the
train).

**Fingerprints made obvious:**

- When you reach the body, "How to investigate" now spells out each step, including: walk up to someone,
  tap them (point and pull the trigger in VR), and press "Take their fingerprints".
- The weapon's fingerprint says the same thing.
- The first job on screen has a second line saying how ("Walk up to someone, tap them, press 🖐").
  Tapping "Take everyone's fingerprints" now puts an arrow over the nearest person whose prints you still
  need and says where they are and what to press (it used to open the notebook's list of people, where
  you couldn't do anything). The same for shoes, questions and looking.
- A person's page, when you're far away, has "📍 Show me where"; up close, before you've taken their
  prints, a tip explains the button.
- The test checks all of this (the report, written down so it can't come back).

## Version 1.2: everyone made by the Character Creator

The user asked for the people to come from the Character Creator instead of the 18 Rocketbox models:
a generated cast that fits the clues, and characters they made themselves.

- **A generated cast every mystery** (see "The people" above). The mystery maker no longer picks from 18
  fixed bodies, so gender, hair colour, clothes colour and height are now free traits it sets to fit the
  clues (each innocent loner like the murderer except in their own clues): it needs fewer tries (Hard:
  at most 8 instead of 15). Hair and clothes colours are mapped to the creator's (`HAIR_SPEC`,
  `COAT_SPEC`) and checked by the test on the built people (the hair colour in the spec, the top's real
  material colour) and by eye in screenshots of the whole cast.
- **Your own Character Creator characters** (cast.js, "Add your own people" → "From the Character
  Creator"): the characters saved in the creator on this device (it shares this site's storage), a pasted
  character code (CC2-...) or seed number, or the creator's QR code scanned with the camera (its own
  scanner, share.js, with jsQR where the browser can't read QR codes itself). They come exactly as made;
  the mystery takes their clue traits from them (`traitsOf`): man or woman, hair colour (nearest of the
  five, or none: then the hair clue can't point at them), clothes colour (the top's tint, or what the
  untinted outfit looks like), and the height band of their real height (half way between the figures).
  Like photo people's fixed hair and height before, the mystery either fits round them or tries again.
  The height shown in the notebook is how tall they really are.
- **Photo people** keep their photo heads, on a creator body now: man or woman and a clothes colour
  (chosen in the editor in place of the 18 bodies; a photo person saved before keeps the gender and
  clothes colour of the body they chose). The creator's head is shrunk to nothing on its bone (every
  frame, after the creator's update sets it back) and the photo head rides on an anchor that undoes the
  shrink.
- **The Rocketbox models are gone** from Sherlock (nothing uses them; 18 MB less to save offline). The
  offline copy now has the creator's code and the data the cast wears (`CC_DATA` in sw.js, written by
  `_tools/sherlock/creator-files.py` from the wardrobe: 120 files, 15 MB), and the service worker
  answers for the creator's folder too (a page it controls asks it for everything). Characters of your
  own wearing other clothes are saved the first time they're fetched.
- **Versions across games**: the page's import map gives each creator module the creator's own version
  (`?v=1.6`), and so do its data addresses (mh.js adds its own ?v); the service worker's `CC_V` matches.
  The test checks all three agree with the creator's page.
- **Creator changes** (its 1.6, see `_plans/character-creator.md`): game quality, gestures, exact
  heights, and the shared-texture fix (it freed textures other characters were still wearing).
- **Saves**: a case begun before 1.2 had the old people and can't be made the same, so it's closed with
  a message; from now on the whole mystery and everyone's spec are saved.
- Tests added: the generated cast builds; every suspect's height (to 1 cm), hair, clothes colour and
  gender match their clues; seven different faces; a nod and a head shake turn the head and stop; a
  character saved in the creator and one pasted as a code can be chosen and appear in the mystery, as
  made, with their clues read from them; memory stays flat over mysteries in all three places; the
  notebook-reasoning check now runs on 180 cases in Node (no characters needed).

## Version 1.3: the Character Creator inside Sherlock

1.2 took the people from the Character Creator, but to design anyone you had to go to the creator's own
page. The user wants games to have character creators of their own, with Sherlock as the pilot: the
whole designer, inside the game, on screens (VR inside the game can come later).

- **"Your own people" → 🎨 Design a person**: the Character Creator opens over Sherlock (its `embed.js`:
  the full designer, every tab and slider, in a frame over the game) and ✓ Done brings the person back,
  with a picture of their face, to name, give a job (or any) and "never the victim". **🎲 Random
  person** opens it with a new random person, ready to keep as they are or change. Anyone you've added
  can be changed later (🎨 Change how they look).
- **Photo people too**: their body can be designed in it (🎨 Or design their body: man or woman,
  clothes, height and everything else come from the body; the face is their photos), or keep the plain
  body with a gender and clothes colour.
- **Saved characters** (the creator page's "My characters", codes, QR codes) stay: in the designer's own
  Saved tab, and in "📁 Saved characters".
- You don't have to make anyone: every mystery still fills the rest of the cast with new random people.
- While the designer is open Sherlock stops drawing its own scene (two 3D views at once is a lot for a
  tablet). Sherlock registers the creator's service worker as well, so the designer works offline.
- Someone designed with a hat keeps it, instead of getting their job's hat on top.
- Tests: designing a person in the built-in creator (it opens with ✓ Done and no title screen, Sherlock
  stops drawing, ✓ Done brings the person back), a random person, a photo person's designed body, and all
  of them in the mystery.

## Version 1.4: the place you choose, and photos that stay

- **"It always starts in the train, even when I pick the country house."** The chooser was fine (every
  path was checked: title screen, menu, result screen, VR). The cause was your own people. On Easy the
  generator also asked each innocent to differ from the murderer in hair or height. With several of your
  people (whose looks are fixed), that was sometimes impossible and making the mystery threw. The panel had
  already closed, so you were left in the old case, which was usually on the train. Now:
  - on Easy the fingerprint alone decides it;
  - if a mystery still can't be made with everyone, people sit out one at a time (and it says who);
  - if it fails anyway, it says so and the chooser comes back.
  A Node test runs 150 random casts in each place on each difficulty. A browser test picks Country house
  with your people ticked.
- **"I edited the body of a person I took photos of, and it got rid of the photos."** This didn't happen
  in Chromium. The likely cause is Safari: it keeps a Blob read from IndexedDB as a link to the
  database's own file. Saving the edit put that Blob back, which could delete the file under it. Photos
  are now saved as plain bytes and turned back into Blobs in memory when read. Photos saved by 1.3 are
  read in and converted the next time that person is saved. The test designs a photo person's body, edits
  and saves again, and checks that the three photos are stored as bytes and still decode.

## Version 1.5: the house and the ship look like a house and a ship; men are men

- **"I still have never seen any place but the train, no matter what I select."** 1.4 fixed the chooser,
  and the right place *was* being built, but it didn't look like it. The country house and the liner
  used the train's plan: rooms 3.8 m and 3.2 m across in a straight line, booth tables under a window
  each, windows down both sides. In a screenshot of Blackwood Manor's dining room you'd swear you were
  in a dining car with green wallpaper. Now (all in `train.js`, the same six places so the mystery
  doesn't change):
  - **Blackwood Manor**: big rooms, 9 m across with 3.7 m ceilings and wide double doors. The dining
    room has one long table under chandeliers, high-backed chairs, candlesticks, a rug, sideboards,
    palms and a seating corner by the windows. The drawing room has a sofa and armchairs round the fire
    on a rug, plus a writing desk. Portraits hang on the inside walls, which have no windows (only the
    garden side does). The kitchen has a big table and a dresser of plates; the bedrooms have double
    beds with posts. The conservatory has a glass roof on white glazing bars over a low brick wall,
    with planted beds down the middle. The point lights reach further and the sky light is brighter,
    for the big rooms.
  - **SS Aurora**: 4.8 m across, round tables for four in the dining saloon, painted cabin walls.
  - The title screen shows the place of your saved case (or the one you last chose), not always the
    train, and the chooser remembers your last place.
  - Test: each place's rooms are the right size and furnished its own way.
- **"We should never see a guy with a chest or a skirt in the character creator."** The creator's
  1.8 (see `_plans/character-creator.md`): man or woman is a choice, men get an ordinary chest and are
  never given women's clothes or shoes. Sherlock's made-up people use it: a man is exactly a man (he
  used to be anywhere from 0.75 to 1 on the old slider) with an ordinary chest. A man whose clue is
  "a small heel" wears men's ankle boots, and a man in wellies wears plain boots (before, ballet flats
  or tall women's boots). Cases saved by 1.4 make their people again when loaded (the same people),
  so heights still match the clues. Test: every man in a mystery has a man's chest, clothes and shoes.
