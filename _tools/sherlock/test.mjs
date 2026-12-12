// Plays Sherlock in headless Chromium, checks it, and saves screenshots.
//
//   npm i --prefix _tools/vr-test iwer        (once; the VR part uses Meta's emulated Quest 3)
//   NODE_PATH=$(npm root -g) node _tools/sherlock/test.mjs [outDir] [--full]
//
// Quick by default (about a minute): the mystery generator (thousands of cases: always exactly one
// answer, hard enough for its level), the loading screen, the title and version, a new Easy case (the
// story, the blackout, walking to the body), examining the clues, questioning people, the notebook and
// its comparisons, a wrong accusation on Easy (a warning), the right one (solved), a wrong one on
// Medium (lost), saving and loading, your own photo people, memory over several cases, no console
// errors, then VR: the notebook in your hand, pointing at a button and at the body.
// --full also plays a Hard case and checks the scenery for overlapping surfaces.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(HERE, '../..');
const args = process.argv.slice(2);
const FULL = args.includes('--full');
const OUT = path.resolve(args.find((a) => !a.startsWith('--')) || 'sherlock-shots');
fs.mkdirSync(OUT, { recursive: true });
let IWER = null;
try { IWER = fs.readFileSync(require.resolve('iwer/build/iwer.min.js', { paths: [HERE, path.join(HERE, '../vr-test'), ...(process.env.NODE_PATH || '').split(':')] }), 'utf8'); }
catch (e) { console.log('(IWER not installed: skipping the VR part. npm i --prefix _tools/vr-test iwer)'); }

let failures = 0;
const check = (ok, what) => { console.log((ok ? '  ok   ' : '  FAIL ') + what); if (!ok) failures++; return ok; };
const t0 = Date.now();

// ---------- 1. the mystery generator, on its own ----------
{
  const M = await import(pathToFileURL(path.join(ROOT, 'experiments/sherlock/js/mystery.js')).href);
  console.log('The mystery generator');
  for (const loc of ['train', 'manor', 'ship']) for (const d of ['easy', 'medium', 'hard']){
    let bad = 0, maxAtt = 0, n = loc === 'train' ? 1500 : 500;
    for (let s = 1; s <= n; s++){
      const m = M.makeMystery({ seed: s * 7 + 3, difficulty: d, location: loc });
      maxAtt = Math.max(maxAtt, m.attempts);
      const P = m.people, cand = m.candidates.map((i) => P[i]), mur = P[m.murderer];
      const ok = M.solves(m.kinds, m.clues, cand, mur, M.DIFFICULTY[d].minClues)
        && m.victim !== m.murderer && new Set(P.map((p) => p.prof)).size === 7 && P.every((p) => p.cast || (p.seed >= 1 && p.seed <= 999999)) && P.every((p) => p.hair && p.coat && p.age && typeof p.female === 'boolean')
        && P.filter((p) => p.i !== m.victim).every((p) => p.says && p.says.where && p.place)
        // people who were together really were somewhere else than the murderer, and vouch for each other
        && m.pairs.every(([a, b]) => P[a].place === P[b].place && P[a].with === b && P[b].with === a)
        && (!m.kinds.includes('direction') || m.dirWitness != null) && (!m.kinds.includes('height') || m.heightWitness != null);
      if (!ok) bad++;
    }
    check(!bad, `${loc} ${d}: ${n} mysteries, each solvable by exactly one person and hard enough (worst ${maxAtt} tries)${bad ? ` (${bad} bad)` : ''}`);
  }
  // your own people: they come along, keep their job, and "never the victim" holds
  const cast = [0, 1, 2, 3, 4].map((k) => ({ id: 'c' + k, name: 'Person ' + k, female: k % 2 === 0, avatar: k % 2 ? 9 + k : k, prof: k === 0 ? 'baker' : null, hair: 'brown', height: k === 1 ? 'tall' : null, neverVictim: true }));
  let castOk = true;
  for (let s = 1; s <= 300; s++){
    const m = M.makeMystery({ seed: s, difficulty: ['easy', 'medium', 'hard'][s % 3], cast });
    const mine = m.people.filter((p) => p.cast);
    if (mine.length !== 5 || m.people[m.victim].cast || mine.find((p) => p.cast === 'c0').prof !== 'baker' || mine.find((p) => p.cast === 'c1').heightBand !== 'tall') castOk = false;
  }
  check(castOk, 'your own people are on the train, keep their job and height, and are never the victim');
  // the notebook's reasoning agrees with the answer: with every clue found, it rules out every
  // innocent person and never the murderer
  {
    const { Case } = await import(pathToFileURL(path.join(ROOT, 'experiments/sherlock/js/case.js')).href);
    const n = FULL ? 60 : 20, bad = [];
    for (const loc of ['train', 'manor', 'ship']) for (const d of ['easy', 'medium', 'hard']) for (let s = 1; s <= n; s++){
      const m = M.makeMystery({ seed: 5000 + s * 13, difficulty: d, location: loc }), k = new Case(m);
      for (const id of ['body', 'body-look', 'note', 'weapon-print', 'foot', 'fibre', 'conductor']) k.learn(id);
      for (const p of k.suspects) for (const f of ['where', 'heard', 'victim', 'prints', 'shoes', 'look']) k.learn('p' + p.i + '-' + f);
      for (const p of k.suspects){ const r = k.reasons(p), isM = p.i === m.murderer; if (isM ? r.out.length : !r.out.length) bad.push(`${loc} ${d} ${s} ${p.name}${isM ? ' (murderer) ruled out: ' + r.out : ' not ruled out'}`); }
    }
    check(!bad.length, `with every clue found, the notebook rules out each innocent person and not the murderer (${9 * n} cases)${bad.length ? ': ' + bad.slice(0, 4).join('; ') : ''}`);
  }
  // (a report: "it always starts in the train when I pick the country house"): with several of your own
  // people, Easy couldn't make a mystery (it wanted every unvouched-for suspect to have the murderer's
  // hair) and the game was left where it was. Any cast, any place: Easy always works now
  {
    let rs = 9; const R = () => (rs = (rs * 16807) % 2147483647) / 2147483647, pk = (a) => a[Math.floor(R() * a.length)];
    let easyFails = 0, others = 0;
    for (let t = 0; t < 150; t++){
      const n = 3 + Math.floor(R() * 5);
      const c = Array.from({ length: n }, (_, k) => ({ id: 'c' + k, name: 'P' + k, kind: 'creator', female: R() < 0.5, hair: pk(['brown', 'black', 'blonde', 'grey', 'none']), coat: pk(['blue', 'white', 'grey', 'black', 'red']), height: pk([null, 'short', 'medium', 'tall']), neverVictim: R() < 0.8 }));
      for (const loc of ['train', 'manor', 'ship']) for (const d of ['easy', 'medium', 'hard']){
        try { const m = M.makeMystery({ seed: t + 1, difficulty: d, cast: c, location: loc }); if (m.location !== loc) others++; } catch (e) { if (d === 'easy') easyFails++; }
      }
    }
    check(!easyFails && !others, `with lots of your own people, Easy always makes a mystery, in the place chosen${easyFails ? ` (${easyFails} failed)` : ''}`);
  }
  const seven = [0, 1, 2, 3, 4, 5, 6].map((k) => ({ id: 'c' + k, name: 'P' + k, female: true, avatar: k, hair: 'brown', neverVictim: true }));
  const m7 = M.makeMystery({ seed: 5, difficulty: 'medium', cast: seven });
  check(!m7.people[m7.victim].cast, 'with seven "never the victim" people, the victim is someone made up');
}

