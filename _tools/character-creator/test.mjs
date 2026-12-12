// Tests Character Creator in headless Chromium and saves screenshots. Quick (about a minute).
//
//   npm i --prefix _tools/vr-test iwer        (once; the VR part uses Meta's emulated Quest 3)
//   NODE_PATH=$(npm root -g) node _tools/character-creator/test.mjs [outDir] [--full]
//
// Serves the repo the way Jekyll would publish it (front matter stripped, version filled in). Checks:
// the loading screen; the title and version; the designer opens with a person on the turntable; the
// sliders really reshape them (age, weight, the nose...); each tab's controls; hair, clothes and shoes
// change; the four drawing styles and the cartoon dial; undo and redo; saving, naming, the gallery,
// opening and deleting; character codes and seed numbers make exactly the same person again; an old
// save is upgraded; memory stays flat over random people; no console errors; and in VR: the board
// appears beside the person once the headset is posed, the trigger picks a tab and drags a slider,
// B hides the board. --full adds a contact sheet of every preset and more random people.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(HERE, '../..');
const OUT = path.resolve(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'character-creator-shots');
const FULL = process.argv.includes('--full');
fs.mkdirSync(OUT, { recursive: true });
let IWER = null;
try { IWER = fs.readFileSync(require.resolve('iwer/build/iwer.min.js', { paths: [HERE, path.join(HERE, '../vr-test'), ...(process.env.NODE_PATH || '').split(':')] }), 'utf8'); }
catch (e) { console.log('(IWER not installed: skipping the VR part. npm i --prefix _tools/vr-test iwer)'); }

const TYPES = { '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.html': 'text/html', '.webp': 'image/webp', '.bin': 'application/octet-stream' };
function page(name){
  const src = fs.readFileSync(path.join(ROOT, '_experiments', name + '.html'), 'utf8');
  const fm = src.match(/^---\n([\s\S]*?)\n---\n/);
  const version = (fm[1].match(/version:\s*"?([^"\n]+)"?/) || [])[1];
  return src.slice(fm[0].length).replace(/\{% endraw %\}\{\{ page\.version \}\}\{% raw %\}/g, version).replace(/\{% (end)?raw %\}/g, '');
}
const VERSION = (fs.readFileSync(path.join(ROOT, '_experiments/character-creator.html'), 'utf8').match(/version:\s*"?([^"\n]+)"?/) || [])[1];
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
const BASE = `http://127.0.0.1:${server.address().port}/experiments/character-creator/`;
// Person 1234 as versions 1.0 to 1.3 made them (checked against a checkout of 1.3 with its own data)
// (1.8: a random man is exactly a man now, with an ordinary chest, so Person 1234 changed once, on purpose)
const PIN_1234 = -368304246;

let failures = 0;
const T0 = Date.now();
const check = (ok, what) => { console.log((ok ? '  ok   ' : '  FAIL ') + what + (process.env.TIMING ? `  [${Math.round((Date.now() - T0) / 1000)} s]` : '')); if (!ok) failures++; return ok; };
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 } });
if (IWER) await ctx.addInitScript({ content: IWER + `
;window.__iwer = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: false });
window.__iwer.installRuntime({ forceInstall: true });
` });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', (e) => errors.push(e.message + ' ' + (e.stack || '').split('\n').slice(1, 4).join(' ')));
pg.on('console', (m) => { if (m.type() === 'error' && !/GL Driver|GPU stall/.test(m.text())) errors.push(m.text()); });
const ev = (s, a) => pg.evaluate(s, a);
const wait = (ms) => pg.waitForTimeout(ms);
const shot = async (name) => { await ev('__cc.renderNow()'); await pg.screenshot({ path: path.join(OUT, name + '.png'), timeout: 120000 }); };
const settle = () => ev('__cc.settle()');

console.log('Character Creator ' + VERSION);
await pg.goto(BASE);
await pg.waitForFunction('window.__cc', null, { timeout: 180000 }).catch((e) => { console.log('the designer did not start:', errors.join(' | ')); throw e; });
await ev('__cc.noThumbs = true');
await ev('localStorage.clear()');
await wait(300);
check((await pg.textContent('.build-version')).includes(VERSION), 'title shows version ' + VERSION);
check(await ev(`getComputedStyle(document.getElementById('loading')).display === 'none' || document.getElementById('loading').classList.contains('done')`), 'the loading screen has gone');
if (!process.env.SKIP_LOADING){ const { checkLoading } = await import('../loading-check.mjs'); await checkLoading({ browser, url: BASE, check, main: pg, game: '__cc', shot: path.join(OUT, '00-loading.png') }); }
await shot('01-title');

// ---------- the designer ----------
await ev('__cc.startScreen()');
await wait(300);
check(await ev('__cc.mode') === 'screen', 'Open the designer shows the designer');
check(await ev(`document.querySelectorAll('#tabs button').length`) >= 12, 'a tab for each part of the person');
const H0 = await ev('__cc.character.height()');
check(H0 > 1.5 && H0 < 1.95, `an adult-sized person on the turntable (${(H0 * 100).toFixed(0)} cm)`);
check(await ev('__cc.character.human.body.geometry.index.count') > 30000, 'the body is a detailed mesh');
await shot('02-designer');

