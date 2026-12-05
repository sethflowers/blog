// The buildings you can walk into: the chapel, the dining hall, and every dorm (their ground floor).
// Each has walls two skins thick (brick outside, plaster inside) with real doorways, a floor and a
// ceiling, and its own furniture: pews, the altar and the organ in the chapel; tables, chairs and the
// serving counter in the dining hall; a corridor of rooms with beds and desks in each dorm.
import * as THREE from 'three';
import { inset, outward, inPoly, distToPoly, centroid } from './build.js';
import { mat } from './textures.js';
import { textCanvas, rng } from './util.js';
import { fillPoly, markLine, markDisc, BLOCK, INDOOR, NOTREE } from './world.js';

export const CHAPEL_PITCH = 0.7;
const QUAD = [-95, 92];       // the middle of the quad (where Wilson Hall stood)
// which end of the chapel faces the quad (+1 or -1 along its long axis)
export function chapelEnd(o){ return ((QUAD[0] - o.cx) * o.ux + (QUAD[1] - o.cz) * o.uz) > 0 ? 1 : -1; }

const FLOOR_Y = 0.1;

export function buildInterior(B, b, info, g){
  const { P, o, h, storey, wallMat, bay } = g;
  const kind = info.special || info.kind;
  let doors = [], ceil, inner, floor, ceilMat = mat('ceiling'), innerBay = bay, innerStorey = storey;
  if (kind === 'chapel'){
    const s = chapelEnd(o), ex = o.cx + o.ux * o.L * s, ez = o.cz + o.uz * o.L * s;
    const k = nearestEdge(P, ex, ez);
    doors = [{ k, t: paramOn(P, k, ex, ez), w: 2.4, dh: 3.6 }];
    ceil = h - 0.3; inner = mat('plaster_colonial'); floor = mat('wood_floor'); ceilMat = mat('chapel_ceiling', { tex: 'plaster', color: 0xfaf8f2 }); innerBay = 4.2; innerStorey = ceil;
  } else if (kind === 'dining'){
    const d = g.door; if (!d) return null;
    doors = [{ k: d.k, t: 0.5, w: 2.6, dh: 3.0 }];
    // and a second door on the far side
    const [cx, cz] = centroid(P), m = mid(P, d.k), fx = 2 * cx - m[0], fz = 2 * cz - m[1];
    const k2 = nearestEdge(P, fx, fz); if (k2 !== d.k && edgeLen(P, k2) > 4) doors.push({ k: k2, t: 0.5, w: 2.2, dh: 3.0 });
    ceil = storey - 0.1; floor = mat('tile');
    // as in the 1982 photos: green tile and the serving counter on the wall farthest from the door, a
    // wall of windows between brick piers everywhere else, under a dark ceiling
    const far = farEdge(P, doors), glassy = (k) => k !== far && edgeLen(P, k) > 6;
    inner = (k) => glassy(k) ? mat('diner_glass') : mat('diner_tile');
    const outside = wallMat; g.outer = (k) => glassy(k) ? mat('diner_ext') : outside;
    ceilMat = mat('diner_ceiling', { tex: 'ceiling', color: 0x3a302a });
  } else {
    // a dorm: a corridor down the middle with a door at each end
    // ...unless that end is built onto the next building (Coleman and Trask touch)
    doors = axisDoors(P, o).filter((d) => {
      const a = P[d.k], c = P[(d.k + 1) % P.length], n = outward(P, a, c);
      const x = a[0] + (c[0] - a[0]) * d.t, z = a[1] + (c[1] - a[1]) * d.t;
      return !g.blocked || ![1, 2, 3, 4.5].some((s) => g.blocked(x + n[0] * s, z + n[1] * s));
    });
    if (doors.length < 1) return null;
    ceil = storey - 0.1; inner = mat('plaster_windows'); floor = mat('wood_floor');
  }
  const I = shell(B, P, h, ceil, doors, g.outer || wallMat, inner, floor, ceilMat, bay, storey, innerBay, innerStorey);
  const R = rng(b.i * 31 + 7);
  if (kind === 'chapel') chapel(B, I, o, ceil, R);
  else if (kind === 'dining') dining(B, I, o, ceil, doors, P, R);
  else dorm(B, I, o, ceil, R);
  // where you stand to go in: 3 m outside the first door, facing it
  const d0 = doors[0], a = P[d0.k], c = P[(d0.k + 1) % P.length], n = outward(P, a, c);
  const x = a[0] + (c[0] - a[0]) * d0.t + n[0] * 3, z = a[1] + (c[1] - a[1]) * d0.t + n[1] * 3;
  return { door: { x, z, yaw: Math.atan2(n[0], n[1]) }, inner: I, doors, ceil };
}