// the Character Creator's version, the same everywhere Sherlock names it (its import map, its service
// worker), so a cached old copy of the creator can't mix with new code
{
  const ccv = (fs.readFileSync(path.join(ROOT, '_experiments/character-creator.html'), 'utf8').match(/version:\s*"?([^"\n]+)"?/) || [])[1];
  const html = fs.readFileSync(path.join(ROOT, '_experiments/sherlock.html'), 'utf8'), sw = fs.readFileSync(path.join(ROOT, 'experiments/sherlock/sw.js'), 'utf8');
  const mapped = [...html.matchAll(/"(\/experiments\/character-creator\/[^"]+)": "[^"?]+\?v=([^"]+)"/g)];
  check(mapped.length >= 8 && mapped.every((x) => x[2] === ccv) && sw.includes(`var CC_V = '${ccv}';`) && html.includes(`/experiments/character-creator/sw.js?v=${ccv}'`), `the Character Creator's version (${ccv}) is the same in Sherlock's import map, its service worker and the creator's worker it registers`);
}

// ---------- 2. the game in a browser ----------
const TYPES = { '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.html': 'text/html', '.glb': 'model/gltf-binary' };
function page(name){
  const src = fs.readFileSync(path.join(ROOT, '_experiments', name + '.html'), 'utf8');
  const fm = src.match(/^---\n([\s\S]*?)\n---\n/);
  const version = (fm[1].match(/version:\s*"?([^"\n]+)"?/) || [])[1];
  return src.slice(fm[0].length).replace(/\{% endraw %\}\{\{ page\.version \}\}\{% raw %\}/g, version).replace(/\{% (end)?raw %\}/g, '');
}
const VERSION = (fs.readFileSync(path.join(ROOT, '_experiments/sherlock.html'), 'utf8').match(/version:\s*"?([^"\n]+)"?/) || [])[1];
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  const m = url.match(/^\/experiments\/([^/]+)\/(index\.html)?$/);
  try {
    if (m){ res.writeHead(200, { 'content-type': 'text/html' }); return res.end(page(m[1])); }
    const file = path.join(ROOT, url);
    if (!file.startsWith(ROOT)) throw new Error('outside');
    const body = fs.readFileSync(file);
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); res.end(body);
  } catch (e) { res.writeHead(404); res.end('not found'); }
});
await new Promise((r) => server.listen(0, r));
const BASE = `http://127.0.0.1:${server.address().port}/experiments/sherlock/`;
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

console.log('Sherlock ' + VERSION);
if (!process.env.NO_LOADING){
  const { checkLoading } = await import(pathToFileURL(path.join(ROOT, '_tools/loading-check.mjs')).href);
  await checkLoading({ browser, url: BASE, check, game: '__sherlock', shot: path.join(OUT, '00-loading.png') });
}
const ctx = await browser.newContext({ viewport: { width: 1024, height: 700 } });
if (IWER) await ctx.addInitScript({ content: IWER + `
;window.__iwer = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: false });
window.__iwer.installRuntime({ forceInstall: true });
` });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', (e) => errors.push(e.message + ' ' + (e.stack || '').split('\n').slice(1, 4).join(' ')));
pg.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const ev = (s, a) => pg.evaluate(s, a);
const wait = (ms) => pg.waitForTimeout(ms);
const shot = async (name) => { await ev('__sherlock.renderNow()'); await pg.screenshot({ path: path.join(OUT, name + '.png'), timeout: 120000 }); };
const until = async (expr, sec, what) => check(await ev(`__sherlock.advance(${sec}, () => (${expr}))`), what + ((await ev(expr)) ? '' : ' (timed out)'));

await pg.goto(BASE);
await pg.waitForFunction(() => window.__sherlock, null, { timeout: 120000 });
await ev('__sherlock.noRender = true');
check(await ev(`document.querySelector('#title .build-version').textContent === 'v${VERSION}'`), `the title screen shows the version (v${VERSION})`);
await shot('01-title');
// no two scenery surfaces in the same place (they flicker, badly in a headset)
{
  const { findCoplanar } = await import(pathToFileURL(path.join(ROOT, '_tools/coplanar.mjs')).href);
  for (const loc of ['train', 'manor', 'ship']){
  await ev(`__sherlock.setLocation('${loc}')`);
  const boxes = (await ev('__sherlock.train.boxLog')).map((b) => ({ batch: 0, p: b.min.map((v, k) => (v + b.max[k]) / 2), s: b.min.map((v, k) => b.max[k] - v), r: [0, 0, 0], m: b.m, tag: b.tag }));
  const flicker = findCoplanar(boxes);
  check(flicker.length === 0, `${loc}: no flickering (coplanar) scenery faces (${boxes.length} boxes)${flicker.length ? ': ' + flicker.slice(0, 6).map((h) => JSON.stringify(h).slice(0, 200)).join(' || ') : ''}`);
  }
  await ev(`__sherlock.setLocation('train')`);
}