// sliders reshape the person
const P = (expr) => ev(`(() => { const p = __cc.character.human.pos; return ${expr}; })()`);
const tip = 'p[__tipI * 3 + 2]';
await ev(`window.__tipI = (() => { const p = __cc.character.human.pos, rv = __cc.data.base.bodyRV; let b = rv[0]; for (const i of rv) if (p[i * 3 + 1] > 0.6 && p[i * 3 + 2] > p[b * 3 + 2]) b = i; return b; })()`);
const z0 = await P(tip);
await ev(`__cc.setValue('mods.nose-trans-backward|forward', 1)`); await settle();
const z1 = await P(tip);
check(z1 > z0 + 0.002, `the nose slider moves the nose forward (${((z1 - z0) * 1000).toFixed(1)} mm)`);
await ev(`__cc.undo()`); await settle();
check(Math.abs((await P(tip)) - z0) < 1e-4, 'undo puts it back');
await ev(`__cc.redo()`); await settle();
check(Math.abs((await P(tip)) - z1) < 1e-4, 'redo does it again');
await ev(`__cc.setValue('macro.height', 1)`); await settle();
const H1 = await ev('__cc.character.height()');
check(H1 > H0 + 0.08, `height makes them taller (${(H0 * 100).toFixed(0)} → ${(H1 * 100).toFixed(0)} cm)`);
await ev(`__cc.setValue('macro.age', 80)`); await settle();
check(await ev(`__cc.character.looks.mats.get('skin').map.image.src.includes('old_')`), 'an 80-year-old gets an older skin');
await ev(`__cc.setValue('macro.age', 25)`); await ev(`__cc.setValue('macro.height', 0.5)`); await settle();

// every tab draws its controls
let bad = [];
for (const c of await ev('[...document.querySelectorAll("#tabs button")].map((b) => b.dataset.cat)')){
  await ev(`__cc.showCat('${c}')`);
  const n = await ev(`document.querySelectorAll('#side-body .ctl, #side-body .grp').length`);
  if (!n) bad.push(c);
}
check(!bad.length, 'every tab has controls' + (bad.length ? ': empty ' + bad.join(', ') : ''));
await ev(`__cc.showCat('face')`); await wait(200);
await shot('03-face-tab');

// parts and clothes (on a woman: a man is never offered women's clothes)
await ev(`__cc.setValue('macro.gender', 0)`);
await ev(`__cc.setValue('hair.style', 'long01')`); await ev(`__cc.setValue('outfit.outfit', 'female_casualsuit01')`); await ev(`__cc.setValue('outfit.shoes', 'none')`); await settle();
const worn = await ev('[...__cc.character.human.worn]');
check(worn.includes('long01') && worn.includes('female_casualsuit01') && !worn.some((w) => w.startsWith('shoes')), 'hair, outfit and bare feet change what is worn');
const vis = await ev(`[...__cc.character.human.parts.values()].filter((p) => p.mesh.visible).map((p) => p.def.id)`);
check(!vis.includes('short02') && !vis.includes('shoes04'), 'what was taken off is hidden');

// every part fits without stretched triangles (weights packed into too small a range once flung
// vertices of a dozen hair styles and beards into long strips)
{
  const r = await ev(`(async () => { const M = await import('/experiments/character-creator/js/mh.js'); const H = __cc.character.human, p = H.pos; const bad = [];
    for (const d of __cc.data.parts){ await M.loadPart(d); const n = d.refs.length / 3, out = new Float32Array(n * 3), sc = [1, 1, 1];
      ['x', 'y', 'z'].forEach((ax, k) => { const s = d.scale[ax]; if (s) sc[k] = Math.abs(p[s[0] * 3 + k] - p[s[1] * 3 + k]) / s[2]; });
      for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) out[i * 3 + k] = d.w[i * 3] * p[d.refs[i * 3] * 3 + k] + d.w[i * 3 + 1] * p[d.refs[i * 3 + 1] * 3 + k] + d.w[i * 3 + 2] * p[d.refs[i * 3 + 2] * 3 + k] + d.off[i * 3 + k] * 0.1 * sc[k];
      let maxE = 0; const I = d.index;
      for (let t = 0; t < I.length; t += 3) for (let k = 0; k < 3; k++){ const a = I[t + k] * 3, b = I[t + (k + 1) % 3] * 3; maxE = Math.max(maxE, Math.hypot(out[a] - out[b], out[a + 1] - out[b + 1], out[a + 2] - out[b + 2])); }
      if (maxE > 0.35) bad.push(d.id + ' ' + maxE.toFixed(2) + ' m'); }
    return { n: __cc.data.parts.length, bad }; })()`);
  check(r.bad.length === 0, `all ${r.n} parts fit without stretched triangles` + (r.bad.length ? ': ' + r.bad.join(', ') : ''));
}
// spikes and mohawks (made here), mixing and matching, glasses, hats over hair
await ev(`__cc.setValue('hair.style', 'spiky')`); await settle();
let w = await ev('[...__cc.character.human.worn]');
check(w.includes('spiky') && w.includes('short04'), 'spiky hair (with a buzz cut under it)');
await ev(`__cc.setValue('hair.style', 'mohawk')`); await settle();
w = await ev('[...__cc.character.human.worn]');
check(w.includes('mohawk') && !w.includes('short04') && !w.includes('spiky'), 'a mohawk, with shaved sides');
// facial hair: a beard, coloured like the hair unless chosen
await ev(`__cc.setValue('hair.color', '#5c3a1f'); __cc.setValue('beard.style', 'rehmanpolanski_beard_viking')`); await settle();
w = await ev('[...__cc.character.human.worn]');
const beardSame = await ev(`(() => { const H = __cc.character.human, b = H.parts.get('rehmanpolanski_beard_viking'), h = H.parts.get(__cc.spec.hair.style);
  // (each material's colour is the chosen colour over its own texture's average brightness)
  const cb = b.mesh.material.color.clone().multiplyScalar(b.def.gray), ch = h.mesh.material.color.clone().multiplyScalar(h.def.gray);
  return __cc.spec.beard.color === 'auto' && Math.abs(cb.r - ch.r) + Math.abs(cb.g - ch.g) + Math.abs(cb.b - ch.b) < 0.01; })()`);