const mid = (P, k) => { const a = P[k], c = P[(k + 1) % P.length]; return [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2]; };
const edgeLen = (P, k) => { const a = P[k], c = P[(k + 1) % P.length]; return Math.hypot(c[0] - a[0], c[1] - a[1]); };
function nearestEdge(P, x, z){
  let best = 0, bd = 1e9;
  for (let k = 0; k < P.length; k++){
    const a = P[k], c = P[(k + 1) % P.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (L < 3) continue;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * (c[0] - a[0]) + (z - a[1]) * (c[1] - a[1])) / (L * L)));
    const d = Math.hypot(a[0] + (c[0] - a[0]) * t - x, a[1] + (c[1] - a[1]) * t - z);
    if (d < bd){ bd = d; best = k; }
  }
  return best;
}
function paramOn(P, k, x, z){
  const a = P[k], c = P[(k + 1) % P.length], L2 = (c[0] - a[0]) ** 2 + (c[1] - a[1]) ** 2;
  const L = Math.sqrt(L2), t = ((x - a[0]) * (c[0] - a[0]) + (z - a[1]) * (c[1] - a[1])) / L2;
  return Math.max(1.6 / L, Math.min(1 - 1.6 / L, t));
}
// the longest-enough wall farthest from the main door (the dining hall's serving counter goes there)
function farEdge(P, doors){
  const dm = mid(P, doors[0].k); let best = -1, bd = -1;
  for (let k = 0; k < P.length; k++){
    if (edgeLen(P, k) < 8 || doors.some((d) => d.k === k)) continue;
    const m = mid(P, k), d = Math.hypot(m[0] - dm[0], m[1] - dm[1]);
    if (d > bd){ bd = d; best = k; }
  }
  return best;
}
// where the long axis of the building comes out through its walls: a door at each end
function axisDoors(P, o){
  const hits = [];
  for (let k = 0; k < P.length; k++){
    const a = P[k], c = P[(k + 1) % P.length];
    // solve centre + u*s = a + (c-a)*t
    const ex = c[0] - a[0], ez = c[1] - a[1], den = o.ux * (-ez) - o.uz * (-ex);
    if (Math.abs(den) < 1e-6) continue;
    const rx = a[0] - o.cx, rz = a[1] - o.cz;
    const s = (rx * (-ez) - rz * (-ex)) / den, t = (o.ux * rz - o.uz * rx) / den;
    const L = Math.hypot(ex, ez);
    if (t > 1.2 / L && t < 1 - 1.2 / L) hits.push({ k, t, s });
  }
  if (!hits.length) return [];
  hits.sort((p, q) => p.s - q.s);
  const out = [hits[0]]; if (hits.length > 1) out.push(hits[hits.length - 1]);
  return out.map((d) => ({ k: d.k, t: d.t, w: 1.8, dh: 2.5 }));
}

