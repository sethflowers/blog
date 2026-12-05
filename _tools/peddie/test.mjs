// Walks round Peddie in headless Chromium, checks it, and saves screenshots. Quick by default (well
// under a minute); --full adds the slower views (every dorm inside, the whole tour).
//
//   npm i --prefix _tools/vr-test iwer        (once; the VR part uses Meta's emulated Quest 3)
//   NODE_PATH=$(npm root -g) node _tools/peddie/test.mjs [outDir] [--full]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(HERE, '../..');
const args = process.argv.slice(2), FULL = args.includes('--full');
const OUT = path.resolve(args.find((a) => !a.startsWith('--')) || 'peddie-shots');
fs.mkdirSync(OUT, { recursive: true });
let IWER = null;
try { IWER = fs.readFileSync(require.resolve('iwer/build/iwer.min.js', { paths: [HERE, path.join(HERE, '../vr-test'), ...(process.env.NODE_PATH || '').split(':')] }), 'utf8'); }
catch (e) { console.log('(IWER not installed: skipping the VR part. npm i --prefix _tools/vr-test iwer)'); }

const TYPES = { '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.html': 'text/html' };
function page(name){
  const src = fs.readFileSync(path.join(ROOT, '_experiments', name + '.html'), 'utf8');
  const fm = src.match(/^---\n([\s\S]*?)\n---\n/);
  const version = (fm[1].match(/version:\s*"?([^"\n]+)"?/) || [])[1];
  return src.slice(fm[0].length).replace(/\{% endraw %\}\{\{ page\.version \}\}\{% raw %\}/g, version).replace(/\{% (end)?raw %\}/g, '');
}
const VERSION = (fs.readFileSync(path.join(ROOT, '_experiments/peddie.html'), 'utf8').match(/version:\s*"?([^"\n]+)"?/) || [])[1];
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
const BASE = `http://127.0.0.1:${server.address().port}/experiments/peddie/`;

let failures = 0;
const check = (ok, what) => { console.log((ok ? '  ok   ' : '  FAIL ') + what); if (!ok) failures++; return ok; };
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1024, height: 700 } });
if (IWER) await ctx.addInitScript({ content: IWER + `
;window.__iwer = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: false });
window.__iwer.installRuntime({ forceInstall: true });
` });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', (e) => errors.push(e.message + ' ' + (e.stack || '').split('\n').slice(1, 4).join(' ')));
pg.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const ev = (s) => pg.evaluate(s);
const wait = (ms) => pg.waitForTimeout(ms);
const shot = async (name) => { await ev('__peddie.renderNow()'); await pg.screenshot({ path: path.join(OUT, name + '.png'), timeout: 120000 }); };
const G = '__peddie';
// stand at (x, z) looking toward (tx, tz)
const stand = (x, z, tx, tz, pitch = 0) => ev(`(() => { const P = ${G}.player; P.pos.set(${x}, 0, ${z}); P.yaw = Math.atan2(-(${tx} - ${x}), -(${tz} - ${z})); P.pitch = ${pitch}; ${G}.advance(0.05); })()`);

console.log('Peddie ' + VERSION + (FULL ? ' (full)' : ''));
const t0 = Date.now();
await pg.goto(BASE);
await pg.waitForFunction('window.__peddie', null, { timeout: 120000 }).catch((e) => { console.log('the game did not start:', errors.join(' | ')); throw e; });
await ev('localStorage.clear()');
await ev(G + '.noRender = true');
console.log(`  (started in ${((Date.now() - t0) / 1000).toFixed(1)}s)`);
check((await pg.textContent('.build-version')).includes(VERSION), 'the title shows version ' + VERSION);
const info = await ev(`(() => { const r = ${G}.renderer; r.render(${G}.scene, ${G}.camera); return { calls: r.info.render.calls, tris: r.info.render.triangles, geos: r.info.memory.geometries, tex: r.info.memory.textures, places: ${G}.places.length, trees: ${G}.world.root.userData.treeCount }; })()`);
console.log('  ', JSON.stringify(info));
check(info.calls < 250, `draw calls stay low (${info.calls})`);
check(info.places > 30, `there are places to go (${info.places})`);
{ const { checkLoading } = await import('../loading-check.mjs'); await checkLoading({ browser, url: BASE, check, main: pg, game: G, shot: path.join(OUT, '00-loading.png') }); }
await shot('01-title');