check(w.includes("rehmanpolanski_beard_viking") && beardSame, "a beard, the colour of the hair");
check((await ev(`__cc.CONTROL['beard.style'].options.length`)) >= 6, `beards and moustaches (${await ev(`__cc.CONTROL['beard.style'].options.length - 1`)})`);
await ev(`__cc.frameFor('face'); __cc.studio.frame('face', __cc.character, true)`); await shot('03c-beard');
await ev(`__cc.setValue('beard.style', 'none')`); await settle();
await ev(`__cc.showCat('saved')`);
check(await ev(`document.getElementById('side-body').textContent.includes('Elvaerwyn (CC-BY)')`), 'the Saved tab credits the CC-BY authors');
await ev(`__cc.setValue('outfit.mode', 'mix'); __cc.setValue('outfit.top', 'namuhekam_male_polo_shirt'); __cc.setValue('outfit.bottom', 'toigo_long_full_skirt'); __cc.setValue('outfit.glasses', 'spamrakuen_tbm_glasses_frames_01')`); await settle();
w = await ev('[...__cc.character.human.worn]');
check(w.includes('namuhekam_male_polo_shirt') && w.includes('toigo_long_full_skirt') && w.includes('spamrakuen_tbm_glasses_frames_01') && !w.includes('female_casualsuit01'), 'mix and match a top and bottoms, and glasses');
check(await ev(`!!document.querySelector('#side-body') && (__cc.showCat('clothes'), [...document.querySelectorAll('#side-body .lab b')].some((b) => b.textContent === 'Top'))`), 'the Clothes tab shows Top and Bottoms when mixing');
// (a report: "we should never see a guy with a chest or a skirt"): man or woman is two buttons, and a
// man gets a man's chest and is never offered, or left wearing, a skirt, a dress or women's shoes
{
  await ev(`__cc.showCat('body')`);
  const r = await ev(`(() => {
    const labels = () => [...document.querySelectorAll('#side-body .lab b')].map((b) => b.textContent);
    const btn = (t) => [...document.querySelectorAll('#side-body button')].find((b) => b.textContent.includes(t));
    const out = { buttons: !!btn('Man') && !!btn('Woman'), womanBust: false, manBust: true };
    btn('Woman').click(); out.womanBust = labels().includes('Bust');
    __cc.setValue('macro.cup', 1); __cc.setValue('outfit.mode', 'mix'); __cc.setValue('outfit.bottom', 'toigo_tiered_skirt');
    btn('Man').click(); out.manBust = labels().includes('Bust');
    const S = __cc.spec; out.gender = S.macro.gender; out.cup = S.macro.cup; out.bottom = S.outfit.bottom;
    __cc.showCat('clothes');
    out.offered = [...document.querySelectorAll('#side-body button')].map((b) => b.textContent);
    return out;
  })()`);
  check(r.buttons && r.gender === 1 && r.cup === 0.5 && r.womanBust && !r.manBust, 'Man or woman is two buttons; a man has an ordinary chest and no Bust slider');
  check(!/skirt/.test(r.bottom) && !r.offered.some((t) => /skirt|dress|gown|Ballet|T-bar|Fitted/i.test(t)), 'a man\'s skirt comes off, and no skirts, dresses or women\'s shoes are offered to him');
  const rand = await ev(`(() => { let bad = []; for (let k = 1; k <= 3000; k++){ const s = __cc.fromSeed(k); const m = s.macro.gender; if (m !== 0 && m !== 1) bad.push(k + ' in between'); if (m === 1 && (s.macro.cup !== 0.5 || /^(female_|toigo_female)|dress|skirt|_female$|t-bar|heroine|flats|mj_cloth/.test([s.outfit.outfit, s.outfit.top, s.outfit.bottom, s.outfit.shoes].join(' ')))) bad.push(k); } for (const p of __cc.PRESETS()){ const m = p.macro.gender; if (m !== 0 && m !== 1) bad.push(p.name); } return bad; })()`);
  check(!rand.length, '3000 random people and every preset: each is a man or a woman, and no man has a bust or women\'s clothes' + (rand.length ? ': ' + rand.slice(0, 5).join(', ') : ''));
  const oldSpec = await ev(`(() => { const s = __cc.fromSeed(77); s.macro.gender = 0.62; s.macro.cup = 0.9; s.outfit.mode = 'mix'; s.outfit.bottom = 'toigo_tiered_skirt'; const u = __cc.upgrade(s); return [u.macro.gender, u.macro.cup, u.outfit.bottom]; })()`);
  check(oldSpec[0] === 1 && oldSpec[1] === 0.5 && !/skirt/.test(oldSpec[2]), 'an older save of an in-between man with a bust and a skirt opens as a man in trousers');
  await ev(`__cc.setValue('macro.gender', 0)`);
}
await ev(`__cc.setValue('hair.style', 'long01'); __cc.setValue('outfit.hat', 'joepal_xmas_cap')`); await settle();
const hat = await ev(`(() => { const H = __cc.character.human; const top = (id) => { const p = H.parts.get(id).geo.attributes.position.array; let m = -1e9; for (let i = 1; i < p.length; i += 3) m = Math.max(m, p[i]); return m; }; return { hair: top('long01'), hat: top('joepal_xmas_cap') }; })()`);
check(hat.hair < hat.hat, `hair is pressed down under a hat (hair top ${hat.hair.toFixed(3)} < hat top ${hat.hat.toFixed(3)})`);
await ev(`__cc.frameFor('head'); __cc.studio.frame('head', __cc.character, true)`); await shot('03b-hat-glasses');
await ev(`__cc.setValue('outfit.hat', 'none'); __cc.setValue('outfit.mode', 'whole'); __cc.setValue('outfit.glasses', 'none')`); await settle();