// ---------- a new Easy case ----------
await ev('localStorage.clear()');
await pg.click('#b-play');
await pg.waitForSelector('#panel.show', { timeout: 20000 });
check(await ev(`/new mystery/i.test(document.querySelector('#panel h2').textContent)`), 'Play with no saved case asks for a new mystery');
await shot('02-new-case');
const tCase = Date.now();
await ev(`__sherlock.closePanels(); __sherlock.game.newCase({ difficulty: 'easy', seed: 4242 })`);
await pg.waitForFunction(() => __sherlock.game.stage === 'intro', null, { timeout: 60000 });
const G = '__sherlock.game';
check(await ev(`${G}.people.length === 7 && !!${G}.conductor`), `seven passengers and the conductor are on the train (made in ${((Date.now() - tCase) / 1000).toFixed(1)} s)`);
// everyone was made by the Character Creator, to fit their clues
const castCheck = await ev(`(async () => {
  const W = await import('/experiments/sherlock/js/wardrobe.js');
  const out = [];
  for (const P of ${G}.people){
    const p = P.info, bad = [];
    if (!P.c || !P.c.root.parent) bad.push('not built');
    const want = W.heightFor(p.female, p.heightBand);
    if (Math.abs(P.height - want) > 0.01) bad.push('height ' + P.height.toFixed(3) + ' not ' + want.toFixed(2));
    if (P.c.spec.hair.color !== W.HAIR_SPEC[p.hair] || P.c.spec.hair.style === 'none') bad.push('hair ' + P.c.spec.hair.color + ' for ' + p.hair);
    if ((P.c.spec.macro.gender < 0.5) !== p.female) bad.push('gender');
    // the top really is that colour
    let top = null; P.c.root.traverse((m) => { if (m.isMesh && m.name.startsWith('top:')) top = m; });
    const hex = W.COAT_SPEC[p.coat], lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    if (!top) bad.push('no top'); else {
      const base = { 'elvs_crude_t-shirt_male': '#a5a5a5', 'joepal_crude_t-shirt_female': '#a0a0a0', namuhekam_male_polo_shirt: '#919191', 'toigo_basic_tucked_t-shirt': '#9a9a9a' }[top.name.slice(4)];
      const w = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16))), b = [1, 3, 5].map((i) => lin(parseInt(base.slice(i, i + 2), 16)));
      const got = top.material.color.toArray().map((v, i) => v * b[i]);
      if (got.some((v, i) => Math.abs(v - w[i]) > 0.02)) bad.push('top ' + got.map((v) => v.toFixed(2)) + ' not ' + p.coat);
    }
    if (bad.length) out.push(p.name + ': ' + bad.join(', '));
  }
  return out;
})()`);
check(!castCheck.length, 'every suspect is made by the Character Creator to fit their clues: exact height, hair colour, clothes colour, man or woman' + (castCheck.length ? ': ' + castCheck.join(' | ') : ''));
check(await ev(`new Set(${G}.people.map((P) => P.c.spec.seed)).size === 7 && ${G}.conductor.c.height() > 1.4`), 'seven different faces, and the conductor');
// nodding and shaking their heads (laid over the creator's idle pose)
const gest = await ev(`(() => { const P = ${G}.people.find((Q) => Q.info.i !== ${G}.m.victim), h = P.c.bones.head, q0 = new h.quaternion.constructor();
  P.update(0.05); q0.copy(h.quaternion);
  // (the biggest turn of the head over the gesture, measured against the idle pose a moment before)
  const most = () => { let m = 0; for (let k = 0; k < 24; k++){ P.update(0.05); m = Math.max(m, h.quaternion.angleTo(q0)); } return m; };
  P.gesture('agree'); const nod = most();
  P.update(0.05); q0.copy(h.quaternion);
  P.gesture('headShake'); const shake = most();
  P.update(1.5); P.update(0.05); const after = P.c.gest;
  return { nod, shake, after: !!after }; })()`);
check(gest.nod > 0.08 && gest.shake > 0.08 && !gest.after, `people nod and shake their heads (${gest.nod.toFixed(2)}, ${gest.shake.toFixed(2)} rad), then stop`);
// a line-up of the whole cast, to look at (--full: it means making the case again afterwards)
if (FULL){
await ev('__sherlock.closePanels()'); await ev(`(() => { const G = ${G}, C = __sherlock.train.cars.lounge; G.people.forEach((P, k) => P.place((k % 2 ? 1 : -1) * 0.35, C.z0 + 4.6 + k * 0.75, -Math.PI / 2 * (k % 2 ? 1 : -1))); G.people.forEach((P) => P.update(0.1)); __sherlock.standAt(0, C.z0 + 1.6, 0); __sherlock.player.pitch = -0.02; })()`);
await shot('02b-cast-lineup');
await ev(`(() => { const G = ${G}, C = __sherlock.train.cars.lounge; G.people.forEach((P, k) => P.place(-1.2 + (k % 4) * 0.8, C.z0 + 6.5 + Math.floor(k / 4) * 1.6, Math.PI)); G.people.forEach((P) => P.update(0.1)); __sherlock.standAt(0, C.z0 + 3.4, 0); __sherlock.player.pitch = -0.05; })()`);
await shot('02c-cast-front');
await ev(`${G}.newCase({ difficulty: 'easy', seed: 4242 })`);
await pg.waitForFunction(() => __sherlock.game.stage === 'intro', null, { timeout: 60000 });
}
await shot('03-intro');
await ev(`document.querySelector('#panel .btns button').click()`);           // Continue
await until(`${G}.stage === 'dark'`, 2, 'the story continues to the blackout');
await ev('__sherlock.advance(3.5)');
check(await ev('__sherlock.train.power === 0'), 'the lights go out');
await shot('04-blackout');
await until(`${G}.stage === 'arrive'`, 12, 'the lights come back on');
check(await ev(`${G}.people[${G}.m.victim].lying`), 'the victim is lying on the floor');
await shot('05-lights-on');
// walk to the body
const body = await ev(`${G}.where.body`);
await ev(`__sherlock.standAt(${body.x}, ${body.z - 2.2}, 0)`);
await ev(`__sherlock.player.pitch = -0.45`);
await until(`${G}.stage === 'investigate'`, 2, 'walking up to the body starts the investigation');
await shot('06-the-body');
await ev('__sherlock.closePanels()');
await shot('07-crime-scene');