// ---------- on screen ----------
await ev(`document.getElementById('b-new').click()`);
await wait(300);
check(await ev(G + '.mode') === 'screen', 'Play starts the walk on the screen');
check((await ev(G + '.panelTitle') || '').includes('Welcome'), 'a welcome says what to do');
await shot('02-welcome');
await ev(G + '.closePanel()');
await shot('03-start-south-main');
// walking
const p0 = await ev(G + '.player.pos.toArray()');
await ev(G + '.input = { x: 0, y: -1 }'); await ev(G + '.advance(2)'); await ev(G + '.input = null');
const p1 = await ev(G + '.player.pos.toArray()');
check(Math.hypot(p1[0] - p0[0], p1[2] - p0[2]) > 2.5, 'the stick walks you forward');
// walls stop you: walk at the side of Annenberg Hall for 10 s
const ah = await ev(`(() => { const p = ${G}.places.find((q) => q.name === 'Annenberg Hall'); let cx = 0, cz = 0; for (const q of p.poly){ cx += q[0]; cz += q[1]; } return [cx / p.poly.length, cz / p.poly.length]; })()`);
await stand(ah[0] - 40, ah[1], ah[0], ah[1]);
await ev(G + '.input = { x: 0, y: -1 }'); await ev(G + '.advance(14)'); await ev(G + '.input = null');
check(!(await ev(`${G}.buildingAt(${G}.player.pos.x, ${G}.player.pos.z) && ${G}.buildingAt(${G}.player.pos.x, ${G}.player.pos.z).name === 'Annenberg Hall'`)), 'you can\'t walk through the wall of Annenberg Hall');
// the places
for (const [name, file, back] of [['Ayer Memorial Chapel', '04-chapel', 34], ['Caspersen Campus Center', '07-dining', 30], ['Annenberg Hall', '10-annenberg', 40], ['Octagon House', '11-octagon', 22], ['Masters House', '12-masters', 40], ['Samuel Sloan House', '13-sloan', 20]]){
  await ev(`${G}.goTo(${G}.places.find((p) => p.name === '${name}'))`);
  const d = await ev(`(() => { const p = ${G}.places.find((q) => q.name === '${name}'); return [p.x, p.z, p.yaw]; })()`);
  // step back from the door to see the front
  await stand(d[0] + Math.sin(d[2]) * back, d[1] + Math.cos(d[2]) * back, d[0], d[1], 0.1);
  await shot(file);
}
// inside the chapel
await ev(`${G}.goTo(${G}.places.find((p) => p.name === 'Ayer Memorial Chapel'))`);
await ev(G + '.input = { x: 0, y: -1 }'); await ev(`${G}.advance(8, () => ${G}.here && ${G}.cellAt(${G}.player.pos.x, ${G}.player.pos.z) & 8)`); await ev(G + '.advance(3)'); await ev(G + '.input = null');
check(await ev(`!!(${G}.cellAt(${G}.player.pos.x, ${G}.player.pos.z) & 8)`), 'you can walk into the chapel through its door');
await ev(G + '.advance(1)');
await shot('05-chapel-inside');
await ev(G + '.input = { x: 0, y: -1 }'); await ev(G + '.advance(12)'); await ev(G + '.input = null');
await ev(`${G}.player.yaw += Math.PI`); await ev(G + '.advance(0.1)');
await shot('06-chapel-back');
// inside the dining hall
await ev(`${G}.goTo(${G}.places.find((p) => p.name === 'Caspersen Campus Center'))`);
await ev(G + '.input = { x: 0, y: -1 }'); await ev(`${G}.advance(8, () => ${G}.cellAt(${G}.player.pos.x, ${G}.player.pos.z) & 8)`); await ev(G + '.advance(2.5)'); await ev(G + '.input = null');
check(await ev(`!!(${G}.cellAt(${G}.player.pos.x, ${G}.player.pos.z) & 8)`), 'you can walk into the dining hall');
await shot('08-dining-inside');
// inside a dorm
const dorms = await ev(`${G}.places.filter((p) => p.kind === 'dorm').map((p) => p.name)`);
let intoDorm = 0;
for (const n of FULL ? dorms : ['Coleman Dormitory', 'Potter North Dormitory']){
  await ev(`${G}.goTo(${G}.places.find((p) => p.name === '${n}'))`);
  await ev(G + '.input = { x: 0, y: -1 }'); const ok = await ev(`${G}.advance(8, () => ${G}.cellAt(${G}.player.pos.x, ${G}.player.pos.z) & 8)`); await ev(G + '.advance(2)'); await ev(G + '.input = null');
  if (ok) intoDorm++; else console.log('     (could not walk into ' + n + ')');
  // look down the corridor
  await ev(`(() => { const p = ${G}.places.find((q) => q.name === '${n}'); let cx = 0, cz = 0; for (const q of p.poly){ cx += q[0]; cz += q[1]; } cx /= p.poly.length; cz /= p.poly.length; const P = ${G}.player; P.yaw = Math.atan2(-(cx - P.pos.x), -(cz - P.pos.z)); P.pitch = 0; ${G}.advance(1); })()`);
  await shot('09-dorm-' + n.split(' ')[0].toLowerCase() + (n.includes('North') ? '-n' : ''));
}
check(intoDorm >= (FULL ? dorms.length - 1 : 2), `you can walk into the dorms (${intoDorm})`);
// Coleman's door once opened into Trask, which is built onto its end: every door must lead outside
const badDoors = await ev(`${G}.places.filter((p) => p.poly && ${G}.buildingAt(p.x, p.z)).map((p) => p.name + ' → ' + ${G}.buildingAt(p.x, p.z).name)`);
check(!badDoors.length, 'no door opens into another building' + (badDoors.length ? ': ' + badDoors.join(', ') : ''));
// tap a building for its story
await ev(`${G}.goTo(${G}.places.find((p) => p.name === 'Longstreet Hall'))`);
await ev(`(() => { const p = ${G}.places.find((q) => q.name === 'Longstreet Hall'); let cx = 0, cz = 0; for (const q of p.poly){ cx += q[0]; cz += q[1]; } cx /= p.poly.length; cz /= p.poly.length; const P = ${G}.player; P.yaw = Math.atan2(-(cx - P.pos.x), -(cz - P.pos.z)); P.pitch = 0.1; ${G}.advance(0.05); })()`);
await ev(`${G}.tap(innerWidth / 2, innerHeight / 2)`);
check((await ev(G + '.panelTitle') || '').includes('Longstreet'), 'tapping a building tells you about it');
await shot('14-tap-longstreet');
await ev(G + '.closePanel()');
// places and map
await ev(G + '.placesPanel()'); check((await ev(G + '.panelTitle')) === 'Places', 'the Places list opens'); await shot('15-places');
await ev(G + '.closePanel()');
await ev(G + '.mapPanel()'); check((await ev(G + '.panelTitle')) === 'Map', 'the map opens'); await shot('16-map');
await ev(`document.querySelector('canvas.map').dispatchEvent(new MouseEvent('click', { clientX: document.querySelector('canvas.map').getBoundingClientRect().left + 10, clientY: document.querySelector('canvas.map').getBoundingClientRect().top + 10 }))`).catch(() => {});
// the corner of Etra Road and South Main
await stand(-262, 128, -230, 160, 0.05); await shot('17-etra-corner');
await stand(-262, 165, -235, 120, 0.05); await shot('17b-etra-corner-north');
await stand(-212, -80, -228, 10, 0.02); await shot('18-south-main');
await stand(-200, -140, -150, -300, 0.02); await shot('18b-south-main-north');
await stand(-120, 40, -95, 100, 0.05); await shot('19-quad');
await stand(-60, -470, -100, -380, 0.02); await shot('20-downtown');
// from above
await ev(`(() => { const C = ${G}.camera; ${G}.advance(0.05); C.position.set(-60, 160, 330); C.lookAt(-110, 0, 60); })()`);
await ev(`${G}.renderer.render(${G}.scene, ${G}.camera)`); await pg.screenshot({ path: path.join(OUT, '21-aerial.png') });