// the four styles and the cartoon dial
for (const r of ['soft', 'toon', 'clay', 'real']){
  await ev(`__cc.setValue('style.render', '${r}')`); await settle();
  const t = await ev(`__cc.character.human.body.material.type`);
  check({ real: /Physical/, soft: /Physical/, toon: /Toon/, clay: /Standard/ }[r].test(t), `drawn ${r}: ${t}`);
  if (r !== 'real'){ await ev(`__cc.frameFor('body')`); await shot('04-style-' + r); }
}
await ev(`__cc.setValue('style.cartoon', 1)`); await settle();
check(await ev(`__cc.character.human.headScale`) > 1.3, 'the cartoon dial makes the head bigger');
await ev(`__cc.setValue('style.cartoon', 0)`); await settle();

// codes and seed numbers make exactly the same person
const same = await ev(`(() => {
  const C = __cc; const s = C.fromSeed(4242); s.nose = s.nose; s.mods['nose-hump-decr|incr'] = 0.5; s.hair.color = '#123456'; s.name = 'Zoë';
  const code = C.toCode(s), back = C.fromCode(code), seed = C.fromCode('4242'), seed2 = C.fromSeed(4242);
  return { code, ok: JSON.stringify(back) === JSON.stringify(s), seedOk: JSON.stringify(seed) === JSON.stringify(seed2), len: code.length };
})()`);
check(same.ok, `a character code gives exactly the same person (${same.code})`);
check(same.seedOk, 'a seed number gives the same person every time');
check(same.len < 40, `a tweaked random person has a short code (${same.len} characters)`);
// seed numbers handed out before must keep giving the same person (adding hair styles, sliders or
// presets must not change them): Person 1234 as version 1.1 made them
const pin = await ev(`(() => { const S = __cc.fromSeed(1234); const s = JSON.stringify([S.macro, S.mods, S.expr, S.skin, S.hair, S.eyes, S.brows, S.lashes, S.outfit.outfit, S.outfit.shoes, S.outfit.hat, S.style]); let h = 0; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return h; })()`);
console.log('    (Person 1234 fingerprint ' + pin + ')');
check(pin === PIN_1234, `Person 1234 is still the same person (${pin})`);
// a code made by version 1.0 still opens the same person
const old = await ev(`(() => { const s = __cc.fromCode('CC2-_QAQkoAX_xI0VoBjlv5ab8Or'), b = __cc.fromSeed(4242);
  return { ok: s.name === 'Zoë' && s.hair.color === '#123456' && s.mods['nose-hump-decr|incr'] === 0.5 && JSON.stringify(s.macro) === JSON.stringify(b.macro) && s.outfit.outfit === b.outfit.outfit && s.outfit.mode === 'whole' }; })()`);
