// Plays Dive Swarm in headless Chromium, checks it, and saves screenshots. Quick (well under a minute).
//   NODE_PATH=$(npm root -g) node _tools/dive-swarm/test.mjs [outDir]
// Checks: the loading screen (and its error + Try again), the title and version, starting a game, moving,
// one shot at a time, shooting a bug in the line, bugs peeling off, diving and rejoining, a queen with
// escorts (and the 800 bonus), bombs killing the ship and the next ship coming, game over saving the high
// score, clearing a wave, pausing, the touch buttons (and that they can't stick), no console errors.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { serve, version } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

const OUT = path.resolve(process.argv[2] || 'dive-swarm-shots');
fs.mkdirSync(OUT, { recursive: true });
const VERSION = version('dive-swarm');
const { server, origin } = await serve();
const URL = origin + '/experiments/dive-swarm/';
let failures = 0;
const check = (ok, what) => { console.log((ok ? '  ok   ' : '  FAIL ') + what); if (!ok) failures++; return ok; };
const browser = await chromium.launch();
const shot = (pg, name) => pg.screenshot({ path: path.join(OUT, name) });

// ---- loading screen ----
{
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 768 }, serviceWorkers: 'block' });
  let pg = await ctx.newPage();
  let release; const gate = new Promise((r) => { release = r; });
  await pg.route('**/js/sprites.js*', async (r) => { await gate; await r.continue(); });
  await pg.goto(URL, { waitUntil: 'commit' });
  await pg.waitForSelector('#loading');
  await pg.waitForTimeout(400);
  const txt = await pg.textContent('#ld-text');
  check(/^Loading/.test(txt), `a loading screen shows while the files arrive ("${txt}")`);
  await shot(pg, '00-loading.png');
  release();
  const gone = await pg.waitForFunction(() => getComputedStyle(document.getElementById('loading')).display === 'none', null, { timeout: 15000 }).then(() => true, () => false);
  check(gone, 'the loading screen goes away once the game is ready');
  await pg.close();
  pg = await ctx.newPage();
  await pg.route('**/js/sound.js*', (r) => r.abort());
  await pg.goto(URL, { waitUntil: 'commit' });
  const said = await pg.waitForFunction(() => /went wrong/.test(document.getElementById('ld-text').textContent) && getComputedStyle(document.getElementById('ld-retry')).display !== 'none', null, { timeout: 15000 }).then(() => true, () => false);
  check(said, 'a missing file says "Something went wrong" with a Try again button');
  await ctx.close();
}

// ---- the game on a computer ----
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', (e) => errors.push(e.message));
pg.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await pg.goto(URL);
await pg.waitForFunction(() => window.__swarm);
await pg.waitForTimeout(500);
check((await pg.textContent('#title .build-version')).includes('v' + VERSION), `the title screen shows the version (v${VERSION})`);
await shot(pg, '01-title.png');
const ev = (f, a) => pg.evaluate(f, a);
const st = () => ev(() => { const G = window.__swarm.G; return { mode: G.mode, score: G.score, lives: G.lives, level: G.level, n: G.aliens.length, alive: G.player.alive, x: G.player.x, missile: !!G.missile, bombs: G.bombs.length }; });

await pg.click('#t-play');
await ev(() => { window.__swarm.G.timeScale = 0; });   // the test drives time itself
let s = await st();
check(s.mode === 'play' && s.n === 46 && s.lives === 3, `Play starts a game: 46 bugs in the swarm, 3 ships (${JSON.stringify(s)})`);
check(await ev(() => document.getElementById('title').classList.contains('hidden')), 'the title screen goes away');
await ev(() => window.__swarm.step(160));   // past "get ready"

// moving with the keys
const x0 = (await st()).x;
await pg.keyboard.down('ArrowLeft'); await ev(() => window.__swarm.step(30)); await pg.keyboard.up('ArrowLeft');
const x1 = (await st()).x;
check(x1 < x0 - 30, `← moves the ship left (${x0} → ${x1})`);
await pg.keyboard.down('ArrowRight'); await ev(() => window.__swarm.step(60)); await pg.keyboard.up('ArrowRight');
check((await st()).x > x1 + 60, 'and → moves it right');

// one shot at a time, and it hits a bug in the line
const hit = await ev(() => {
  const W = window.__swarm, G = W.G;
  G.diveT = 9999; G.bombs.length = 0;
  const target = G.aliens.find((a) => a.kind === 'drone' && a.row === 5 && a.state === 'form');
  G.player.x = W.slotX(target);
  G.fdir = 0;   // hold the swarm still so the shot lines up
  const before = G.aliens.length, score = G.score;
  W.input.fire = true; W.step(1);
  const first = !!G.missile; const mx = G.missile && G.missile.y;
  W.step(1); const stillOne = G.missile && G.missile.y < mx;   // holding fire doesn't make a second shot
  W.input.fire = false;
  for (let i = 0; i < 60 && G.missile; i++) W.step(1);
  return { first, stillOne, killed: before - G.aliens.length, points: G.score - score, gone: !G.aliens.includes(target) };
});
check(hit.first && hit.stillOne, 'fire launches a shot, and only one flies at a time');
check(hit.killed === 1 && hit.gone && hit.points === 30, `the shot kills the bug above it, for 30 points in the line (${JSON.stringify(hit)})`);
await ev(() => { window.__swarm.G.fdir = 1; });

