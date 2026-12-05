// Every texture is drawn on a canvas when the game starts (nothing to download), once, and cached by
// name: walls (brick with windows, clapboard, stone), roofs, the ground (grass, asphalt, paths), and
// interiors (plaster, wood floors, carpet, stained glass). Kept at 512 px or less.
import * as THREE from 'three';
import { rng, fbm } from './util.js';

let anisotropy = 4;
export function setAnisotropy(a){ anisotropy = a; }
const cache = new Map(), mats = new Map();

function canvas(w, h = w){ const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function noiseFill(g, w, h, base, vary, scale = 0.05, seed = 1){
  const img = g.getImageData(0, 0, w, h), d = img.data, r = rng(seed);
  const [R, G, B] = base;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++){
    const n = fbm(x * scale, y * scale, 4, seed, [w * scale, h * scale]) - 0.5 + (r() - 0.5) * 0.25;
    const i = (y * w + x) * 4;
    d[i] = R + n * vary; d[i + 1] = G + n * vary; d[i + 2] = B + n * vary; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}
const rgb = (c) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const css = (c) => '#' + c.toString(16).padStart(6, '0');

// a window: frame, panes (sky reflection by day), a white or dark sash grid
function window_(g, x, y, w, h, { frame = '#f4f0e6', glass = '#3a4c5c', mullions = 2, rows = 3, arch = false, shutters = null, sill = '#e8e2d4' } = {}){
  if (shutters){ g.fillStyle = shutters; g.fillRect(x - w * 0.42, y, w * 0.36, h); g.fillRect(x + w * 1.06, y, w * 0.36, h); }
  g.fillStyle = frame;
  if (arch){ g.beginPath(); g.moveTo(x - 3, y + h + 3); g.lineTo(x - 3, y + w / 2); g.arc(x + w / 2, y + w / 2, w / 2 + 3, Math.PI, 0); g.lineTo(x + w + 3, y + h + 3); g.closePath(); g.fill(); }
  else g.fillRect(x - 3, y - 3, w + 6, h + 6);
  const grd = g.createLinearGradient(x, y, x + w, y + h);
  grd.addColorStop(0, glass); grd.addColorStop(0.5, '#6a8298'); grd.addColorStop(1, glass);
  g.fillStyle = grd;
  if (arch){ g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y + w / 2); g.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0); g.lineTo(x + w, y + h); g.closePath(); g.fill(); }
  else g.fillRect(x, y, w, h);
  g.strokeStyle = frame; g.lineWidth = Math.max(2, w * 0.05);
  for (let i = 1; i < mullions; i++){ g.beginPath(); g.moveTo(x + w * i / mullions, y + (arch ? w * 0.2 : 0)); g.lineTo(x + w * i / mullions, y + h); g.stroke(); }
  for (let j = 1; j < rows; j++){ g.beginPath(); g.moveTo(x, y + h * j / rows); g.lineTo(x + w, y + h * j / rows); g.stroke(); }
  g.fillStyle = sill; g.fillRect(x - 6, y + h + 2, w + 12, 6);
}

function brickBase(g, W, H, col, mortar, seed, bw = 32, bh = 11){
  g.fillStyle = mortar; g.fillRect(0, 0, W, H);
  const r = rng(seed), [R, G, B] = rgb(col);
  for (let row = 0, y = 0; y < H; row++, y += bh){
    for (let x = row % 2 ? -bw / 2 : 0; x < W; x += bw){
      const k = 0.82 + r() * 0.3;
      g.fillStyle = `rgb(${R * k | 0},${G * k | 0},${B * k | 0})`;
      g.fillRect(x + 1, y + 1, bw - 2, bh - 2);
    }
  }
}