check(old.ok, 'a code made by version 1.0 still opens the same person');
check(await ev(`__cc.CONTROL['hair.style'].options.length`) >= 52, `lots of hair styles (${await ev(`__cc.CONTROL['hair.style'].options.length - 1`)})`);
// nothing a child shouldn't see: no genital or nipple sliders shown, and no such shapes in the data
const adult = await ev(`(() => { const shown = __cc.CONTROLS.filter((c) => !c.hidden && /^mods[.](bulge|nipple)|genit|penis|testic/i.test(c.key) || !c.hidden && /genital|nipple/i.test(c.label)).map((c) => c.key);
  const data = [...__cc.data.targets.keys()].filter((n) => /^mod[/](bulge|nipple)|genit|penis|testic/i.test(n)); return shown.concat(data); })()`);
check(adult.length === 0, 'no genital or nipple sliders, and no such shapes in the data' + (adult.length ? ': ' + adult.join(', ') : ''));
check(await ev(`__cc.CONTROL['hair.style'].options.length`) >= 24, `more hair styles (${await ev(`__cc.CONTROL['hair.style'].options.length - 1`)})`);
const presetsOk = await ev(`__cc.PRESETS().every((p) => JSON.stringify(__cc.fromCode(__cc.toCode(p))) === JSON.stringify(p))`);
check(presetsOk, 'every preset survives its code');

// QR codes: the Saved tab shows one of a link with the code; it scans back to the same link; and
// opening the link starts the designer with exactly that person
{
  await ev(`__cc.replaceSpec(__cc.fromSeed(31337)); __cc.spec.mods['nose-hump-decr|incr'] = 0.4; __cc.spec.name = 'QR Kid'; __cc.showCat('saved')`); await settle();
  const q = await ev(`(async () => {
    const img = document.querySelector('#side-body img.qr'); if (!img) return { shown: false };
    await img.decode();
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    await import('/experiments/character-creator/lib/jsQR.js');
    const r = self.jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
    return { shown: true, text: r && r.data, want: __cc.linkFor(__cc.toCode(__cc.spec)), spec: JSON.stringify(__cc.spec) };
  })()`);
  check(q.shown && q.text === q.want, `the Saved tab's QR code scans back to the character's link (${q.text})`);
  await shot('05b-qr');
  const p2 = await ctx.newPage();
  await p2.goto(q.want);
  await p2.waitForFunction('window.__cc && window.__cc.mode === "screen"', null, { timeout: 180000 }).catch(() => {});
  const got = await p2.evaluate('window.__cc ? JSON.stringify(__cc.spec) : null');
  const a = JSON.parse(q.spec), b = got && JSON.parse(got); if (b){ delete a.presetOf; delete b.presetOf; }
  check(b && JSON.stringify(a) === JSON.stringify(b) && !(await p2.evaluate('location.hash')), 'opening the QR code\'s link starts the designer with exactly that person');
  await p2.close();
}

// saving, the gallery, opening, deleting
await ev(`__cc.openCode('CC2-')`); await settle();
await ev(`__cc.spec.name = 'Test Person'; __cc.saveCurrent()`); await settle();
check(await ev(`__cc.save.characters.length === 1 && __cc.save.characters[0].name === 'Test Person' && __cc.save.characters[0].thumb.startsWith('data:image/jpeg')`), 'Save keeps the person with a name and a portrait');
check(await ev(`JSON.parse(localStorage.getItem('character-creator-v1')).characters.length === 1`), 'saved in this browser');
await ev(`__cc.showCat('saved')`); await wait(200);
check(await ev(`document.querySelectorAll('#side-body .pc').length === 1`), 'the gallery shows them');
await shot('05-saved');
await ev(`__cc.randomPerson()`); await settle();
await ev(`__cc.openSaved(__cc.save.characters[0])`); await settle();
check(await ev(`__cc.spec.name === 'Test Person'`), 'opening them brings them back');
// an old save (version 1, with missing and unknown fields) is upgraded, not lost
const up = await ev(`(() => { const s = { v: 1, name: 'Old', macro: { gender: 1 }, nonsense: 5, hair: { style: 'gone-style' } }; localStorage.setItem('cc-old', JSON.stringify(s));
  const u = __cc.fromCode(__cc.toCode(Object.assign({}, __cc.spec, s))); return { name: u.name, ok: u.v === 2 && u.hair.style !== 'gone-style' }; })()`);
check(up.ok, 'an old or broken save is upgraded with sensible values');

// memory stays flat over many random people
await ev('__cc.noRender = true');
const mem0 = await ev('({ g: __cc.studio.renderer.info.memory.geometries, t: __cc.studio.renderer.info.memory.textures })');
for (let i = 0; i < (FULL ? 30 : 10); i++){ await ev('__cc.randomPerson()'); await settle(); await ev('__cc.renderNow()'); }
const mem1 = await ev('({ g: __cc.studio.renderer.info.memory.geometries, t: __cc.studio.renderer.info.memory.textures })');
await ev('__cc.randomPerson()'); await settle(); await ev('__cc.renderNow()');
for (let i = 0; i < 5; i++){ await ev('__cc.randomPerson()'); await settle(); await ev('__cc.renderNow()'); }
const mem2 = await ev('({ g: __cc.studio.renderer.info.memory.geometries, t: __cc.studio.renderer.info.memory.textures })');
check(mem2.g <= mem1.g + 2 && mem2.g < 200, `geometries stay flat over random people (${mem0.g} → ${mem1.g} → ${mem2.g})`);
check(mem2.t < 140, `textures stay bounded (${mem0.t} → ${mem1.t} → ${mem2.t})`);
const calls = await ev('(__cc.renderNow(), __cc.studio.renderer.info.render.calls)');
check(calls < 120, `draw calls (${calls})`);
await ev('__cc.noRender = false');