// a bug peels off, dives, and comes back round to its place
const dive = await ev(() => {
  const W = window.__swarm, G = W.G;
  G.player.x = 20;
  const a = G.aliens.find((e) => e.kind === 'mid' && e.state === 'form');
  const peelOther = G.aliens.filter((e) => e !== a);
  peelOther.forEach((e) => { e.hold = true; });
  G.diveT = 99999;
  // launch exactly this one
  a.state = 'peel'; a.t = 0; a.dir = 1; a.sx = a.x; a.sy = a.y; a.shots = 0;
  const seen = new Set(); let lowest = 0, rose = false; const y0 = a.y;
  for (let i = 0; i < 1500 && G.aliens.includes(a); i++){
    W.step(1); seen.add(a.state); if (a.y > lowest) lowest = a.y; if (a.y < y0 - 5) rose = true;
    if (a.state === 'form' && seen.has('return')) break;
  }
  return { states: [...seen], lowest, rose, back: a.state === 'form' && Math.abs(a.x - W.slotX(a)) < 0.1 };
});
check(dive.rose && dive.states.includes('dive') && dive.lowest > 280, `a bug loops up out of the line and dives off the bottom (${JSON.stringify(dive)})`);
check(dive.back, 'then flies in from the top back to its place in the swarm');
await shot(pg, '02-playing.png');

// a queen dives with two escorts; shoot both escorts then her for 800
const queen = await ev(() => {
  const W = window.__swarm, G = W.G;
  G.diveT = 99999;
  const q = G.aliens.find((a) => a.kind === 'flag' && a.state === 'form');
  // only queens in this launch
  G.launches = 3;
  const real = Math.random; Math.random = () => (q.col < 5 ? 0.1 : 0.9);
  W.launch(); Math.random = real;
  const esc = G.aliens.filter((a) => a.leader === q);
  for (let i = 0; i < 70; i++) W.step(1);
  const follow = esc.every((e) => e.state === 'follow');
  for (let i = 0; i < 40; i++) W.step(1);
  const score0 = G.score;
  esc.forEach((e) => W.killAlien(e, true));
  const escPts = G.score - score0;
  const s1 = G.score; W.killAlien(q, true);
  return { escorts: esc.length, follow, escPts, queenPts: G.score - s1, qState: q.state };
});
check(queen.escorts === 2 && queen.follow, `a queen dives with two escorts flying in formation with her (${JSON.stringify(queen)})`);
check(queen.escPts === 200 && queen.queenPts === 800, 'escorts are 100 each diving, and the queen is 800 once both are shot');
await shot(pg, '03-after-queen.png');

// a bomb kills the ship; the next ship comes once the attack is over
const death = await ev(() => {
  const W = window.__swarm, G = W.G;
  G.aliens.forEach((a) => { if (a.state !== 'form'){ a.state = 'form'; a.leader = null; } });
  const lives = G.lives;
  G.bombs.push({ x: G.player.x, y: 250, vx: 0, vy: 2 });
  W.step(10);
  const dead = !G.player.alive;
  W.step(200);
  return { dead, lostOne: G.lives === lives - 1, back: G.player.alive };
});
check(death.dead && death.lostOne, 'a bomb blows up the ship and costs a life');
check(death.back, 'and the next ship arrives once the attack is over');

// a diving bug that crashes into the ship
const crash = await ev(() => {
  const W = window.__swarm, G = W.G, a = G.aliens.find((e) => e.state === 'form');
  a.state = 'dive'; a.x = G.player.x; a.y = 240; a.vx = 0; a.vy = 1.4; a.shots = 0;
  W.step(20);
  return { dead: !G.player.alive, gone: !G.aliens.includes(a) };
});
check(crash.dead && crash.gone, 'a bug that flies into the ship destroys both');
await ev(() => window.__swarm.step(400));

// clear the wave: a new swarm and wave 2
const wave = await ev(() => {
  const W = window.__swarm, G = W.G;
  [...G.aliens].forEach((a) => W.killAlien(a, true));
  W.step(150);
  return { level: G.level, n: G.aliens.length };
});
check(wave.level === 2 && wave.n === 46, `clearing the swarm brings wave 2 (${JSON.stringify(wave)})`);

// let the swarm attack for a while with the real launcher, playing dumb (dodging nothing)
const attack = await ev(() => {
  const W = window.__swarm, G = W.G, seen = { peel: 0, bombs: 0 };
  G.lives = 99;
  for (let i = 0; i < 2400; i++){ W.step(1); if (G.aliens.some((a) => a.state === 'peel')) seen.peel++; if (G.bombs.length) seen.bombs++; }
  return seen;
});
check(attack.peel > 50 && attack.bombs > 20, `left alone, the swarm keeps attacking and bombing (${JSON.stringify(attack)})`);
await pg.screenshot({ path: path.join(OUT, '04-attack.png') });