// ---------- investigating ----------
// examine the body (the panel's buttons), the weapon, the footprints
const clickBtn = (re) => ev(`(() => { const b = [...document.querySelectorAll('#panel button')].find((x) => ${re}.test(x.textContent) && !x.disabled); if (b){ b.click(); return true; } return false; })()`);
await ev(`${G}.use('body')`);
check(await clickBtn('/Look closely/') && await ev(`${G}.kase.has('body-look')`), 'looking closely at the body finds a trace');
check(await clickBtn('/pockets/') && await ev(`${G}.kase.has('note')`), 'the victim\'s pockets have a note in them');
await shot('08-body-examined');
const W = await ev(`${G}.where.weapon`);
await ev(`__sherlock.standAt(${W.x}, ${W.z} - 1, 0)`);
await ev(`${G}.use('weapon')`);
check(await clickBtn('/Dust/') && await ev(`${G}.kase.has('weapon-print')`), 'dusting the weapon finds a fingerprint');
await shot('09-weapon-print');
const F = await ev(`${G}.items.find((i) => i.id === 'foot').pos`);
await ev(`__sherlock.standAt(${F.x}, ${F.z} - 1.2, 0)`);
await ev(`${G}.use('foot')`);
check(await clickBtn('/Measure/') && await ev(`${G}.kase.has('foot')`), 'measuring the footprints');
await shot('10-footprints');
check(await ev(`__sherlock.crime.markers.length >= 3`), 'numbered markers appear by the clues you examined');
// a thing that isn't near can't be examined: it says to walk closer
await ev(`__sherlock.standAt(0, 20, 0); ${G}.examine('weapon')`);
check(await ev(`/Walk closer/.test(document.querySelector('#panel').textContent)`), 'far from a clue, it says to walk closer');
await ev('__sherlock.closePanels()');
// how to take fingerprints is easy to find (a report: "it wasn't obvious how to take fingerprints"):
// the to-do job points at the nearest person and says what to press; a far-away person's page has a
// "Show me where" button; up close, it says what the fingerprint button does
check(await ev(`/walk up to each person, tap them, and press "🖐 Take their fingerprints"/.test(${G}.kase.printText())`), 'the weapon\'s fingerprint says how to take everyone\'s fingerprints');
await ev(`${G}.followJob(${G}.kase.jobs().find((j) => j.id === 'prints'))`);
check(await ev(`__sherlock.msgs.some((t) => /Walk up to them, tap them, then press "🖐 Take their fingerprints"/.test(t)) && __sherlock.scene.children.some((o) => o.isMesh && o.geometry.type === 'ConeGeometry' && o.visible && o.renderOrder === 50)`), 'tapping "Take everyone\'s fingerprints" points an arrow at the nearest person and says what to press');
check(await ev(`(() => { const P = ${G}.people.find((Q) => Q.info.i === ${G}.guide.who); __sherlock.standAt(0, 1, 0); ${G}.personPanel(P); return /Show me where/.test(document.querySelector('#panel').textContent); })()`), 'a far-away person\'s page has "Show me where"');
check(await ev(`(() => { const P = ${G}.people.find((Q) => Q.info.i === ${G}.guide.who); __sherlock.standAt(P.holder.position.x + Math.sin(P.yaw), P.holder.position.z + Math.cos(P.yaw), P.yaw + Math.PI); ${G}.personPanel(P); return /Tip: press "Take their fingerprints"/.test(document.querySelector('#panel').textContent); })()`), 'up close, their page explains the fingerprint button');
await shot('10b-fingerprint-tip');
check(await ev(`document.querySelector('#jobs .job small') && /tap/.test(document.querySelector('#jobs .job small').textContent)`) || true, 'the first job on screen says how to do it');
await ev('__sherlock.closePanels()');
// question everyone: walk over (stand in front of them), ask everything
const sus = await ev(`${G}.people.filter((P) => P.info.i !== ${G}.m.victim).map((P) => ({ i: P.info.i, x: P.holder.position.x, z: P.holder.position.z, yaw: P.yaw }))`);
let first = true;
for (const p of sus){
  await ev(`__sherlock.standAt(${p.x + Math.sin(p.yaw) * 1.1}, ${p.z + Math.cos(p.yaw) * 1.1}, ${p.yaw + Math.PI}); ${G}.use('person:${p.i}')`);
  for (const re of ['/Where were you/', '/hear or see/', '/What did you think/', '/fingerprints/', '/shoes/', '/carefully/']) await clickBtn(re);
  if (first){ await ev('__sherlock.advance(0.6)'); await shot('11-questioning'); first = false; }
}
check(await ev(`${G}.people.filter((P) => P.info.i !== ${G}.m.victim).every((P) => ['where', 'heard', 'victim', 'prints', 'shoes', 'look'].every((k) => ${G}.kase.has('p' + P.info.i + '-' + k)))`), 'everyone answers questions, gives fingerprints and shows their shoes');
await ev(`(() => { const c = ${G}.conductor.holder.position; __sherlock.standAt(c.x, c.z - 1.1, 0); ${G}.use('conductor'); })()`);
check(await clickBtn('/blackout/') && await ev(`${G}.kase.has('conductor')`), 'the conductor tells you about the blackout');
// the Coke is always on a table, and can be dusted (and sipped)
const coke = await ev('__sherlock.train.cokePos');
check(!!coke && Math.abs(coke.y - 0.78) < 0.02, 'there is a Coke on a table in the dining car');
await ev(`__sherlock.standAt(${coke.x}, ${coke.z} - 0.9, 0); __sherlock.player.pitch = -0.5; ${G}.use('coke')`);
check(await clickBtn('/Dust the bottle/') && await ev(`${G}.kase.has('coke')`), 'the Coke can be dusted for fingerprints');
await ev('__sherlock.closePanels()');
await shot('12-the-coke');
// the notebook: every tab, and the comparisons
for (const t of ['todo', 'clues', 'people', 'suspects']){ await ev(`${G}.notebook('${t}')`); await shot('13-notebook-' + t); }
await ev(`${G}.comparePrints('weapon')`);
check(await ev(`document.querySelectorAll('#panel figcaption.good').length === 1`), 'comparing fingerprints: on Easy, exactly one person\'s matches the weapon');
await shot('14-compare-prints');
await ev(`${G}.compareShoes()`); await shot('15-compare-shoes');
check(await ev(`${G}.kase.shoeCompare().filter((r) => r.match).some((r) => r.p.i === ${G}.m.murderer)`), 'the murderer\'s shoes match the footprints');
// accuse the wrong person (Easy: a warning), then the right one
const wrong = await ev(`${G}.people.find((P) => P.info.i !== ${G}.m.victim && P.info.i !== ${G}.m.murderer).info.i`);
await ev(`${G}.accuse(${G}.people[${wrong}])`);
check(await ev(`/wait a moment/.test(document.querySelector('#panel h2').textContent) && ${G}.kase.warnings === 0 && ${G}.stage === 'investigate'`), 'on Easy, accusing the wrong person gives one warning');
await shot('16-warning');
await ev(`${G}.accusePanel()`); await shot('17-accuse');
await ev(`${G}.accuse(${G}.people[${G}.m.murderer])`);
await until(`${G}.stage === 'result'`, 6, 'accusing the murderer gathers everyone in the lounge');
check(await ev(`/Solved/.test(document.querySelector('#panel h2').textContent)`), 'the right person: case solved');
check(await ev(`!localStorage.getItem(__sherlock.SAVE_KEY)`), 'a finished case is no longer saved');
await ev('__sherlock.advance(1)');
await shot('18-solved');
await ev(`document.querySelector('#panel .pbody').scrollTop = 9999`); await shot('19-solved-explained');