// the lie of the land (USGS lidar): the chapel stands on a rise, the ground falls toward 337 and the quad
{
  const [hc, h337, hq] = await ev(`[[-128, 128], [-205, 80], [-120, 60]].map(([x, z]) => ${G}.groundY(x, z))`);
  check(hc - h337 > 0.8 && hc - hq > 0.4, `the ground falls from the chapel toward 337 and the quad (${hc.toFixed(2)}, ${h337.toFixed(2)}, ${hq.toFixed(2)} m)`);
  await ev(`${G}.goTo({ x: -205, z: 92, yaw: 0, title: 'here' })`); await ev(`${G}.advance(0.6)`);
  const cy = await ev(`${G}.camera.position.y - ${G}.groundY(${G}.player.pos.x, ${G}.player.pos.z)`);
  check(Math.abs(cy - 1.6) < 0.2, `your eyes stay at eye height above the ground (${cy.toFixed(2)} m)`);
}

// ---------- VR ----------
if (IWER){
  await ev(G + '.startVR(true)');
  await pg.waitForFunction(G + '.mode === "vr"', null, { timeout: 30000 }).catch(() => {});
  check(await ev(G + '.mode') === 'vr', 'VR starts');
  await ev(`(() => { const d = window.__iwer; d.position.set(0, 1.6, 0); d.quaternion.set(0, 0, 0, 1);
    d.controllers.left.position.set(-0.15, 1.25, -0.35); d.controllers.right.position.set(0.15, 1.25, -0.35); })()`);
  await ev(G + '.noRender = false');
  await wait(2500);
  check(await ev(G + '.vr[0].tracked && ' + G + '.vr[1].tracked'), 'both controllers are tracked');
  check((await ev(G + '.panelTitle') || '').includes('Welcome'), 'the welcome shows in VR');
  check(await ev(`(() => { const m = ${G}.vrPanel.mesh, h = ${G}.head; return m.visible && Math.hypot(m.position.x - h[0], m.position.z - h[2]) < 1.5 && m.position.y > 0.8; })()`), 'the panel is in front of you');
  await pg.screenshot({ path: path.join(OUT, '30-vr-welcome.png') });
  await ev(`window.__iwer.controllers.right.updateButtonValue('b-button', 1)`); await wait(400); await ev(`window.__iwer.controllers.right.updateButtonValue('b-button', 0)`); await wait(300);
  check(!(await ev(G + '.vrPanel.open')), 'B closes the panel');
  const h0 = await ev(G + '.head');
  await ev(`window.__iwer.controllers.left.updateAxes('thumbstick', 0, -1)`); await wait(2500); await ev(`window.__iwer.controllers.left.updateAxes('thumbstick', 0, 0)`); await wait(300);
  const h1 = await ev(G + '.head');
  check(Math.hypot(h1[0] - h0[0], h1[2] - h0[2]) > 0.8, 'the left stick walks you in VR');
  // the play space's floor follows the ground under you: by the chapel and down by 337
  const vrFloor = async (x, z) => { await ev(`${G}.goTo({ x: ${x}, z: ${z}, yaw: 0, title: 'here' })`); await wait(1200); return ev(`(() => { const h = ${G}.head; return [${G}.rig.position.y, ${G}.groundY(h[0], h[2])]; })()`); };
  const fa = await vrFloor(-128, 128), fb = await vrFloor(-205, 92);
  check(Math.abs(fa[0] - fa[1]) < 0.15 && Math.abs(fb[0] - fb[1]) < 0.15 && fa[0] - fb[0] > 0.5, `in VR you stand on the ground: up by the chapel, lower toward 337 (${fa[0].toFixed(2)} m, ${fb[0].toFixed(2)} m)`);
  await ev(`window.__iwer.controllers.left.updateButtonValue('x-button', 1)`); await wait(400); await ev(`window.__iwer.controllers.left.updateButtonValue('x-button', 0)`); await wait(400);
  check((await ev(G + '.panelTitle')) === 'Places', 'X opens Places in VR');
  await pg.screenshot({ path: path.join(OUT, '31-vr-places.png') });
  await ev(G + '.closePanel()');
  await ev(G + '.noRender = true');
}