// a few people up close
await ev(`__cc.replaceSpec(__cc.PRESETS()[2])`); await settle(); await ev(`__cc.frameFor('face'); __cc.studio.frame('face', __cc.character, true)`);
await shot('06-face-front');
await ev(`__cc.studio.turntable.rotation.y = 0.7`); await shot('07-face-side');
await ev(`__cc.studio.turntable.rotation.y = 0; __cc.replaceSpec(__cc.PRESETS()[1])`); await settle(); await ev(`__cc.studio.frame('face', __cc.character, true)`);
await shot('08-face-ava');
await ev(`__cc.studio.frame('body', __cc.character, true)`); await shot('09-body-ava');
if (FULL){
  for (const [i, p] of (await ev('__cc.PRESETS().map((p) => p.name)')).entries()){
    await ev(`__cc.replaceSpec(__cc.PRESETS()[${i}])`); await settle(); await ev(`__cc.studio.frame('head', __cc.character, true)`);
    await shot(`20-preset-${String(i).padStart(2, '0')}-${p.replace(/\W+/g, '')}`);
  }
}

// ---------- on a phone ----------
// the person must fit the space the panels leave; the sheet tucks away; swiping the panel up and down
// doesn't move a slider, dragging sideways does; the title fits a phone held sideways
{
  const inFree = () => ev(`(() => {
    const C = __cc, S = C.studio; C.renderNow();
    const f = S.free, cam = S.camera, W = innerWidth, H = innerHeight;
    const pt = (v) => { const p = v.clone().project(cam); return { x: (p.x + 1) / 2 * W, y: (1 - p.y) / 2 * H }; };
    C.character.root.updateMatrixWorld(true);
    const head = C.character.bones.head.getWorldPosition(new cam.position.constructor()); head.y += 0.12;
    const feet = C.character.bones['foot.L'].getWorldPosition(new cam.position.constructor()); feet.y = 0;
    const a = pt(head), b = pt(feet);
    const ok = (q) => q.x >= f.x - 2 && q.x <= f.x + f.w + 2 && q.y >= f.y - 2 && q.y <= f.y + f.h + 2;
    return { ok: ok(a) && ok(b), a, b, f, span: (b.y - a.y) / f.h };
  })()`);
  await ev(`__cc.replaceSpec(__cc.PRESETS()[0])`); await settle();
  await pg.setViewportSize({ width: 390, height: 844 }); await wait(600);
  await ev(`__cc.showCat('body'); __cc.frameFor('body'); __cc.studio.frame('body', __cc.character, true)`); await wait(400);
  check(await ev(`document.body.classList.contains('portrait') && document.body.classList.contains('small')`), 'a phone held upright gets the phone layout');
  const side = await ev(`(() => { const r = document.getElementById('side').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: r.height }; })()`);
  check(side.bottom > 780 && side.h > 300 && side.h < 520, `the panel is a sheet along the bottom (${Math.round(side.h)} px tall)`);
  let fr = await inFree();
  check(fr.ok && fr.span > 0.6, `the whole person fits above the sheet (${Math.round(fr.span * 100)}% of the free height)` + (fr.ok ? "" : " " + JSON.stringify(fr)));
  await shot('11-phone-upright');
  await ev(`document.getElementById('b-sheet').click()`); await wait(700); await ev('__cc.advance(1)');
  const tucked = await ev(`document.getElementById('side').getBoundingClientRect().height`);
  fr = await inFree();
  check(tucked < 90 && fr.ok && fr.f.h > 550, `▾ tucks the sheet away and the person gets the room (sheet ${Math.round(tucked)} px, free ${Math.round(fr.f.h)} px)`);
  await shot('12-phone-tucked');
  await ev(`document.querySelector('#tabs button[data-cat="nose"]').click()`); await wait(700);
  check(await ev(`document.getElementById('side').getBoundingClientRect().height`) > 300, 'choosing a tab brings the sheet back');
  // a vertical swipe starting on a slider leaves it alone; a sideways drag moves it
  const sw = await ev(`(() => {
    const rg = document.querySelector('#side-body .rng'), b = rg.getBoundingClientRect(), key = 'mods.nose-trans-down|up';
    const before = JSON.stringify(__cc.spec.mods);
    const fire = (type, x, y) => rg.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
    const x0 = b.left + b.width / 2, y0 = b.top + b.height / 2;
    fire('pointerdown', x0, y0); fire('pointermove', x0 + 2, y0 + 20); fire('pointermove', x0 + 3, y0 + 60); fire('pointercancel', x0 + 3, y0 + 60);
    const afterSwipe = JSON.stringify(__cc.spec.mods);
    fire('pointerdown', x0, y0); fire('pointermove', x0 + 12, y0 + 1); fire('pointermove', b.right - 2, y0 + 2); fire('pointerup', b.right - 2, y0 + 2);
    return { swipeKept: afterSwipe === before, dragged: JSON.stringify(__cc.spec.mods) !== before };
  })()`);
  check(sw.swipeKept, 'swiping the panel up and down over a slider leaves it alone');
  check(sw.dragged, 'dragging a slider sideways moves it');
  await ev(`__cc.undo()`); await settle();
  // sideways
  await pg.setViewportSize({ width: 844, height: 390 }); await wait(700);
  await ev(`__cc.showCat('face'); __cc.frameFor('body'); __cc.studio.frame('body', __cc.character, true)`); await wait(300);
  check(await ev(`!document.body.classList.contains('portrait') && document.body.classList.contains('small')`), 'a phone held sideways gets the small layout');
  fr = await inFree();
  check(fr.ok, 'the whole person fits between the tabs and the panel');
  const topH = await ev(`document.getElementById('top').getBoundingClientRect().height`);
  check(topH < 48, `the top bar is slim on a phone (${Math.round(topH)} px)`);
  await shot('13-phone-sideways');
  await ev('__cc.toTitle()'); await wait(300);
  const t = await ev(`(() => { const h = document.querySelector('#title h1').getBoundingClientRect(), b = document.getElementById('b-play').getBoundingClientRect(); return { h: h.top, b: b.bottom }; })()`);
  check(t.h >= 0 && t.b <= 390, `the title fits a phone held sideways (heading at ${Math.round(t.h)} px, button ends at ${Math.round(t.b)} px)`);
  await shot('14-phone-title');
  await pg.setViewportSize({ width: 1180, height: 820 }); await wait(500);
}