// two-skinned walls with doorways, a floor and a ceiling; returns the inside outline
function shell(B, P, h, ceil, doors, outer, inner, floor, ceilMat, bay, storey, innerBay, innerStorey){
  const T = 0.3, I = inset(P, T), n = P.length;
  let u = 0;
  for (let k = 0; k < n; k++){
    const a = P[k], c = P[(k + 1) % n], ia = I[k], ic = I[(k + 1) % n], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
    const N = outward(P, a, c), ux = (c[0] - a[0]) / L, uz = (c[1] - a[1]) / L;
    const at = (s) => [a[0] + ux * s, a[1] + uz * s], inAt = (s) => [a[0] + ux * s - N[0] * T, a[1] + uz * s - N[1] * T];
    const om = typeof outer === 'function' ? outer(k) : outer, im = typeof inner === 'function' ? inner(k) : inner;
    const gaps = doors.filter((d) => d.k === k).map((d) => [d.t * L - d.w / 2, d.t * L + d.w / 2, d.dh]).sort((p, q) => p[0] - q[0]);
    // outside
    let s0 = 0;
    for (const [g0, g1, dh] of gaps){
      B.wall(om, at(s0), at(g0), 0, h, N, bay, storey, u + s0);
      B.wall(om, at(g0), at(g1), dh, h, N, bay, storey, u + g0);
      markLine(at(s0), at(g0), BLOCK);
      s0 = g1;
    }
    B.wall(om, at(s0), c, 0, h, N, bay, storey, u + s0); markLine(at(s0), c, BLOCK);
    // inside (the inner edge runs from ia to ic, parallel to the outer one)
    const NI = [-N[0], -N[1]];
    let p0 = ia;
    for (const [g0, g1, dh] of gaps){
      const q0 = inAt(g0), q1 = inAt(g1);
      B.wall(im, q0, p0, FLOOR_Y, ceil, NI, innerBay, innerStorey);
      B.wall(im, q1, q0, dh, ceil, NI, innerBay, innerStorey);
      markLine(p0, q0, BLOCK);
      // the jambs and the top of the doorway
      const jamb = mat('jamb', { color: 0xe8e2d6 });
      B.quad(jamb, [at(g0)[0], 0, at(g0)[1]], [q0[0], 0, q0[1]], [q0[0], dh, q0[1]], [at(g0)[0], dh, at(g0)[1]], [0, 0], [1, 0], [1, 1], [0, 1], [ux, 0, uz]);
      B.quad(jamb, [at(g1)[0], 0, at(g1)[1]], [q1[0], 0, q1[1]], [q1[0], dh, q1[1]], [at(g1)[0], dh, at(g1)[1]], [0, 0], [1, 0], [1, 1], [0, 1], [-ux, 0, -uz]);
      B.quad(jamb, [at(g0)[0], dh, at(g0)[1]], [at(g1)[0], dh, at(g1)[1]], [q1[0], dh, q1[1]], [q0[0], dh, q0[1]], [0, 0], [1, 0], [1, 1], [0, 1], [0, -1, 0]);
      const tc = at((g0 + g1) / 2);
      B.box(mat('step', { color: 0xb0aaa0 }), tc[0] - N[0] * T / 2, FLOOR_Y / 2, tc[1] - N[1] * T / 2, g1 - g0, FLOOR_Y, T + 0.02, Math.atan2(N[0], N[1]), 1);
      p0 = q1;
    }
    B.wall(im, ic, p0, FLOOR_Y, ceil, NI, innerBay, innerStorey); markLine(p0, ic, BLOCK);
    u += L;
  }
  B.flat(floor, I, FLOOR_Y, 1 / 2);
  B.flat(ceilMat, I, ceil, 1 / 2, true);
  fillPoly(P, INDOOR | NOTREE);
  return I;
}

// a wall inside (a partition): a thin box from a to b
function partition(B, m, a, b, y0, y1, t = 0.12){
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.2) return;
  const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
  B.box(m, (a[0] + b[0]) / 2, (y0 + y1) / 2, (a[1] + b[1]) / 2, L, y1 - y0, t, Math.atan2(-uz, ux), 1 / 3);
  markLine(a, b, BLOCK, 0.1);
}
// the parts of the segment a-b that lie inside the outline I, at least `m` from its walls
function clip(I, a, b, m = 0.08){
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(2, Math.ceil(L / 0.1)), out = [];
  let run = null;
  for (let k = 0; k <= n; k++){
    const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n;
    const ok = inPoly(x, z, I) && distToPoly(x, z, I) > m;
    if (ok && !run) run = [x, z];
    if ((!ok || k === n) && run){ const e = ok ? [x, z] : [a[0] + (b[0] - a[0]) * (k - 1) / n, a[1] + (b[1] - a[1]) * (k - 1) / n]; if (Math.hypot(e[0] - run[0], e[1] - run[1]) > 0.3) out.push([run, e]); run = null; }
  }
  return out;
}
const fits = (I, x, z, m) => inPoly(x, z, I) && distToPoly(x, z, I) > m;
// local (s along the building, t across it) to the world
const W_ = (o, s, t) => [o.cx + o.ux * s + o.vx * t, o.cz + o.uz * s + o.vz * t];
function boxST(B, m, o, s, t, y, ls, lt, hy, extraYaw = 0){
  const [x, z] = W_(o, s, t);
  B.box(m, x, y + hy / 2, z, ls, hy, lt, Math.atan2(-o.uz, o.ux) + extraYaw, 1);
}

