// The lie of the land: ground heights from USGS lidar (terrain-data.js, made by _tools/peddie/terrain.py),
// in metres above 34 m (about the height of the campus), smoothly interpolated. Outside the data it
// carries the edge on outward.
import { TERRAIN } from './terrain-data.js';

const T = TERRAIN, cols = T.cols, rows = T.rows;
const H = new Float32Array(cols * rows);
{
  const bin = atob(T.cm);
  for (let i = 0; i < cols * rows; i++){ let v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8); if (v & 0x8000) v -= 0x10000; H[i] = v / 100; }
}
function sample(x, z){
  let c = (x - T.x0) / T.step, r = (z - T.z0) / T.step;
  c = Math.max(0, Math.min(cols - 1.0001, c)); r = Math.max(0, Math.min(rows - 1.0001, r));
  const c0 = c | 0, r0 = r | 0, fc = c - c0, fr = r - r0, i = r0 * cols + c0;
  return H[i] * (1 - fc) * (1 - fr) + H[i + 1] * fc * (1 - fr) + H[i + cols] * (1 - fc) * fr + H[i + cols + 1] * fc * fr;
}

// The ground is drawn and walked on as flat triangles over a 15 m grid (two per cell, split along the
// diagonal where the column and row fractions add up to 1). heightAt gives exactly that surface, so
// what you stand on is what you see, and the Builder cuts roads and fields along the same lines.
export const GRID = { step: 15, x0: T.x0, z0: T.z0 };
const GC = Math.floor((cols - 1) * T.step / GRID.step) + 1, GR = Math.floor((rows - 1) * T.step / GRID.step) + 1;
const N = new Float32Array(GC * GR);
for (let j = 0; j < GR; j++) for (let i = 0; i < GC; i++) N[j * GC + i] = sample(GRID.x0 + i * GRID.step, GRID.z0 + j * GRID.step);
export function heightAt(x, z){
  let c = (x - GRID.x0) / GRID.step, r = (z - GRID.z0) / GRID.step;
  c = Math.max(0, Math.min(GC - 1.000001, c)); r = Math.max(0, Math.min(GR - 1.000001, r));
  const i = c | 0, j = r | 0, fx = c - i, fz = r - j, k = j * GC + i;
  const h00 = N[k], h10 = N[k + 1], h01 = N[k + GC], h11 = N[k + GC + 1];
  return fx + fz <= 1 ? h00 + (h10 - h00) * fx + (h01 - h00) * fz : h11 + (h01 - h11) * (1 - fx) + (h10 - h11) * (1 - fz);
}
// which way the ground faces, from the smooth lidar surface (so the flat grid triangles are lit smoothly)
export function normalAt(x, z){
  const d = 4, gx = (sample(x + d, z) - sample(x - d, z)) / (2 * d), gz = (sample(x, z + d) - sample(x, z - d)) / (2 * d);
  const l = Math.hypot(gx, 1, gz);
  return [-gx / l, 1 / l, -gz / l];
}