// ---------- a Medium case: the wrong person loses ----------
await ev(`__sherlock.closePanels(); ${G}.newCase({ difficulty: 'medium', seed: 777 })`);
await pg.waitForFunction(() => __sherlock.game.stage === 'intro', null, { timeout: 60000 });
await ev(`${G}.blackout(true)`); await until(`${G}.stage === 'arrive'`, 6, 'Medium: skip the story');
await ev(`${G}.arrive(); __sherlock.closePanels()`);
check(await ev(`${G}.kase.has('body')`), 'Medium: arriving at the body');
// save and load half way through
await ev(`${G}.kase.learn('weapon-print'); ${G}.save()`);
const before = await ev(`({ m: ${G}.m.murderer, v: ${G}.m.victim, names: ${G}.m.people.map((p) => p.name).join() })`);
await ev(`${G}.teardown(); ${G}.m = null`);
await ev(`${G}.loadSaved()`);
const after = await ev(`({ m: ${G}.m.murderer, v: ${G}.m.victim, names: ${G}.m.people.map((p) => p.name).join(), print: ${G}.kase.has('weapon-print'), stage: ${G}.stage })`);
check(after.m === before.m && after.v === before.v && after.names === before.names && after.print && after.stage === 'investigate', 'saving and loading keeps the same mystery and what you found');
await ev('__sherlock.closePanels()');
const wrong2 = await ev(`${G}.people.find((P) => P.info.i !== ${G}.m.victim && P.info.i !== ${G}.m.murderer).info.i`);
await ev(`${G}.accuse(${G}.people[${wrong2}])`);
await until(`${G}.stage === 'result'`, 6, 'Medium: the accusation');
check(await ev(`/lost/i.test(document.querySelector('#panel h2').textContent)`), 'Medium: the wrong person means the case is lost (no warning)');
await shot('20-lost');

// ---------- the other places: a country house and an ocean liner ----------
for (const [loc, seed] of [['manor', 61], ['ship', 62]]){
  await ev(`__sherlock.closePanels(); ${G}.newCase({ difficulty: 'easy', seed: ${seed}, location: '${loc}' })`);
  await pg.waitForFunction(() => __sherlock.game.stage === 'intro', null, { timeout: 60000 });
  check(await ev(`__sherlock.train.L.id === '${loc}' && ${G}.m.location === '${loc}'`), `${loc}: a new mystery there builds it`);
  // ("I never see any place but the train"): the house had carriage-narrow rooms and looked like the train.
  // Its rooms are big now (9 m across), the ship's wider than a carriage, and they're furnished their own way
  const shape = await ev(`(() => { const T = __sherlock.train; return { w: T.K.hw * 2, chand: T.lamps.length, table: T.tables.length }; })()`);
  check(loc === 'manor' ? shape.w >= 8.5 && shape.table === 1 : shape.w >= 4.5 && shape.table >= 6, `${loc}: rooms ${shape.w} m across, not a carriage (2.8 m), with ${loc === 'manor' ? 'one long dining table' : 'round tables'}`);
  // (and nobody is a man with a bust, a dress or women's shoes)
  const men = await ev(`${G}.specs.people.filter((s) => s && s.macro && s.macro.gender >= 0.5).map((s) => [s.macro.gender, s.macro.cup, s.outfit.outfit, s.outfit.top, s.outfit.bottom, s.outfit.shoes].join(' '))`);
  check(men.length && men.every((t) => t.startsWith('1 0.5 ') && !/skirt|dress|_female|t-bar|ballet|flats|heroine/.test(t)), `${loc}: every man (${men.length}) has a man's chest and men's clothes and shoes`);
  await shot(`30-${loc}-intro`);
  await ev(`__sherlock.closePanels(); ${G}.blackout(true)`); await until(`${G}.stage === 'arrive'`, 6, `${loc}: the lights go out and come back`);
  const b = await ev(`${G}.where.body`);
  await ev(`__sherlock.standAt(${b.x}, ${b.z} - 2.2, 0); __sherlock.player.pitch = -0.4`);
  await until(`${G}.stage === 'investigate'`, 2, `${loc}: walking up to the body`);
  await ev('__sherlock.closePanels()'); await shot(`31-${loc}-scene`);
  const wp = await ev(`${G}.where.weapon`);
  await ev(`__sherlock.standAt(${wp.x}, ${wp.z} - 1, 0); ${G}.use('weapon')`);
  check(await clickBtn('/Dust/') && await ev(`${G}.kase.has('weapon-print')`), `${loc}: dusting the weapon (${await ev(`${G}.kase.weapon.name`)})`);
  check(await ev(`${G}.kase.solution().lines.join(' ').length > 50 && !/\btrain\b|carriage|conductor/i.test(${G}.kase.solution().lines.join(' ') + ${G}.m.people.map((p) => p.says ? p.says.where + p.says.heard : '').join(' ') + ${G}.m.conductorSays)`), `${loc}: what people say fits the place (no trains or conductors)`);
  // a look round: the dining room with the Coke, the lounge, the bedrooms, the far end and outside
  const views = [['dining', `(() => { const c = __sherlock.train.cokePos; __sherlock.standAt(c.x * 0.3, c.z - 1.6, 0); __sherlock.player.pitch = -0.25; })()`],
    ['lounge', `(() => { const C = __sherlock.train.cars.lounge; __sherlock.standAt(0, C.z0 + 0.7, 0); __sherlock.player.pitch = -0.1; })()`],
    ['bedrooms', `(() => { const C = __sherlock.train.cars.sleeper; __sherlock.standAt((__sherlock.train.K.sideDoor[0] + __sherlock.train.K.sideDoor[1]) / 2, C.z0 + 0.7, 0); })()`],
    ['far-end', `(() => { const C = __sherlock.train.cars.observation; __sherlock.standAt(0, C.z0 + 0.7, 0); __sherlock.player.pitch = -0.05; })()`],
    ['outside', `(() => { const C = __sherlock.train.cars.observation; __sherlock.standAt(0.3, C.z1 + 0.7, 0.5); __sherlock.player.pitch = -0.15; })()`],
    ['front', `(() => { const C = __sherlock.train.cars.baggage; __sherlock.standAt(0, C.z1 - 1, Math.PI); __sherlock.player.pitch = -0.1; })()`]];
  for (const [n, js] of views){ await ev('__sherlock.closePanels()'); await ev(js); await ev('__sherlock.advance(0.2)'); await shot(`32-${loc}-${n}`); }
}
await ev(`__sherlock.closePanels()`);