// ---------- a dorm: corridor, rooms either side ----------
const BLANKETS = [0x2a4a8a, 0x8a2a2a, 0x2a6a4a, 0x6a4a8a, 0xc8a040, 0x3a3a3a, 0x8a6a4a];
function dorm(B, I, o, ceil, R){
  const cw = 1.1, roomW = 3.6, wallM = mat('hall_wall');
  const walls = [];
  const s0 = -o.L, nRooms = Math.floor((2 * o.L) / roomW);
  const start = -nRooms * roomW / 2;
  for (const side of [-1, 1]){
    for (let r = 0; r < nRooms; r++){
      const a = start + r * roomW, b = a + roomW, m = (a + b) / 2;
      // the corridor wall, with this room's door in it
      walls.push([W_(o, a, side * cw), W_(o, m - 0.5, side * cw)], [W_(o, m + 0.5, side * cw), W_(o, b, side * cw)]);
      // the wall between rooms
      walls.push([W_(o, a, side * cw), W_(o, a, side * (o.W + 1))]);
      if (r === nRooms - 1) walls.push([W_(o, b, side * cw), W_(o, b, side * (o.W + 1))]);
      // furniture, if the room is inside the building
      const depth = o.W - cw;
      if (depth < 2.6) continue;
      const tc = side * (cw + depth / 2);
      const [rx, rz] = W_(o, m, tc);
      if (!fits(I, rx, rz, 1.0)) continue;
      const blanket = mat('blanket' + (r * 2 + (side > 0 ? 1 : 0)) % BLANKETS.length, { color: BLANKETS[(r * 2 + (side > 0 ? 1 : 0)) % BLANKETS.length] });
      for (const [bs, flip] of [[a + 0.62, 1], [b - 0.62, -1]]){
        const bt = side * (cw + 0.25 + 1.0);
        const [x, z] = W_(o, bs, bt); if (!fits(I, x, z, 0.5)) continue;
        boxST(B, mat('bedframe', { color: 0x6a4a30 }), o, bs, bt, FLOOR_Y, 0.95, 2.0, 0.35);
        boxST(B, blanket, o, bs, bt + side * 0.15, FLOOR_Y + 0.35, 0.9, 1.6, 0.16);
        boxST(B, mat('pillow', { color: 0xf0ece0 }), o, bs, bt - side * 0.78, FLOOR_Y + 0.35, 0.7, 0.35, 0.14);
        markDisc(x, z, 0.5, BLOCK); void flip;
      }
      // desk and chair under the window, a wardrobe by the door
      const dt = side * (o.W - 0.7);
      const [dx, dz] = W_(o, m, dt);
      if (fits(I, dx, dz, 0.35)){
        boxST(B, mat('desk', { color: 0x8a6a48 }), o, m, dt, FLOOR_Y + 0.72, 1.4, 0.6, 0.05);
        for (const e of [-0.65, 0.65]) boxST(B, mat('desk'), o, m + e, dt, FLOOR_Y, 0.05, 0.58, 0.72);
        boxST(B, mat('chair', { color: 0x3a3a3a }), o, m, dt - side * 0.6, FLOOR_Y, 0.45, 0.45, 0.45);
        boxST(B, mat('lamp', { color: 0xfff0c0, emissive: 0xffe0a0, emissiveIntensity: 0.6 }), o, m + 0.5, dt, FLOOR_Y + 0.77, 0.16, 0.16, 0.3);
      }
      boxST(B, mat('rug' + (r % 3), { color: [0x8a6a4a, 0x4a5a7a, 0x7a3a3a][r % 3] }), o, m, tc, FLOOR_Y + 0.005, 1.3, 1.6, 0.01);
    }
  }
  for (const [a, b] of walls) for (const [p, q] of clip(I, a, b)) partition(B, wallM, p, q, FLOOR_Y, ceil);
  // the corridor: a runner down the middle, lights in the ceiling
  for (const [p, q] of clip(I, W_(o, s0, 0), W_(o, -s0, 0), 0.3)){
    const L = Math.hypot(q[0] - p[0], q[1] - p[1]), ux = (q[0] - p[0]) / L, uz = (q[1] - p[1]) / L;
    B.box(mat('carpet'), (p[0] + q[0]) / 2, FLOOR_Y + 0.006, (p[1] + q[1]) / 2, L, 0.012, 1.4, Math.atan2(-uz, ux), 1);
    for (let s = 1.8; s < L; s += 3.6) B.box(mat('ceiling_light', { color: 0xffffff, emissive: 0xfff4e0, emissiveIntensity: 1 }), p[0] + ux * s, ceil - 0.03, p[1] + uz * s, 0.6, 0.05, 0.6, Math.atan2(-uz, ux), 1);
  }
}

