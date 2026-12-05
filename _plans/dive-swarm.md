# Dive Swarm

An arcade fixed-screen shooter in the style of the hidden space-shooter mini-game in Mortal Kombat 3
(itself the early-80s "swarm of diving aliens" kind). Asked for "as close as possible": the rules, the
timing, the feel and the screen are the old arcade ones; the name, the pixel art and the sounds are our
own (it is not a copy of any game's sprites or sounds). No VR (the user said so); iPad touch and keyboard.

## How it plays

- A 224 × 288 pixel screen (an arcade monitor on its end), drawn at 1:1 into a canvas and scaled up with
  hard pixel edges. Score and "1UP"/"HIGH SCORE" along the top in a 5×7 bitmap font, reserve ships bottom
  left, wave flags bottom right (a big blue one per 10 waves), twinkling stars drifting down.
- The swarm: 46 bugs in six rows: 2 queens, 6 escorts (orange crabs), 8 magenta mites, 3 × 10 green
  beetles. They flap in step and sway side to side, turning at the screen edges (wider as they thin out).
- Attacks: a bug from the end of a row loops up and out of the line (a half circle, away from the middle),
  dives, steering towards the ship until near the bottom, drops 1–4 bombs aimed roughly at the ship, flies
  off the bottom, comes back in from the top and rejoins its place. Every fourth attack is a queen with up
  to two escorts from the row beneath, who fly in a V with her. Only diving bugs shoot. When only a few are
  left they come continuously. Attacks get faster, more frequent and more numerous each wave.
- The ship: one shot on screen at a time, sitting on the nose when loaded; holding fire refires as soon
  as it can. A bomb or a bug flying into you costs a ship; the next one comes when the attack has finished.
- Points: 30/40/50/60 in the line, 60/80/100 diving; a diving queen is 150 alone, 200 with one escort,
  300 with two, 800 if you shot both her escorts first. Extra ship at 7,000. High score kept on the device.

## Files

- `_experiments/dive-swarm.html`: title (points table drawn with the game's sprites, Play, sound, the
  version, "saved on this device"), touch buttons, pause panel, loading screen, service worker.
- `experiments/dive-swarm/js/main.js` (game, fixed 60 Hz steps, `window.__swarm` for tests),
  `sprites.js` (pixel art and font), `sound.js` (WebAudio: shot, hits, diving whistle, explosion, the
  swarm's hum that speeds up as it thins, start tune). Icons rendered from the sprites by
  `_tools/dive-swarm/icons.mjs`.
- Test: `NODE_PATH=$(npm root -g) node _tools/dive-swarm/test.mjs` (about 5 seconds).

## 1.0

First version. While building it: escorts update before their queen within a frame (they are later in
the list, which is walked backwards), so at the end of the shared loop they saw her still "peeling" and
dove on their own instead of flying with her; they now join her if she is peeling or diving. The version
moved from the top-right of the screen to the bottom middle, where the pause button can't cover it.