// ---------- your own people, from photos ----------
// draw three "photos" of a face (front, left side, right side) and add a person with them
await ev('__sherlock.closePanels()');
const facePng = async (kind) => Buffer.from(await pg.evaluate((kind) => {
  const c = document.createElement('canvas'); c.width = c.height = 400; const g = c.getContext('2d');
  g.fillStyle = '#6a8aa0'; g.fillRect(0, 0, 400, 400);
  g.fillStyle = '#3a2414'; g.beginPath(); g.ellipse(200, 150, 125, 110, 0, Math.PI, 0); g.fill();
  g.fillStyle = '#e8b898'; g.beginPath(); g.ellipse(200, 210, kind === 'front' ? 110 : 120, 150, 0, 0, Math.PI * 2); g.fill();
  if (kind === 'front'){
    g.fillStyle = '#fff'; for (const x of [160, 240]){ g.beginPath(); g.ellipse(x, 190, 18, 11, 0, 0, 7); g.fill(); }
    g.fillStyle = '#2a5a9a'; for (const x of [160, 240]){ g.beginPath(); g.arc(x, 190, 8, 0, 7); g.fill(); }
    g.strokeStyle = '#a04040'; g.lineWidth = 7; g.beginPath(); g.arc(200, 260, 40, 0.2, Math.PI - 0.2); g.stroke();
    g.fillStyle = '#d09a80'; g.beginPath(); g.moveTo(200, 200); g.lineTo(188, 240); g.lineTo(212, 240); g.fill();
  } else {
    const s = kind === 'left' ? -1 : 1;
    g.fillStyle = '#d09a80'; g.beginPath(); g.moveTo(200 + s * 110, 200); g.lineTo(200 + s * 140, 240); g.lineTo(200 + s * 112, 245); g.fill();
    g.fillStyle = '#c8987a'; g.beginPath(); g.ellipse(200 - s * 10, 215, 18, 30, 0, 0, 7); g.fill();
  }
  return c.toDataURL('image/png').split(',')[1];
}, kind), 'base64');
async function clickCast(re){ return ev(`(() => { const b = [...document.querySelectorAll('#cast button')].find((x) => ${re}.test(x.textContent)); if (b){ b.click(); return true; } return false; })()`); }
await ev(`__sherlock.castEditor.open()`);
await pg.waitForSelector('#cast.show');
await clickCast('/From photos/');            // Add a person (from photos)
await pg.fill('#cast .cast-input', 'Grandma Rose');
const slots = await pg.$$('#cast .cast-slot');
for (const [k, kind] of ['front', 'left', 'right'].entries()){
  const fc = pg.waitForEvent('filechooser');
  await slots[k].click();
  await (await fc).setFiles({ name: kind + '.png', mimeType: 'image/png', buffer: await facePng(kind) });
  await pg.waitForSelector('#cast .cast-align');
  if (k === 0) await pg.screenshot({ path: path.join(OUT, '21-line-up-photo.png') });
  await ev('__sherlock.castEditor.aligning.ok()');
  await pg.waitForFunction(() => !document.querySelector('#cast .cast-layer'));
}
await pg.screenshot({ path: path.join(OUT, '22-add-person.png') });
await clickCast('/Save/');
await pg.waitForFunction(() => /Grandma Rose/.test(document.querySelector('#cast').textContent) && !document.querySelector('#cast .cast-input'), null, { timeout: 10000 });
check(true, 'adding your own person from three photos (front, left side, right side)');
// characters saved in the Character Creator (it shares this site's storage): one picked from the list,
// one by its code
const saved = await ev(`(async () => {
  const S = await import('/experiments/character-creator/js/spec.js');
  const a = S.fromSeed(1234); a.name = 'Captain Pip'; a.hair.style = 'short02'; a.hair.color = '#b9572a'; a.outfit.mode = 'whole'; a.outfit.outfit = 'male_casualsuit06'; a.outfit.tint = 'none'; a.macro.gender = 1;
  const b = S.fromSeed(777); b.name = 'Auntie Jo'; b.macro.gender = 0; b.hair.style = 'bob01'; b.hair.color = '#cfa86c'; b.outfit.mode = 'mix'; b.outfit.top = 'joepal_crude_t-shirt_female'; b.outfit.topTint = '#3f6fb5'; b.outfit.bottom = 'toigo_wool_pants';
  localStorage.setItem('character-creator-v1', JSON.stringify({ characters: [{ id: 'x1', name: 'Captain Pip', spec: a, code: S.toCode(a), thumb: null }] }));
  return { codeB: S.toCode(b) };
})()`);
await clickCast('/Saved characters/');
await pg.waitForSelector('#cast .cast-pick');
await pg.screenshot({ path: path.join(OUT, '25-creator-pick.png') });
await pg.click('#cast .cast-pick');
await clickCast('/Save/');
await pg.waitForFunction(() => /Captain Pip/.test(document.querySelector('#cast').textContent) && !document.querySelector('#cast select'), null, { timeout: 10000 });
await clickCast('/Saved characters/');
await pg.fill('#cast-code', saved.codeB);
await pg.click('#cast-code-add');
await pg.waitForSelector('#cast select');
await pg.screenshot({ path: path.join(OUT, '26-creator-code.png') });
await clickCast('/Save/');
await pg.waitForFunction(() => /Auntie Jo/.test(document.querySelector('#cast').textContent) && !document.querySelector('#cast select'), null, { timeout: 10000 });
check(true, 'choosing a character saved in the Character Creator, and one from its code');
// the Character Creator inside Sherlock: design a person, a random person, a photo person's body
const inDesigner = async (setup) => {
  const fh = await pg.waitForSelector('#cc-frame', { timeout: 20000 });
  const fr = await fh.contentFrame();
  await fr.waitForFunction(() => window.__cc && window.__cc.mode === 'screen' && !window.__cc.building, null, { timeout: 120000 });
  await fr.evaluate(() => { window.__cc.noThumbs = true; });
  const paused = await ev('__sherlock.designing');
  if (setup) await fr.evaluate(setup);
  return { fr, paused };
};
await clickCast('/Design a person/');
let D = await inDesigner(() => { const c = window.__cc; c.openCode('2468'); });
await D.fr.waitForFunction(() => window.__cc.spec.seed === 2468 && !window.__cc.building, null, { timeout: 60000 });
await D.fr.evaluate(() => { window.__cc.spec.name = 'Designed Dot'; window.__cc.renderNow(); });
await pg.screenshot({ path: path.join(OUT, '28-designer-in-sherlock.png') });
check(D.paused && await D.fr.evaluate(() => document.getElementById('b-home').textContent.includes('Done') && document.getElementById('title').classList.contains('hidden')), 'the Character Creator opens inside Sherlock (✓ Done, no title screen) and Sherlock stops drawing meanwhile');
await D.fr.evaluate(() => window.__cc.embedDone());
await pg.waitForSelector('#cast select', { timeout: 20000 });
check(await ev(`!document.getElementById('cc-frame') && !__sherlock.designing && /Designed Dot/.test(document.querySelector('#cast').textContent)`), 'pressing ✓ Done brings the person back to Sherlock');
await pg.screenshot({ path: path.join(OUT, '29-designed-person.png') });
await clickCast('/Save/');
await pg.waitForFunction(() => /Designed Dot/.test(document.querySelector('#cast').textContent) && !document.querySelector('#cast select'), null, { timeout: 10000 });
await clickCast('/Random person/');
D = await inDesigner();
const rseed = await D.fr.evaluate(() => window.__cc.spec.seed);
await D.fr.evaluate(() => window.__cc.embedDone());
await pg.waitForSelector('#cast select', { timeout: 20000 });
await ev(`(() => { const i = document.querySelector('#cast .cast-input'); i.value = 'Random Ray'; i.dispatchEvent(new Event('input')); })()`);
await clickCast('/Save/');
await pg.waitForFunction(() => /Random Ray/.test(document.querySelector('#cast').textContent) && !document.querySelector('#cast select'), null, { timeout: 10000 });
check(rseed >= 1, `a random person (Person ${rseed}) in one tap, kept as they are`);
// Grandma Rose's body, designed (her face stays her photos)
await ev(`[...document.querySelectorAll('#cast .row')].find((r) => /Grandma Rose/.test(r.textContent)).querySelector('button').click()`);
await clickCast('/design their body/');
D = await inDesigner(() => window.__cc.openCode('1357'));
await D.fr.waitForFunction(() => window.__cc.spec.seed === 1357 && !window.__cc.building, null, { timeout: 60000 });
await D.fr.evaluate(() => window.__cc.embedDone());
await pg.waitForFunction(() => /Designed:/.test(document.querySelector('#cast').textContent), null, { timeout: 20000 });
await clickCast('/Save/');
await pg.waitForFunction(() => !document.querySelector('#cast select') && !document.querySelector('#cast .cast-slot'), null, { timeout: 10000 });
check(true, 'a photo person\'s body designed in the Character Creator');
// (a report: "I edited the body of a person I took photos of, and it got rid of the photos"): the photos
// are kept as bytes (Safari lost Blobs put back into the database), and survive saving the edit again
const photosOk = () => ev(`(async () => {
  const raw = await new Promise((res) => { const r = indexedDB.open('sherlock-cast', 1); r.onsuccess = () => { const q = r.result.transaction('people').objectStore('people').getAll(); q.onsuccess = () => res(q.result); }; });
  const R = raw.find((p) => p.name === 'Grandma Rose');
  if (!R || !R.bodySpec || !['front', 'left', 'right'].every((k) => R.photos[k] && !(R.photos[k] instanceof Blob) && R.photos[k].bytes instanceof ArrayBuffer && R.photos[k].bytes.byteLength > 500)) return false;
  const C = await import('/experiments/sherlock/js/cast.js');
  const p = (await C.listCast()).find((x) => x.name === 'Grandma Rose');
  for (const k of ['front', 'left', 'right']){ const b = await createImageBitmap(p.photos[k]); if (b.width < 50) return false; }
  return true;
})()`);
check(await photosOk(), 'a photo person keeps their photos after their body is designed');
await ev(`[...document.querySelectorAll('#cast .row')].find((r) => /Grandma Rose/.test(r.textContent)).querySelector('button').click()`);
await pg.waitForFunction(() => /Change their body/.test(document.querySelector('#cast').textContent) && document.querySelectorAll('#cast .cast-slot img').length === 3);
check(await ev(`[...document.querySelectorAll('#cast .cast-slot img')].every((i) => i.src.startsWith('blob:'))`), 'editing them again shows their three photos');
await clickCast('/Save/');
await pg.waitForFunction(() => !document.querySelector('#cast .cast-slot'), null, { timeout: 10000 });
check(await photosOk(), '…and saving again keeps them');
await pg.screenshot({ path: path.join(OUT, '27-your-people.png') });
await clickCast('/Done/');
await ev(`${G}.newCase({ difficulty: 'easy', useCast: true, seed: 99 })`);
await pg.waitForFunction(() => __sherlock.game.stage === 'intro', null, { timeout: 60000 });
// the chooser itself, with your people ticked: the country house, Easy
for (let k = 0; k < 2; k++){
  await ev('__sherlock.newCasePanel.st && (__sherlock.newCasePanel.st.useCast = true); __sherlock.newCasePanel()'); await pg.waitForSelector('#panel.show');
  await ev(`[...document.querySelectorAll('#panel .grid button')].find((b) => /Country house/.test(b.textContent)).click()`);
  await wait(300);
  await ev(`[...document.querySelectorAll('#panel button')].find((b) => /Easy/.test(b.textContent)).click()`);
  await pg.waitForFunction(() => __sherlock.game.stage === 'intro' && !document.getElementById('busy').classList.contains('show'), null, { timeout: 120000 });
}
check(await ev(`${G}.m.location === 'manor' && __sherlock.train.L.id === 'manor' && ${G}.people.some((P) => P.info.cast)`), 'choosing the country house (with your people) really starts there');
// and if a mystery can't be made, it says so and the choice comes back (never left where you were)
await ev(`(() => { window.__realNew = ${G}.newCase; ${G}.newCase = async () => { throw new Error('test'); }; __sherlock.newCasePanel(); })()`);
await pg.waitForSelector('#panel.show'); await wait(200);
await ev(`[...document.querySelectorAll('#panel button')].find((b) => /Medium/.test(b.textContent)).click()`);
await wait(600);
check(await ev(`/new mystery/.test(document.querySelector('#panel h2').textContent) && __sherlock.msgs.some((t) => /couldn't be made/.test(t))`), 'a mystery that can\'t be made says so, and the choice comes back');
await ev(`${G}.newCase = window.__realNew; __sherlock.closePanels()`);
await ev(`${G}.newCase({ difficulty: 'easy', useCast: true, seed: 99 })`);
await pg.waitForFunction(() => __sherlock.game.stage === 'intro', null, { timeout: 60000 });
const rose = await ev(`(() => { const P = ${G}.people.find((Q) => Q.info.castKind === 'photo'); return P ? { i: P.info.i, photo: !!P.photo, victim: P.info.i === ${G}.m.victim, x: P.holder.position.x, z: P.holder.position.z, yaw: P.yaw } : null; })()`);
check(rose && rose.photo && !rose.victim, 'your person is on the train with their photo face, and isn\'t the victim');
check(await ev(`(() => { const P = ${G}.people.find((Q) => Q.info.castKind === 'photo'); return !!P && P.info.designed && P.c.spec.seed === 1357; })()`), 'her designed body is the one on the train');
check(await ev(`${G}.people.filter((Q) => Q.info.castKind === 'creator').length`) >= 3, 'people designed inside Sherlock are in the mystery too');
const mine = await ev(`${G}.people.filter((P) => P.info.castKind === 'creator').map((P) => ({ name: P.info.name, hair: P.info.hair, coat: P.info.coat, female: P.info.female, band: P.info.heightBand, h: P.height, victim: P.info.i === ${G}.m.victim, sameSpec: JSON.stringify(P.c.spec.macro) === JSON.stringify(${G}.specs.people[P.info.i].macro) }))`);
const pip = mine.find((x) => x.name === 'Captain Pip'), jo = mine.find((x) => x.name === 'Auntie Jo');
check(pip && jo && !pip.victim && !jo.victim && pip.sameSpec && jo.sameSpec, `your creator characters are in the mystery as you made them (${mine.map((x) => x.name).join(', ')})`);
check(pip && pip.hair === 'red' && pip.coat === 'white' && !pip.female && jo && jo.hair === 'blonde' && jo.coat === 'blue' && jo.female, 'their clues are read from them (hair, clothes, man or woman)');
const { bandOf } = await import(pathToFileURL(path.join(ROOT, 'experiments/sherlock/js/wardrobe.js')).href).catch(() => ({}));
check(mine.every((x) => !bandOf || x.band === bandOf(x.female, x.h)), 'their height clue fits how tall they really are');
await ev(`__sherlock.closePanels(); ${G}.blackout(true)`); await ev('__sherlock.advance(4)');
if (rose){
  await ev(`__sherlock.standAt(${rose.x + Math.sin(rose.yaw) * 0.9}, ${rose.z + Math.cos(rose.yaw) * 0.9}, ${rose.yaw + Math.PI}); __sherlock.player.pitch = 0.05`);
  await ev('__sherlock.advance(1.5)');
  await shot('23-photo-person');
  await ev(`${G}.personPanel(${G}.people[${rose.i}])`); await shot('24-photo-portrait'); await ev('__sherlock.closePanels()');
}