// ---------- the chapel ----------
let symbolsMat = null;
function chapel(B, I, o, ceil, R){
  const s = chapelEnd(o);            // +1: the entrance is at +L
  // d: metres in from the entrance wall
  const S = (d) => s * (o.L - 0.3 - d);
  const wood = mat('pew', { color: 0x9a6a40, roughness: 0.6 }), cushion = mat('cushion', { color: 0x7a2a2a });
  const len = 2 * o.L - 0.6, inner = o.W - 0.3;
  for (let d = 4.5; d < len - 7.5; d += 1.05){
    for (const side of [-1, 1]){
      const t0 = side * 1.2, t1 = side * (inner - 0.9), tc = (t0 + t1) / 2, w = Math.abs(t1 - t0);
      if (w < 1) continue;
      boxST(B, wood, o, S(d), tc, FLOOR_Y + 0.4, 0.42, w, 0.06);
      boxST(B, cushion, o, S(d), tc, FLOOR_Y + 0.46, 0.4, w - 0.05, 0.03);
      boxST(B, wood, o, S(d + 0.22), tc, FLOOR_Y + 0.4, 0.06, w, 0.55);
      boxST(B, wood, o, S(d), t1 + side * 0.03, FLOOR_Y, 0.48, 0.06, 0.95);
      boxST(B, wood, o, S(d), t0 - side * 0.03, FLOOR_Y, 0.48, 0.06, 0.95);
      boxST(B, wood, o, S(d), tc, FLOOR_Y, 0.04, w, 0.4);
    }
  }
  // the aisle runner
  boxST(B, mat('carpet'), o, S(len / 2 - 2), 0, FLOOR_Y + 0.004, len - 5, 1.6, 0.012);
  // the chancel: a low platform, the altar, a lectern, the organ
  const cd = len - 5.2;
  boxST(B, mat('chancel', { color: 0x8a5a34, tex: 'wood_floor' }), o, S(cd + 2.6), 0, FLOOR_Y, 5.2, inner * 2, 0.22);
  boxST(B, mat('altar_cloth', { color: 0xf4f0e4 }), o, S(len - 1.6), 0, FLOOR_Y + 0.22, 1.0, 2.6, 0.95);
  boxST(B, mat('gold', { color: 0xd8b040, metalness: 0.6, roughness: 0.3 }), o, S(len - 1.6), 0, FLOOR_Y + 1.17, 0.08, 0.6, 0.06);
  boxST(B, wood, o, S(cd + 0.8), inner - 2.2, FLOOR_Y + 0.22, 0.6, 0.6, 1.15);
  boxST(B, wood, o, S(cd + 0.8), inner - 2.2, FLOOR_Y + 1.37, 0.7, 0.8, 0.06);
  const [ox, oz] = W_(o, S(len - 1.0), -(inner - 2.0));
  boxST(B, wood, o, S(len - 1.0), -(inner - 2.0), FLOOR_Y + 0.22, 1.6, 3.0, 1.6);
  for (let i = 0; i < 11; i++){
    const [x, z] = W_(o, S(len - 0.75), -(inner - 0.7) + i * 0.24);
    B.cyl(mat('pipes', { color: 0xc8b070, metalness: 0.7, roughness: 0.25 }), x, FLOOR_Y + 1.8, z, 0.09, 0.09, 2.2 + Math.sin(i / 10 * Math.PI) * 2.4, 8);
  }
  markDisc(ox, oz, 1.2, BLOCK);
  // the altar wall: the symbols of many faiths
  if (!symbolsMat){
    const tc = textCanvas(1024, 512), g = tc.ctx;
    g.fillStyle = '#e8dcc0'; g.fillRect(0, 0, 1024, 512); g.strokeStyle = '#b8964a'; g.lineWidth = 10; g.strokeRect(10, 10, 1004, 492);
    g.fillStyle = '#6a4a20'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const sym = ['✝', '✡', '☪', 'ॐ', 'ੴ', '☸'];
    sym.forEach((c, i) => { g.font = 'bold 120px serif'; g.fillText(c, 100 + i * 165, 220); });
    g.font = 'italic 34px Georgia, serif'; g.fillText('Ayer Memorial Chapel · dedicated 1951', 512, 410);
    tc.tex.needsUpdate = true;
    symbolsMat = new THREE.MeshStandardMaterial({ map: tc.tex, roughness: 0.8 });
  }
  const [wx, wz] = W_(o, S(len - 0.04), 0), yaw = Math.atan2(-o.ux * s, -o.uz * s);
  const c = Math.cos(yaw), sn = Math.sin(yaw), hw = 3.2;
  const P = (dx, y) => [wx + dx * c, y, wz - dx * sn];
  B.quad(symbolsMat, P(-hw, 2.6), P(hw, 2.6), P(hw, 5.8), P(-hw, 5.8), [0, 0], [1, 0], [1, 1], [0, 1], [sn, 0, c]);
  // brass chandeliers with candle lamps (lit chandeliers show through the windows in the 1982 photos)
  const brass = mat('brass', { color: 0xc8a050, metalness: 0.7, roughness: 0.3 }), candle = mat('candle', { color: 0xfff6e0, emissive: 0xffd890, emissiveIntensity: 1.4 });
  for (let d = 6; d < len - 4; d += 7){
    const [x, z] = W_(o, S(d), 0), y = ceil - 3.2;
    B.cyl(mat('chain', { color: 0x2a2a2a }), x, y + 0.6, z, 0.02, 0.02, ceil - y - 0.6, 4, false);
    B.cyl(brass, x, y - 0.3, z, 0.06, 0.12, 0.9, 8);
    B.cyl(brass, x, y, z, 0.75, 0.75, 0.05, 16);
    for (let i = 0; i < 8; i++){ const a = i / 8 * Math.PI * 2; B.cyl(candle, x + Math.cos(a) * 0.7, y + 0.05, z + Math.sin(a) * 0.7, 0.04, 0.04, 0.22, 5); }
  }
  void R;
}