const MAKERS = {
  // the ground
  grass(){ const [c, g] = canvas(256); noiseFill(g, 256, 256, [92, 128, 58], 70, 0.04, 3);
    const r = rng(4); for (let i = 0; i < 2600; i++){ g.fillStyle = r() < 0.5 ? 'rgba(140,170,80,0.35)' : 'rgba(50,80,30,0.3)'; g.fillRect(r() * 256, r() * 256, 1, 2 + r() * 3); } return c; },
  wood_floor_ground(){ const [c, g] = canvas(256); noiseFill(g, 256, 256, [78, 92, 50], 60, 0.05, 9);
    const r = rng(10); for (let i = 0; i < 900; i++){ g.fillStyle = `rgba(${90 + r() * 50 | 0},${60 + r() * 30 | 0},30,0.5)`; g.fillRect(r() * 256, r() * 256, 2 + r() * 4, 1 + r() * 2); } return c; },
  asphalt(){ const [c, g] = canvas(256); noiseFill(g, 256, 256, [74, 74, 76], 40, 0.2, 5); return c; },
  path(){ const [c, g] = canvas(256); noiseFill(g, 256, 256, [178, 172, 160], 30, 0.15, 6);
    g.strokeStyle = 'rgba(90,85,75,0.5)'; g.lineWidth = 2; for (let i = 0; i <= 256; i += 64){ g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(256, i); g.stroke(); } return c; },
  brickpath(){ const [c, g] = canvas(256); brickBase(g, 256, 256, 0x9a4a36, '#7a6a5a', 7, 32, 16); return c; },
  pitch(){ const [c, g] = canvas(256); noiseFill(g, 256, 256, [80, 140, 60], 30, 0.04, 8);
    for (let i = 0; i < 256; i += 64){ g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(i, 0, 32, 256); } return c; },
  track(){ const [c, g] = canvas(128); noiseFill(g, 128, 128, [168, 72, 54], 30, 0.3, 11); return c; },
  water(){ const [c, g] = canvas(256); noiseFill(g, 256, 256, [52, 88, 98], 40, 0.03, 12);
    const r = rng(13); for (let i = 0; i < 300; i++){ g.fillStyle = 'rgba(200,220,230,0.18)'; g.fillRect(r() * 256, r() * 256, 6 + r() * 14, 1); } return c; },
  // walls. Each texture is one bay (u) by one storey (v): the builder sets the UVs in bays and storeys
  brick_windows(){ const [c, g] = canvas(256); brickBase(g, 256, 256, 0x9c4430, '#c8b8a4', 21);
    window_(g, 78, 46, 100, 150, { mullions: 2, rows: 4 }); g.fillStyle = '#d8d0c0'; g.fillRect(70, 30, 116, 12); return c; },
  // the chapel: one tall round-arched window per bay, the full height of the wall
  brick_arched(){ const [c, g] = canvas(256); brickBase(g, 256, 256, 0x9c4430, '#c8b8a4', 25, 32, 7);
    window_(g, 92, 46, 72, 176, { arch: true, mullions: 2, rows: 6 }); g.fillStyle = '#e8e0d0'; g.fillRect(84, 228, 88, 8); return c; },
  brick_plain(){ const [c, g] = canvas(256); brickBase(g, 256, 256, 0x9c4430, '#c8b8a4', 22); return c; },
  brick_dark(){ const [c, g] = canvas(256); brickBase(g, 256, 256, 0x7c3426, '#b0a090', 23);
    window_(g, 80, 50, 96, 140, { mullions: 2, rows: 3, frame: '#f4f0e6' }); g.fillStyle = '#e8e0d0'; g.fillRect(74, 34, 108, 12); return c; },
  brick_tan(){ const [c, g] = canvas(256); brickBase(g, 256, 256, 0xb89870, '#d8ccb8', 24);
    window_(g, 70, 60, 116, 120, { mullions: 3, rows: 2, frame: '#3a3a3a' }); return c; },
  stone_windows(){ const [c, g] = canvas(256); noiseFill(g, 256, 256, [150, 142, 128], 50, 0.08, 31);
    g.strokeStyle = 'rgba(70,64,56,0.55)'; g.lineWidth = 2; const r = rng(32);
    for (let y = 0; y < 256; y += 28){ g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); for (let x = r() * 40; x < 256; x += 30 + r() * 40){ g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 28); g.stroke(); } }
    window_(g, 84, 40, 88, 170, { arch: true, mullions: 2, rows: 4, frame: '#d8d0c0' }); return c; },
  clapboard_white(){ return siding(0xf2efe6, 0x2a3a2a); },
  clapboard_cream(){ return siding(0xece0bc, 0x3a2a1a); },
  clapboard_yellow(){ return siding(0xe8cf86, 0x2a3a4a); },
  clapboard_grey(){ return siding(0xb8bcc0, 0x1a2a3a); },
  clapboard_blue(){ return siding(0x9ab0c4, 0xf0f0f0); },
  clapboard_green(){ return siding(0xa8b894, 0x2a2a2a); },
  shopfront(){ const [c, g] = canvas(256); brickBase(g, 256, 256, 0x8c4a38, '#b8a894', 41);
    window_(g, 40, 70, 176, 150, { mullions: 3, rows: 1, frame: '#2a2a2a', glass: '#2a3440' }); g.fillStyle = '#2a4a3a'; g.fillRect(30, 30, 196, 30); return c; },
  panel(){ const [c, g] = canvas(256); noiseFill(g, 256, 256, [196, 184, 162], 20, 0.05, 42);
    g.strokeStyle = 'rgba(0,0,0,0.12)'; for (let x = 0; x < 256; x += 64){ g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke(); }
    g.fillStyle = '#4a5866'; g.fillRect(0, 200, 256, 26); return c; },
  // roofs (one texture per 4 m)
  slate(){ const [c, g] = canvas(256); g.fillStyle = '#3e434a'; g.fillRect(0, 0, 256, 256); const r = rng(51);
    for (let y = 0; y < 256; y += 16) for (let x = (y / 16) % 2 ? -12 : 0; x < 256; x += 24){ const k = 0.8 + r() * 0.35; g.fillStyle = `rgb(${62 * k | 0},${67 * k | 0},${76 * k | 0})`; g.fillRect(x + 1, y + 1, 22, 14); } return c; },
  shingle(){ const [c, g] = canvas(256); g.fillStyle = '#4a3c34'; g.fillRect(0, 0, 256, 256); const r = rng(52);
    for (let y = 0; y < 256; y += 12) for (let x = (y / 12) % 2 ? -10 : 0; x < 256; x += 20){ const k = 0.75 + r() * 0.4; g.fillStyle = `rgb(${74 * k | 0},${62 * k | 0},${56 * k | 0})`; g.fillRect(x + 1, y + 1, 18, 11); } return c; },
  flatroof(){ const [c, g] = canvas(128); noiseFill(g, 128, 128, [120, 118, 112], 30, 0.2, 53); return c; },
  copper(){ const [c, g] = canvas(128); noiseFill(g, 128, 128, [96, 150, 130], 40, 0.1, 54); return c; },
  // inside
  plaster_windows(){ const [c, g] = canvas(256); noiseFill(g, 256, 256, [232, 226, 212], 12, 0.05, 61);
    g.fillStyle = '#f4f0e8'; g.fillRect(74, 42, 108, 158); const grd = g.createLinearGradient(0, 46, 0, 196); grd.addColorStop(0, '#cfe4f4'); grd.addColorStop(1, '#f4f2e0');
    g.fillStyle = grd; g.fillRect(80, 48, 96, 146); g.strokeStyle = '#f4f0e8'; g.lineWidth = 5; g.beginPath(); g.moveTo(128, 48); g.lineTo(128, 194); g.moveTo(80, 120); g.lineTo(176, 120); g.stroke();
    g.fillStyle = '#8a6a48'; g.fillRect(0, 238, 256, 18); return c; },
  plaster(){ const [c, g] = canvas(128); noiseFill(g, 128, 128, [230, 224, 210], 12, 0.08, 62); g.fillStyle = '#8a6a48'; g.fillRect(0, 119, 128, 9); return c; },
  hall_wall(){ const [c, g] = canvas(128); noiseFill(g, 128, 128, [214, 206, 180], 12, 0.08, 63); g.fillStyle = '#6a4a30'; g.fillRect(0, 70, 128, 4); g.fillStyle = '#c8bea0'; g.fillRect(0, 74, 128, 54); return c; },
  stained(){ const [c, g] = canvas(256); noiseFill(g, 256, 256, [200, 192, 176], 14, 0.06, 64);
    const x = 84, y = 22, w = 88, h = 200;
    g.fillStyle = '#5a4a3a'; g.beginPath(); g.moveTo(x - 6, y + h + 6); g.lineTo(x - 6, y + w / 2); g.arc(x + w / 2, y + w / 2, w / 2 + 6, Math.PI, 0); g.lineTo(x + w + 6, y + h + 6); g.closePath(); g.fill();
    g.save(); g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y + w / 2); g.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0); g.lineTo(x + w, y + h); g.closePath(); g.clip();
    const cols = ['#c8382a', '#2a58b8', '#e8b830', '#3a8a4a', '#8a3ab0', '#e8e0c0']; const r = rng(65);
    for (let yy = y - 4; yy < y + h; yy += 14) for (let xx = x - 4; xx < x + w; xx += 14){ g.fillStyle = cols[(r() * cols.length) | 0]; g.fillRect(xx, yy, 13, 13); }
    g.fillStyle = 'rgba(255,240,200,0.35)'; g.beginPath(); g.arc(x + w / 2, y + w / 2 + 10, 26, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#2a2420'; g.lineWidth = 2; for (let yy = y; yy < y + h; yy += 14){ g.beginPath(); g.moveTo(x, yy); g.lineTo(x + w, yy); g.stroke(); }
    g.restore(); return c; },
  wood_floor(){ const [c, g] = canvas(256); g.fillStyle = '#8a5a34'; g.fillRect(0, 0, 256, 256); const r = rng(66);
    for (let y = 0; y < 256; y += 16){ let x = -r() * 120; while (x < 256){ const L = 60 + r() * 120, k = 0.8 + r() * 0.35; g.fillStyle = `rgb(${150 * k | 0},${98 * k | 0},${56 * k | 0})`; g.fillRect(x + 1, y + 1, L - 2, 14); x += L; } } return c; },
  carpet(){ const [c, g] = canvas(128); noiseFill(g, 128, 128, [120, 36, 40], 30, 0.4, 67); return c; },
  tile(){ const [c, g] = canvas(128); g.fillStyle = '#d8d4c8'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#a89a88'; for (let y = 0; y < 128; y += 32) for (let x = (y / 32) % 2 ? 32 : 0; x < 128; x += 64) g.fillRect(x, y, 32, 32);
    g.strokeStyle = '#8a8070'; for (let i = 0; i <= 128; i += 32){ g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.moveTo(0, i); g.lineTo(128, i); g.stroke(); } return c; },
  ceiling(){ const [c, g] = canvas(128); g.fillStyle = '#ecebe4'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#c8c6be'; g.lineWidth = 2; for (let i = 0; i <= 128; i += 64){ g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.moveTo(0, i); g.lineTo(128, i); g.stroke(); } return c; },
  door(){ const [c, g] = canvas(128, 256); g.fillStyle = '#5a3420'; g.fillRect(0, 0, 128, 256); g.fillStyle = '#6e4228';
    g.fillRect(14, 16, 44, 100); g.fillRect(70, 16, 44, 100); g.fillRect(14, 136, 44, 104); g.fillRect(70, 136, 44, 104); g.fillStyle = '#d8b850'; g.fillRect(100, 128, 10, 10); return c; },
  door_white(){ const [c, g] = canvas(128, 256); g.fillStyle = '#efece4'; g.fillRect(0, 0, 128, 256); g.strokeStyle = '#c8c4b8'; g.lineWidth = 4;
    g.strokeRect(16, 18, 96, 96); g.strokeRect(16, 136, 96, 104); g.fillStyle = '#b89a40'; g.fillRect(100, 128, 10, 10); return c; },
};
function siding(col, shutter, plain = false){
  const [c, g] = canvas(256); const [R, G, B] = rgb(col);
  for (let y = 0; y < 256; y += 16){ g.fillStyle = `rgb(${R},${G},${B})`; g.fillRect(0, y, 256, 16); g.fillStyle = `rgba(0,0,0,0.13)`; g.fillRect(0, y + 13, 256, 3); }
  if (!plain) window_(g, 88, 52, 80, 136, { mullions: 2, rows: 4, shutters: css(shutter), frame: '#fbfaf6' });
  return c;
}
// the same siding without windows (gable ends)
for (const [k, col] of Object.entries({ white: 0xf2efe6, cream: 0xece0bc, yellow: 0xe8cf86, grey: 0xb8bcc0, blue: 0x9ab0c4, green: 0xa8b894 })) MAKERS['siding_' + k] = () => siding(col, 0, true);

export function tex(name){
  if (cache.has(name)) return cache.get(name);
  const c = MAKERS[name]();
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = anisotropy;
  cache.set(name, t);
  return t;
}
// materials, cached by name (opts only matter the first time)
export function mat(name, opts = {}){
  if (mats.has(name)) return mats.get(name);
  const o = { roughness: 0.9, ...opts };
  if (o.map === undefined && MAKERS[o.tex || name]) o.map = tex(o.tex || name);
  delete o.tex;
  const m = new THREE.MeshStandardMaterial(o);
  m.name = name;
  mats.set(name, m);
  return m;
}