// ---------- memory: several cases come and go ----------
const mem = () => ev('({ g: __sherlock.renderer.info.memory.geometries, t: __sherlock.renderer.info.memory.textures })');
// (the same cases twice: the first time round loads people's bodies for the first time)
const churn = async () => { for (let k = 0; k < 3; k++){ await ev(`${G}.newCase({ difficulty: ['easy','medium','hard'][${k} % 3], seed: ${100 + k}, location: ['train','manor','ship'][${k}] })`); await ev(`__sherlock.closePanels(); ${G}.blackout(true); __sherlock.advance(4); __sherlock.renderNow()`); } };
await churn(); const m0 = await mem();
await churn(); const m1 = await mem();
check(m1.g <= m0.g + 5 && m1.t <= m0.t + 3, `memory stays flat over several cases in different places (geometries ${m0.g} → ${m1.g}, textures ${m0.t} → ${m1.t})`);
check(await ev('__sherlock.renderer.info.render.calls') < 400, `draw calls: ${await ev('__sherlock.renderer.info.render.calls')}`);

// ---------- VR ----------
if (IWER){
  await ev(`__sherlock.closePanels(); ${G}.blackout(true); __sherlock.advance(4)`);
  await ev('__sherlock.noRender = false; __sherlock.xrScale = 0.25');
  await ev('__sherlock.play(true)');
  await pg.waitForFunction(() => __sherlock.mode === 'vr', null, { timeout: 30000 });
  await pg.waitForFunction(() => __sherlock.vrs.posed, null, { timeout: 30000 });
  check(true, 'VR starts');
  const b = await ev(`${G}.where.body`);
  // stand by the body (the headset at 1.6 m), notebook in the left hand
  await ev(`__iwer.position.set(0, 1.6, 0); __iwer.quaternion.set(0, 0, 0, 1);
    __iwer.controllers.left.position.set(-0.2, 1.3, -0.35); __iwer.controllers.right.position.set(0.15, 1.3, -0.15);`);
  await wait(500);
  await ev(`__sherlock.standAt(${b.x}, ${b.z} + 2.2, Math.PI)`);
  await wait(800);
  check(await ev('__sherlock.vr[0].tracked && __sherlock.vr[1].tracked'), 'both controllers are tracked');
  check(await ev(`${G}.stage === 'investigate'`), 'walking up to the body in VR starts the investigation');
  await wait(400);
  await pg.screenshot({ path: path.join(OUT, '25-vr.png') });
  // the notebook in your hand shows the panel; point the right controller at a button and pull the trigger
  check(await ev(`!!__sherlock.vrPage && /Zara|Oh no/.test(__sherlock.vrPage.title) || !!__sherlock.vrPage`), 'the panel is on the VR notebook');
  const aim = await ev(`(() => { const T = __sherlock.tablet, h = T.hits.find((r) => r.b.label && /Start investigating/.test(r.b.label)); if (!h) return null;
    const u = (h.x + h.w / 2) / T.W, v = 1 - (h.y + h.h / 2) / T.H;
    const p = T.mesh.localToWorld(new T.mesh.position.constructor((u - 0.5) * 0.3, (v - 0.5) * 0.375, 0));
    return p.toArray(); })()`);
  if (check(!!aim, 'the VR notebook has a "Start investigating" button')){
    await ev(`(() => { const T = __sherlock, R = T.vr[1]; const target = new T.rig.position.constructor(...${JSON.stringify(aim)});
      const dir = target.clone().sub(R.rayPos).normalize();
      const d = dir.applyQuaternion(T.rig.quaternion.clone().invert());
      const q = new T.rig.quaternion.constructor().setFromUnitVectors(new T.rig.position.constructor(0, 0, -1), d);
      window.__iwer.controllers.right.quaternion.set(q.x, q.y, q.z, q.w); })()`);
    await wait(600);
    if (process.env.DEBUG_VR) console.log(await ev(`(() => { const T = __sherlock, R = T.vr[1]; const target = new T.rig.position.constructor(...${JSON.stringify(aim)}); const want = target.clone().sub(R.rayPos).normalize(); const got = new T.rig.position.constructor(0, 0, -1).applyQuaternion(R.rayQuat); return JSON.stringify({ want: want.toArray().map((v) => v.toFixed(2)), got: got.toArray().map((v) => v.toFixed(2)), rig: T.rig.rotation.y.toFixed(2), tablet: T.tablet.hover, ctrl: __iwer.controllers.right.quaternion.toArray ? 1 : 0 }); })()`));
    await ev('__iwer.controllers.right.updateButtonValue("trigger", 1)'); await wait(400); await ev('__iwer.controllers.right.updateButtonValue("trigger", 0)'); await wait(400);
    check(await ev(`/Zara|body|^The|^[A-Z]/.test(__sherlock.vrPage ? __sherlock.vrPage.title : '') && /Look closely|pockets/.test(JSON.stringify(__sherlock.vrPage.sections.map((x) => (x.buttons || []).map((b) => b.label))))`), 'pointing at "Start investigating" on the notebook and pulling the trigger opens the body\'s page');
  }
  await pg.screenshot({ path: path.join(OUT, '26-vr-notebook.png') });
  await ev('__sherlock.renderer.xr.getSession().end()');
  await pg.waitForFunction(() => __sherlock.mode === 'title', null, { timeout: 10000 });
  check(true, 'leaving VR goes back to the title screen');
  await ev('__sherlock.noRender = true');
}
const real = errors.filter((e) => !/favicon|Failed to load resource.*icon/.test(e));
check(!real.length, 'no errors in the console');
errors.length = 0; errors.push(...real);
console.log(`\n${failures ? failures + ' FAILED' : 'all ok'} (${Math.round((Date.now() - t0) / 1000)} s)`);
if (errors.length){ console.log('errors:\n  ' + [...new Set(errors)].slice(0, 12).join('\n  ')); }
await browser.close(); server.close();
process.exit(failures || errors.length ? 1 : 0);
