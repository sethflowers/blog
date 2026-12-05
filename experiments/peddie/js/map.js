// The map: drawn once from the same data as the town (water, fields, roads, buildings, names), then
// copied into the Map panel with a "you are here" arrow.
import { BUILDINGS, ROADS, AREAS } from './campus-data.js';
import { places, builtBy, notYet } from './world.js';
import { toPts } from './build.js';

export const MAP = { x0: -480, x1: 560, z0: -720, z1: 540 };
let base = null;
const COL = { water: '#7aa8c8', pitch: '#9ac87a', track: '#c88a6a', parking: '#c8c4bc', wood: '#9ab88a', wetland: '#a8c0a0', pool: '#6ac0e0', grass: '#c0d8a8' };

function render(W, H){
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const X = (x) => (x - MAP.x0) / (MAP.x1 - MAP.x0) * W, Z = (z) => (z - MAP.z0) / (MAP.z1 - MAP.z0) * H;
  const poly = (p) => { g.beginPath(); for (let i = 0; i < p.length; i += 2) (i ? g.lineTo : g.moveTo).call(g, X(p[i]), Z(p[i + 1])); g.closePath(); };
  g.fillStyle = '#dfe8d0'; g.fillRect(0, 0, W, H);
  for (const a of AREAS){ if (!COL[a.k]) continue; g.fillStyle = COL[a.k]; poly(a.p); g.fill(); }
  g.lineCap = 'round'; g.lineJoin = 'round';
  for (const r of ROADS){
    const path = !['primary', 'secondary', 'tertiary', 'residential', 'service', 'unclassified'].includes(r.t);
    if (r.t === 'stream'){ g.strokeStyle = COL.water; g.lineWidth = 2; }
    else { g.strokeStyle = path ? '#b8a890' : '#ffffff'; g.lineWidth = Math.max(1, r.w * W / (MAP.x1 - MAP.x0)); }
    g.beginPath(); for (let i = 0; i < r.p.length; i += 2) (i ? g.lineTo : g.moveTo).call(g, X(r.p[i]), Z(r.p[i + 1])); g.stroke();
  }
  for (const b of BUILDINGS){ if (b.n ? !builtBy(b.n) : notYet(toPts(b.p))) continue; g.fillStyle = b.n ? '#a8584a' : '#9a948a'; poly(b.p); g.fill(); }
  g.fillStyle = '#2a2018'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const fs = Math.max(10, W / 80);
  for (const p of places){
    if (!p.poly && !/Quad/.test(p.name)) continue;
    if (p.kind === 'town' || p.kind === 'church') continue;
    let cx = 0, cz = 0; if (p.poly){ for (const q of p.poly){ cx += q[0]; cz += q[1]; } cx /= p.poly.length; cz /= p.poly.length; } else { cx = p.x; cz = p.z; }
    g.font = `bold ${fs}px Arial`; const t = (p.title || p.name).replace(' Dormitory', '');
    g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 3; g.strokeText(t, X(cx), Z(cz)); g.fillText(t, X(cx), Z(cz));
  }
  // street names
  g.font = `italic ${fs}px Arial`; g.fillStyle = '#4a4a6a';
  const seen = new Set();
  for (const r of ROADS){
    if (!r.n || seen.has(r.n) || !['primary', 'secondary', 'tertiary', 'residential'].includes(r.t) || r.p.length < 4) continue;
    seen.add(r.n);
    const i = Math.floor(r.p.length / 4) * 2, x = X(r.p[i]), z = Z(r.p[i + 1]);
    if (x < 0 || x > W || z < 0 || z > H) continue;
    const ang = Math.atan2(Z(r.p[i + 3]) - z, X(r.p[i + 2]) - x);
    g.save(); g.translate(x, z); g.rotate(ang > Math.PI / 2 || ang < -Math.PI / 2 ? ang + Math.PI : ang); g.fillText(r.n, 0, -6); g.restore();
  }
  g.fillStyle = '#1a3a5a'; g.font = `bold ${fs * 1.4}px Georgia`; g.fillText('Peddie Lake', X(150), Z(-150));
  g.fillStyle = '#333'; g.font = `${fs}px Arial`; g.textAlign = 'right'; g.fillText('N ↑   map data © OpenStreetMap contributors', W - 8, H - 10);
  return c;
}
export function drawMap(g, W, H, pos, yaw){
  if (!base || base.width !== W) base = render(W, H);
  g.drawImage(base, 0, 0, W, H);
  const x = (pos.x - MAP.x0) / (MAP.x1 - MAP.x0) * W, z = (pos.z - MAP.z0) / (MAP.z1 - MAP.z0) * H;
  g.save(); g.translate(x, z); g.rotate(-yaw);
  g.fillStyle = '#e83a2a'; g.strokeStyle = '#fff'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(0, -16); g.lineTo(10, 10); g.lineTo(0, 4); g.lineTo(-10, 10); g.closePath(); g.fill(); g.stroke();
  g.restore();
}
