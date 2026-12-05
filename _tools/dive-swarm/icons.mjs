// Renders Dive Swarm's icons from the game's own sprites (window.__swarm.icon).
//   NODE_PATH=$(npm root -g) node _tools/dive-swarm/icons.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { serve, ROOT } from './serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const { server, origin } = await serve();
const browser = await chromium.launch();
const pg = await (await browser.newContext({ serviceWorkers: 'block' })).newPage();
await pg.goto(origin + '/experiments/dive-swarm/');
await pg.waitForFunction(() => window.__swarm);
for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]){
  const url = await pg.evaluate((s) => window.__swarm.icon(s), size);
  fs.writeFileSync(path.join(ROOT, 'experiments/dive-swarm', name), Buffer.from(url.split(',')[1], 'base64'));
  console.log('wrote', name);
}
await browser.close(); server.close();