// ---------- real touches on a phone ----------
// (Chromium's own touch pipeline, through DevTools: synthetic pointer events missed that a phone took
// over a slider drag after its first move, so the slider only jumped to where you touched)
{
  const tctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const tp = await tctx.newPage();
  tp.on('pageerror', (e) => errors.push(e.message));
  await tp.goto(BASE);
  await tp.waitForFunction('window.__cc', null, { timeout: 180000 });
  await tp.evaluate('__cc.noThumbs = true; __cc.startScreen(); __cc.showCat("body")');
  await tp.waitForTimeout(600);
  const cdp = await tctx.newCDPSession(tp);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const r = await tp.evaluate(`(() => { const e = document.querySelectorAll('#side-body .rng')[1];   /* (age, height: man or woman is buttons since 1.8) */ const b = e.getBoundingClientRect(); return { x: b.left, y: b.top + b.height / 2, w: b.width }; })()`);
  await tp.evaluate('__cc.spec.macro.height = 0.5');
  const val = () => tp.evaluate('__cc.spec.macro.height');
  await touch('touchStart', r.x + r.w * 0.2, r.y);
  let mid = 0;
  for (let i = 1; i <= 12; i++){ await touch('touchMove', r.x + r.w * (0.2 + 0.65 * i / 12), r.y + i * 0.6); await tp.waitForTimeout(25); if (i === 6) mid = await val(); }
  await touch('touchEnd'); await tp.waitForTimeout(200);
  const end = await val();
  check(mid > 0.4 && mid < 0.65 && end > 0.8, `a finger drags a slider all the way (${mid.toFixed(2)} half way, ${end.toFixed(2)} at the end)`);
  const sc = () => tp.evaluate('document.getElementById("side-body").scrollTop');
  const s0 = await sc();
  await touch('touchStart', r.x + r.w * 0.5, r.y);
  for (let i = 1; i <= 10; i++){ await touch('touchMove', r.x + r.w * 0.5 + 1, r.y - i * 15); await tp.waitForTimeout(25); }
  await touch('touchEnd'); await tp.waitForTimeout(300);
  check((await sc()) > s0 + 80 && Math.abs((await val()) - end) < 1e-6, 'a finger swiping up over a slider scrolls the panel and leaves the slider alone');
  await tctx.close();
}