// ---------- the dining hall ----------
let menuMat = null, bannerMat = null;
function dining(B, I, o, ceil, doors, P, R){
  // the serving counter along the wall farthest from the main door
  const fk = farEdge(P, doors);
  let best = null;
  if (fk >= 0){ const a = I[fk], c = I[(fk + 1) % I.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]); best = { k: fk, a, c, L, m: [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2] }; }
  const counter = [];
  if (best){
    const { a, c, L, m } = best, ux = (c[0] - a[0]) / L, uz = (c[1] - a[1]) / L, n = outward(I, a, c);
    const len = Math.min(L - 3, 14), yaw = Math.atan2(n[0], n[1]);
    const cx = m[0] - n[0] * 2.2, cz = m[1] - n[1] * 2.2;
    B.box(mat('counter_tile', { color: 0xf0eee6, tex: 'tile' }), cx, FLOOR_Y + 0.5, cz, len, 1.0, 0.8, yaw, 1);
    B.box(mat('steel', { color: 0xc8ccd0, metalness: 0.6, roughness: 0.35 }), cx, FLOOR_Y + 1.02, cz, len, 0.04, 0.85, yaw, 1);
    B.box(mat('glass', { color: 0xddeeff, transparent: true, opacity: 0.35, roughness: 0.1 }), cx - n[0] * 0.15, FLOOR_Y + 1.4, cz - n[1] * 0.15, len, 0.5, 0.02, yaw, 1);
    const foods = [0xd8a040, 0x5a8a3a, 0xc84a2a, 0xe8d8a0, 0x8a5a2a];
    for (let s = -len / 2 + 0.7; s < len / 2 - 0.5; s += 1.1) B.box(mat('food' + ((s * 3 | 0) % 5 + 5) % 5, { color: foods[((s * 3 | 0) % 5 + 5) % 5] }), cx + ux * s, FLOOR_Y + 1.07, cz + uz * s, 0.8, 0.08, 0.5, yaw, 1);
    markLine([cx - ux * len / 2, cz - uz * len / 2], [cx + ux * len / 2, cz + uz * len / 2], BLOCK, 0.45);
    counter.push([cx, cz]);
    // a tray stack and a drinks machine at the ends
    B.box(mat('tray', { color: 0x8a3a2a }), cx - ux * (len / 2 + 0.7) - n[0] * 0.4, FLOOR_Y + 0.5, cz - uz * (len / 2 + 0.7) - n[1] * 0.4, 0.5, 1.0, 0.4, yaw, 1);
    B.box(mat('machine', { color: 0x2a3a5a }), cx + ux * (len / 2 + 0.9) + n[0] * 0.6, FLOOR_Y + 0.95, cz + uz * (len / 2 + 0.9) + n[1] * 0.6, 1.0, 1.9, 0.7, yaw, 1);
    // the menu board on the wall behind
    if (!menuMat){
      const tc = textCanvas(1024, 256), g = tc.ctx;
      g.fillStyle = '#1e3a2a'; g.fillRect(0, 0, 1024, 256); g.strokeStyle = '#d8c070'; g.lineWidth = 8; g.strokeRect(8, 8, 1008, 240);
      g.fillStyle = '#fff'; g.font = 'bold 84px Arial, sans-serif'; g.textAlign = 'center'; g.fillText('DINING HALL', 512, 120);
      g.font = '36px Georgia, serif'; g.fillStyle = '#e8dcb0'; g.fillText('Breakfast · Lunch · Dinner', 512, 200);
      tc.tex.needsUpdate = true; menuMat = new THREE.MeshStandardMaterial({ map: tc.tex, roughness: 0.7, emissive: 0x222222 });
    }
    const wx = m[0] - n[0] * 0.03, wz = m[1] - n[1] * 0.03, c2 = Math.cos(yaw + Math.PI), s2 = Math.sin(yaw + Math.PI);
    const Q = (dx, y) => [wx + dx * c2, y, wz - dx * s2];
    B.quad(menuMat, Q(-3, 2.2), Q(3, 2.2), Q(3, 3.7), Q(-3, 3.7), [0, 0], [1, 0], [1, 1], [0, 1], [-n[0], 0, -n[1]]);
  }
  // white tables on chrome legs and orange plastic chairs, red trays and amber tumblers (1982)
  const table = mat('diner_table', { color: 0xf2f0ea, roughness: 0.4 }), steel = mat('steel', { color: 0xc8ccd0, metalness: 0.6, roughness: 0.35 });
  const chair = mat('diner_chair', { color: 0xd8601e, roughness: 0.45 }), tray = mat('diner_tray', { color: 0xb03a2a, roughness: 0.5 });
  const tumbler = mat('tumbler', { color: 0xc07a20, roughness: 0.15, transparent: true, opacity: 0.85 });
  const door = doors.map((d) => { const a = P[d.k], c = P[(d.k + 1) % P.length]; return [a[0] + (c[0] - a[0]) * d.t, a[1] + (c[1] - a[1]) * d.t]; });
  for (let s = -o.L + 2.5; s <= o.L - 2; s += 4.4){
    for (let t = -o.W + 2.6; t <= o.W - 2.2; t += 3.6){
      const [x, z] = W_(o, s, t);
      if (!fits(I, x, z, 2.2)) continue;
      if (counter.some(([cx, cz]) => Math.hypot(cx - x, cz - z) < 3.6)) continue;
      if (door.some(([dx, dz]) => Math.hypot(dx - x, dz - z) < 4.5)) continue;
      boxST(B, table, o, s, t, FLOOR_Y + 0.71, 2.4, 0.9, 0.04);
      for (const e of [-0.9, 0.9]){ boxST(B, steel, o, s + e, t, FLOOR_Y, 0.06, 0.06, 0.71); boxST(B, steel, o, s + e, t, FLOOR_Y, 0.05, 0.7, 0.03); }
      for (const e of [-0.8, 0, 0.8]) for (const side of [-1, 1]){
        boxST(B, chair, o, s + e, t + side * 0.72, FLOOR_Y + 0.44, 0.44, 0.42, 0.04);
        boxST(B, chair, o, s + e, t + side * 0.94, FLOOR_Y + 0.5, 0.44, 0.04, 0.42);
        boxST(B, steel, o, s + e, t + side * 0.72, FLOOR_Y, 0.04, 0.04, 0.44);
      }
      // a tray or two, and their glasses
      for (const e of [-0.5, 0.7]){
        if (R() < 0.35) continue;
        const side = R() < 0.5 ? -1 : 1;
        boxST(B, tray, o, s + e, t + side * 0.2, FLOOR_Y + 0.75, 0.45, 0.34, 0.02);
        const [gx, gz] = W_(o, s + e + 0.12, t + side * 0.28);
        B.cyl(tumbler, gx, FLOOR_Y + 0.77, gz, 0.035, 0.03, 0.12, 6);
      }
      markDisc(x, z, 0.5, BLOCK);
    }
  }
  // big white globe lamps hanging from the dark ceiling, at a few heights
  const globe = mat('globe', { color: 0xdce8dc, emissive: 0xe8f4e0, emissiveIntensity: 0.32, roughness: 0.5 }), rod = mat('chain', { color: 0x2a2a2a });
  const ball = new THREE.SphereGeometry(0.45, 14, 10);
  for (let s = -o.L + 2.5; s < o.L - 2; s += 3.6) for (let t = -o.W + 2.5; t < o.W - 2; t += 3.6){
    const [x, z] = W_(o, s, t); if (!fits(I, x, z, 0.8)) continue;
    const y = ceil - 0.85 - R() * 0.45;
    B.cyl(rod, x, y + 0.45, z, 0.015, 0.015, ceil - y - 0.45, 4, false);
    B.geo(globe, ball, x, y, z);
  }
  ball.dispose();
  // banners with a bold 1970s pattern, hanging from the ceiling
  if (!bannerMat){
    const tc = textCanvas(128, 256), g = tc.ctx;
    g.fillStyle = '#c8701e'; g.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 4; i++){ g.fillStyle = '#5a3218'; g.beginPath(); g.ellipse(64, 34 + i * 62, 50, 28, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = '#e8c040'; g.beginPath(); g.ellipse(64, 34 + i * 62, 32, 16, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = '#5a3218'; g.beginPath(); g.ellipse(64, 34 + i * 62, 14, 7, 0, 0, Math.PI * 2); g.fill(); }
    tc.tex.needsUpdate = true; bannerMat = new THREE.MeshStandardMaterial({ map: tc.tex, roughness: 0.9 });
  }
  for (const f of [-0.6, -0.2, 0.2, 0.6]){
    const [x, z] = W_(o, f * o.L, 0); if (!fits(I, x, z, 1)) continue;
    const yaw = Math.atan2(-o.uz, o.ux), c = Math.cos(yaw), sn = Math.sin(yaw), hw = 0.6, y0 = ceil - 2.2, y1 = ceil - 0.05;
    const Q = (dx, y, dz) => [x + dx * c + dz * sn, y, z - dx * sn + dz * c];
    B.quad(bannerMat, Q(-hw, y0, 0.01), Q(hw, y0, 0.01), Q(hw, y1, 0.01), Q(-hw, y1, 0.01), [0, 0], [1, 0], [1, 1], [0, 1], [sn, 0, c]);
    B.quad(bannerMat, Q(hw, y0, -0.01), Q(-hw, y0, -0.01), Q(-hw, y1, -0.01), Q(hw, y1, -0.01), [0, 0], [1, 0], [1, 1], [0, 1], [-sn, 0, -c]);
  }
  void R;
}
