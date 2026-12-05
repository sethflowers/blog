// Renders Peddie's app icons from the game itself (Ayer Memorial Chapel's steeple against the sky) in
// headless Chromium and saves them into experiments/peddie/.
//   NODE_PATH=$(npm root -g) node _tools/peddie/icons.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(HERE, '../..'), OUT = path.join(ROOT, 'experiments/peddie');
function page(name){
  const src = fs.readFileSync(path.join(ROOT, '_experiments', name + '.html'), 'utf8');
  const fm = src.match(/^---\n([\s\S]*?)\n---\n/), version = (fm[1].match(/version:\s*"?([^"\n]+)"?/) || [])[1];
  return src.slice(fm[0].length).replace(/\{% endraw %\}\{\{ page\.version \}\}\{% raw %\}/g, version).replace(/\{% (end)?raw %\}/g, '');
}
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]), m = url.match(/^\/experiments\/([^/]+)\/(index\.html)?$/);
  try { if (m){ res.writeHead(200, { 'content-type': 'text/html' }); return res.end(page(m[1])); } const body = fs.readFileSync(path.join(ROOT, url)); res.writeHead(200, { 'content-type': url.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); res.end(body); }
  catch (e) { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(0, r));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await (await browser.newContext({ viewport: { width: 512, height: 512 }, serviceWorkers: 'block' })).newPage();
await pg.goto(`http://127.0.0.1:${server.address().port}/experiments/peddie/`);
await pg.waitForFunction('window.__peddie', null, { timeout: 60000 });
await pg.evaluate(`(() => { const G = __peddie; G.noRender = true; G.startPlay(true); G.closePanel(); document.getElementById('hud').style.display = 'none';
  const p = G.places.find((q) => q.name === 'Ayer Memorial Chapel');
  G.player.pos.set(p.x + Math.sin(p.yaw) * 30, 0, p.z + Math.cos(p.yaw) * 30); G.advance(0.05);
  const C = G.camera; C.fov = 50; C.aspect = 1; C.updateProjectionMatrix();
  C.position.set(p.x + Math.sin(p.yaw) * 30, 4, p.z + Math.cos(p.yaw) * 30); C.lookAt(p.x, 13, p.z); C.updateMatrixWorld(); G.renderNow(); })()`);
const shot = path.join(OUT, 'icon-512.png');
await pg.screenshot({ path: shot });
for (const [name, size] of [['icon-192.png', 192], ['apple-touch-icon.png', 180]]){
  const data = await pg.evaluate(async ([b64, S]) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = c.height = S; c.getContext('2d').drawImage(img, 0, 0, S, S);
    return c.toDataURL('image/png').split(',')[1];
  }, [fs.readFileSync(shot).toString('base64'), size]);
  fs.writeFileSync(path.join(OUT, name), Buffer.from(data, 'base64'));
}
console.log('wrote icon-512.png, icon-192.png, apple-touch-icon.png');
await browser.close(); server.close();