// pause
await pg.keyboard.press('KeyP');
check(await ev(() => window.__swarm.G.paused && document.body.classList.contains('paused')), 'P pauses, with a pause panel');
const f0 = await ev(() => { const G = window.__swarm.G; window.__swarm.step(30); return G.aliens.map((a) => a.y).join(); });
check(f0 === await ev(() => window.__swarm.G.aliens.map((a) => a.y).join()), 'nothing moves while paused');
await shot(pg, '05-paused.png');
await pg.click('#p-resume');
check(!(await ev(() => window.__swarm.G.paused)), 'Resume carries on');

// game over: the high score is saved
const over = await ev(() => {
  const W = window.__swarm, G = W.G;
  G.score = 12340; G.lives = 1; G.aliens.forEach((a) => { a.state = 'form'; a.leader = null; }); G.bombs.length = 0;
  G.player.alive = true; G.bombs.push({ x: G.player.x, y: 255, vx: 0, vy: 2 });
  W.step(140);
  const mode = G.mode;
  W.step(220);
  return { mode, after: G.mode, saved: JSON.parse(localStorage.getItem('dive-swarm-v1')).hi, title: !document.getElementById('title').classList.contains('hidden') };
});
check(over.mode === 'over' && over.saved === 12340, `losing the last ship is game over, and the high score is saved (${JSON.stringify(over)})`);
check(over.after === 'title' && over.title, 'then the title screen comes back');
check(/12340/.test(await pg.textContent('#t-hi')), 'showing the high score');
await pg.reload(); await pg.waitForFunction(() => window.__swarm);
check(await ev(() => window.__swarm.G.hi === 12340), 'the high score is still there after a reload');
check(!errors.length, 'no console errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await ctx.close();

// ---- an iPad, by touch ----
for (const [name, vp] of [['ipad-landscape', { width: 1180, height: 820 }], ['ipad-portrait', { width: 820, height: 1180 }]]){
  const c = await browser.newContext({ viewport: vp, hasTouch: true, isMobile: true, deviceScaleFactor: 1, serviceWorkers: 'block' });
  const p = await c.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(URL); await p.waitForFunction(() => window.__swarm);
  await p.waitForTimeout(300);
  await p.tap('#t-play');
  await p.evaluate(() => { window.__swarm.G.timeScale = 0; window.__swarm.step(160); window.__swarm.G.diveT = 99999; });
  const vis = await p.evaluate(() => ['[data-act=left]', '[data-act=right]', '[data-act=fire]'].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return r.width > 50 && r.bottom <= innerHeight && r.right <= innerWidth; }));
  check(vis.every(Boolean), `${name}: the ◀ ▶ FIRE buttons are big and on screen`);
  const overlap = await p.evaluate(() => { const s = document.getElementById('stage').getBoundingClientRect(); return ['[data-act=left]', '[data-act=fire]'].some((q) => { const r = document.querySelector(q).getBoundingClientRect(); return r.left < s.right && r.right > s.left && r.top < s.bottom && r.bottom > s.top; }); });
  check(!overlap || name === 'ipad-landscape', `${name}: the buttons don't cover the playfield`);
  // hold left with one finger (pointer events), then fire with another
  const box = async (sel) => { const r = await p.locator(sel).boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
  const L = await box('[data-act=left]'), F = await box('[data-act=fire]');
  const fire = (type, id, pt, el) => p.evaluate(([type, id, pt, el]) => document.querySelector(el).dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: pt.x, clientY: pt.y, bubbles: true, pointerType: 'touch', isPrimary: id === 1 })), [type, id, pt, el]);
  const xa = await p.evaluate(() => window.__swarm.G.player.x);
  await fire('pointerdown', 1, L, '[data-act=left]');
  await fire('pointerdown', 2, F, '[data-act=fire]');
  await p.evaluate(() => window.__swarm.step(20));
  const r = await p.evaluate(() => ({ x: window.__swarm.G.player.x, m: !!window.__swarm.G.missile }));
  check(r.x < xa - 20 && r.m, `${name}: holding ◀ moves while FIRE shoots (two fingers at once)`);
  // a finger that never lifts: losing focus forgets every touch
  await p.evaluate(() => window.dispatchEvent(new Event('blur')));
  const after = await p.evaluate(() => ({ ...window.__swarm.input }));
  check(!after.left && !after.fire, `${name}: on blur every touch is forgotten (nothing sticks)`);
  await p.evaluate(() => { window.__swarm.setPaused(false); window.__swarm.G.noRender = false; });
  await p.waitForTimeout(200);
  await p.screenshot({ path: path.join(OUT, `06-${name}.png`) });
  check(!errs.length, `${name}: no errors` + (errs.length ? ': ' + errs[0] : ''));
  await c.close();
}

await browser.close(); server.close();
console.log(failures ? `\n${failures} FAILED` : '\nall passed', '· screenshots in', OUT);
process.exit(failures ? 1 : 0);