// ---------- VR ----------
if (IWER){
  await ev('__cc.toTitle()');
  await ev(`document.getElementById('b-vr').click()`);
  await pg.waitForFunction('__cc.mode === "vr"', null, { timeout: 30000 }).catch(() => {});
  check(await ev('__cc.mode') === 'vr', 'Design in VR starts a VR session');
  await pg.waitForFunction('__cc.vr.posed', null, { timeout: 60000 }).catch(() => {});
  check(await ev('__cc.vr.posed && __cc.board.mesh.visible'), 'the board appears once the headset has a pose');
  const bp = await ev(`(() => { const b = __cc.board.mesh.position, h = __cc.vr.head; return { d: Math.hypot(b.x - h.x, b.z - h.z), dy: b.y - h.y }; })()`);
  check(bp.d > 0.5 && bp.d < 1.4 && Math.abs(bp.dy) < 0.4, `the board is in front of you at a comfortable height (${bp.d.toFixed(2)} m)`);
  // point the right controller at the 'Body' tab and pull the trigger
  const aim = async (u, v) => ev(`(() => {
    const B = __cc.board, m = B.mesh; m.updateMatrixWorld(true);
    const p = new m.position.constructor((${u} - 0.5) * 0.72, (0.5 - ${v}) * 0.9, 0).applyMatrix4(m.matrixWorld);
    const dev = window.__iwer, c = dev.controllers.right;
    const from = p.clone().add(new m.position.constructor(0, 0, 0.45).applyQuaternion(m.quaternion));
    // where the controller sits in the play space (the rig may have moved)
    const rig = __cc.studio.rig; rig.updateMatrixWorld(true);
    const inv = rig.matrixWorld.clone().invert();
    const lf = from.clone().applyMatrix4(inv), lp = p.clone().applyMatrix4(inv);
    c.position.set(lf.x, lf.y, lf.z);
    const dir = lp.clone().sub(lf).normalize();
    const q = new (__cc.studio.camera.quaternion.constructor)().setFromUnitVectors(new m.position.constructor(0, 0, -1), dir);
    c.quaternion.set(q.x, q.y, q.z, q.w);
  })()`);
  const tabV = (i) => (18 + 88 * i + 41) / 1280;
  await aim(76 / 1024, tabV(2));
  await wait(400);
  await ev(`window.__iwer.controllers.right.updateButtonValue('trigger', 1)`); await wait(400);
  await ev(`window.__iwer.controllers.right.updateButtonValue('trigger', 0)`); await wait(300);
  check(await ev('__cc.cat') === 'body', `the trigger picks a tab on the board (${await ev('__cc.cat')})`);
  // drag the first slider (Female ↔ Male) from the left end to the right
  const hitY = await ev(`(() => { const h = __cc.board.hits.find((h) => h.target.slider); return h ? (h.y + h.h / 2) / 1280 : 0; })()`);
  const g0 = await ev('__cc.spec.macro.gender');
  await aim((150 + 6 + 30) / 1024, hitY); await wait(300);
  await ev(`window.__iwer.controllers.right.updateButtonValue('trigger', 1)`); await wait(300);
  const g0b = await ev('__cc.spec.macro.gender');
  await aim((1024 - 60) / 1024, hitY); await wait(400);
  await ev(`window.__iwer.controllers.right.updateButtonValue('trigger', 0)`); await wait(400);
  const g1 = await ev('__cc.spec.macro.gender');
  check(g1 > g0b + 0.4, `holding the trigger drags a slider (gender ${g0b.toFixed(2)} → ${g1.toFixed(2)})`);
  await ev('__cc.settle()');
  await pg.screenshot({ path: path.join(OUT, '10-vr.png') });
  await ev(`window.__iwer.controllers.right.updateButtonValue('b-button', 1)`); await wait(300);
  await ev(`window.__iwer.controllers.right.updateButtonValue('b-button', 0)`); await wait(300);
  check(await ev('!__cc.board.mesh.visible'), 'B hides the board');
  await ev('__cc.vr.end()'); await wait(500);
  check(await ev('__cc.mode') === 'title', 'leaving VR goes back to the title');
}

// inside a game (?embed=1, as embed.js opens it): straight into the designer, ✓ Done, the standalone
// designer's work in progress left alone
{
  const before = await ev(`JSON.stringify(JSON.parse(localStorage.getItem('character-creator-v1') || '{}').current || null)`);
  const ep = await ctx.newPage();
  ep.on('pageerror', (e) => errors.push('embed: ' + e.message));
  await ep.goto(BASE + '?embed=1');
  await ep.waitForFunction(() => window.__cc && window.__cc.EMBED, null, { timeout: 120000 });
  await ep.evaluate(() => { window.__cc.noThumbs = true; window.postMessage({ type: 'cc-open', code: '1234', note: 'Make someone' }, location.origin); });
  await ep.waitForFunction(() => window.__cc.mode === 'screen' && window.__cc.spec.seed === 1234 && !window.__cc.building, null, { timeout: 120000 });
  const ok = await ep.evaluate(() => document.getElementById('title').classList.contains('hidden') && /Done/.test(document.getElementById('b-home').textContent) && !!document.getElementById('b-cancel'));
  const got = await ep.evaluate(() => new Promise((res) => { addEventListener('message', (e) => { if (e.data && e.data.type === 'cc-done') res(e.data); }); window.__cc.embedDone(); }));
  const after = await ep.evaluate(`JSON.stringify(JSON.parse(localStorage.getItem('character-creator-v1') || '{}').current || null)`);
  check(ok && got.spec && got.spec.seed === 1234 && got.code && got.thumb && after === before, 'inside a game: straight into the designer with ✓ Done, which hands the person back (with a picture), leaving the designer\'s own work alone');
  await ep.close();
}

check(errors.length === 0, 'no errors in the console' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
console.log(`${failures ? failures + ' FAILED' : 'all passed'} in ${Math.round((Date.now() - T0) / 1000)} s; screenshots in ${OUT}`);
await browser.close(); server.close();
process.exit(failures ? 1 : 0);