// the year: 1982 by default (Memorial Hall, Mills Gym, the old dining hall, no Swig Arts Center),
// and Today from the menu (which reloads the page)
const names = () => ev(`${G}.places.map((p) => p.title)`);
let t1982 = await names();
check(t1982.includes('Memorial Hall') && t1982.includes('Mills Memorial Gymnasium') && !t1982.includes('Swig Arts Center') && !t1982.includes('Annenberg Science Center'), 'in 1982 it is Memorial Hall and Mills Gym, and the arts and science centers aren\'t built yet');
// no houses between the Etra Road corner house and 337 South Main in the 1980s (the user remembers)
const gap = () => ev(`[[-225, 109], [-220, 87]].map(([x, z]) => ${G}.cellAt(x, z) & 1)`);
check((await gap()).every((v) => !v), 'in 1982 no houses stand between the Etra Road corner house and 337 South Main');
// 337 (probably Stults House): a driveway up the right side, a parking bay off it behind the house, a garage at the back
const drive = await ev(`[[-215, 72], [-205.5, 69], [-197, 76.5]].map(([x, z]) => ${G}.cellAt(x, z) & 3)`);
check(drive[0] === 2 && drive[1] === 2 && drive[2] === 1, 'in 1982, 337 has its driveway, parking bay and garage');
await ev(`localStorage.setItem('peddie-settings', JSON.stringify({ ...${G}.settings, year: 2026 }))`);
await pg.reload(); await pg.waitForFunction('window.__peddie && window.__peddie.places.length > 30', null, { timeout: 120000 });
const tNow = await names();
check((await gap()).every((v) => v), 'Today those two houses are there, as on the current map');
check(tNow.includes('Annenberg Hall') && tNow.includes('Swig Arts Center') && tNow.includes('Annenberg Science Center') && !tNow.includes('Memorial Hall'), 'Today has Annenberg Hall, Swig and the science center');
await ev(`localStorage.setItem('peddie-settings', JSON.stringify({ ...${G}.settings, year: 1982 }))`);

const errs = errors.filter((e) => !/WebGL|GPU stall|swiftshader/i.test(e));
check(errs.length === 0, 'no errors' + (errs.length ? ': ' + errs.slice(0, 5).join(' | ') : ''));
console.log(`${failures ? failures + ' FAILED' : 'all passed'} in ${((Date.now() - t0) / 1000).toFixed(0)}s; screenshots in ${OUT}`);
await browser.close(); server.close();
process.exit(failures ? 1 : 0);
