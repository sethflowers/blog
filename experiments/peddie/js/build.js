// Geometry helpers for building a town from map outlines: a mesh builder that collects triangles per
// material (one mesh per material at the end, so the whole campus is a few dozen draw calls), polygon
// helpers (area, point-in-polygon, oriented bounding box, triangulation), walls with windows in bays and
// storeys, roofs (gable, hip, flat, mansard), and flat ground layers.
import * as THREE from 'three';

// ---------- polygons: arrays of [x, z] ----------
export function toPts(flat){ const r = []; for (let i = 0; i < flat.length; i += 2) r.push([flat[i], flat[i + 1]]); return r; }
// signed area in x/z (positive = clockwise seen from above, since z points south)
export function areaXZ(P){ let a = 0; for (let i = 0; i < P.length; i++){ const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }
export function inPoly(x, z, P){
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++){
    const [xi, zi] = P[i], [xj, zj] = P[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
}
export function centroid(P){ let x = 0, z = 0; for (const p of P){ x += p[0]; z += p[1]; } return [x / P.length, z / P.length]; }
export function distToSeg(x, z, a, b){
  const dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz;
  const t = L ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L)) : 0;
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
}
export function distToPoly(x, z, P){ let d = 1e9; for (let i = 0; i < P.length; i++) d = Math.min(d, distToSeg(x, z, P[i], P[(i + 1) % P.length])); return d; }
// the smallest rectangle around the outline, lined up with one of its edges
export function obb(P){
  let best = null;
  for (let i = 0; i < P.length; i++){
    const a = P[i], b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.5) continue;
    const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    let s0 = 1e9, s1 = -1e9, t0 = 1e9, t1 = -1e9;
    for (const q of P){ const s = q[0] * ux + q[1] * uz, t = -q[0] * uz + q[1] * ux; s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
    const ar = (s1 - s0) * (t1 - t0);
    if (!best || ar < best.area) best = { area: ar, ux, uz, s0, s1, t0, t1 };
  }
  // the long side along u
  let { ux, uz, s0, s1, t0, t1 } = best;
  if (t1 - t0 > s1 - s0){ [ux, uz] = [-uz, ux]; [s0, s1, t0, t1] = [t0, t1, -s1, -s0]; }
  const cs = (s0 + s1) / 2, ct = (t0 + t1) / 2;
  return { cx: cs * ux - ct * uz, cz: cs * uz + ct * ux, ux, uz, vx: -uz, vz: ux, L: (s1 - s0) / 2, W: (t1 - t0) / 2, area: best.area, yaw: Math.atan2(ux, uz) };
}
export function triangulate(P){
  const v = P.map((p) => new THREE.Vector2(p[0], p[1]));
  return THREE.ShapeUtils.triangulateShape(v, []);
}

// ---------- the builder ----------
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3();
// split each convex polygon (corners [x, y, z, u, v]) along the lines f(p) = whole number
// is the quad a, b, c, d (in x and z) convex? (a flat one with all turns the same way)
function convex4(a, b, c, d){
  const P = [a, b, c, d]; let sg = 0;
  for (let i = 0; i < 4; i++){
    const p = P[i], q = P[(i + 1) % 4], r = P[(i + 2) % 4];
    const cr = (q[0] - p[0]) * (r[2] - q[2]) - (q[2] - p[2]) * (r[0] - q[0]);
    if (Math.abs(cr) < 1e-9) return false;
    if (sg === 0) sg = Math.sign(cr); else if (Math.sign(cr) !== sg) return false;
  }
  return true;
}
function cut(polys, f){
  const out = [];
  for (let P of polys){
    let lo = Infinity, hi = -Infinity;
    for (const p of P){ const v = f(p); if (v < lo) lo = v; if (v > hi) hi = v; }
    for (let k = Math.floor(lo) + 1; k < hi; k++){
      const A = [], B = [];
      for (let i = 0; i < P.length; i++){
        const p = P[i], q = P[(i + 1) % P.length], dp = f(p) - k, dq = f(q) - k;
        if (dp <= 0) A.push(p); if (dp >= 0) B.push(p);
        if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)){ const t = dp / (dp - dq), m = p.map((v, j) => v + (q[j] - v) * t); A.push(m); B.push(m); }
      }
      if (A.length >= 3) out.push(A);
      P = B; if (P.length < 3) break;
    }
    if (P.length >= 3) out.push(P);
  }
  return out;
}
export class Builder {
  // ground: a height function (x, z) => y. While anchor is null, everything added follows the ground (big
  // triangles are cut along the terrain grid so roads and fields drape over it); with an anchor
  // set, everything is lifted by that one height instead (a building stays level).
  constructor(){ this.parts = new Map(); this.ground = null; this.normal = null; this._nrm = null; this.anchor = null; this.grid = 10; this.gx0 = 0; this.gz0 = 0; }
  // added in absolute heights: not lifted by the ground or the anchor
  raw(fn){ const k = this._raw; this._raw = true; fn(); this._raw = k; }
  // a rigid thing (a box, a post) stands on the ground under its middle instead of bending over it
  rigid(x, z, fn){ const k = this.anchor; if (this.ground && k === null && !this._raw) this.anchor = this.ground(x, z); fn(); this.anchor = k; }
  lift(x, z){ return this.anchor !== null ? this.anchor : this.ground ? this.ground(x, z) : 0; }
  part(mat){ let p = this.parts.get(mat); if (!p){ p = { pos: [], nrm: [], uv: [], col: [] }; this.parts.set(mat, p); } return p; }
  // a triangle; flips it if its face doesn't point along `want` (when given)
  tri(mat, a, b, c, ua, ub, uc, want){
    if (this.ground && this.anchor === null && !this._raw) return this.drape(mat, [[...a, ...ua], [...b, ...ub], [...c, ...uc]], want);
    if (this.anchor !== null && !this._raw){ const y = this.anchor; a = [a[0], a[1] + y, a[2]]; b = [b[0], b[1] + y, b[2]]; c = [c[0], c[1] + y, c[2]]; }
    _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); _b.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    _n.crossVectors(_a, _b);
    let N = this._nrm;
    if (want && _n.x * want[0] + _n.y * want[1] + _n.z * want[2] < 0){ [b, c] = [c, b]; [ub, uc] = [uc, ub]; _n.negate(); if (N) N = [N[0], N[2], N[1]]; }
    _n.normalize();
    const p = this.part(mat);
    p.pos.push(...a, ...b, ...c); p.uv.push(...ua, ...ub, ...uc);
    if (N) p.nrm.push(...N[0], ...N[1], ...N[2]);
    else for (let i = 0; i < 3; i++) p.nrm.push(_n.x, _n.y, _n.z);
  }
  // a convex polygon (corners [x, y, z, u, v]) laid over the ground: cut along the terrain grid's lines
  // (columns, rows and each cell's diagonal) so every piece lies inside one flat terrain triangle, and
  // lifting its corners keeps it exactly parallel to the ground (no layer pokes through another)
  drape(mat, poly, want){
    const G = this.grid, X0 = this.gx0, Z0 = this.gz0;
    let polys = cut([poly], (p) => (p[0] - X0) / G);
    polys = cut(polys, (p) => (p[2] - Z0) / G);
    polys = cut(polys, (p) => (p[0] - X0 + p[2] - Z0) / G);
    // a surface lying flat (facing up) takes the ground's own smooth normals
    const flat = this.normal && want && want[1] > 0.99 && Math.abs(poly[0][1] - poly[1][1]) + Math.abs(poly[0][1] - poly[2][1]) < 1e-6;
    this._raw = true;
    for (const P of polys){
      const L = P.map((p) => [p[0], p[1] + this.ground(p[0], p[2]), p[2]]);
      for (let i = 1; i + 1 < P.length; i++){
        const A = P[0], B = P[i], C = P[i + 1];
        if (Math.abs((B[0] - A[0]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[0] - A[0])) < 1e-7 && Math.abs(B[1] - A[1]) + Math.abs(C[1] - A[1]) < 1e-6) continue;
        if (flat){ const n = this.normal; this._nrm = [n(A[0], A[2]), n(B[0], B[2]), n(C[0], C[2])]; }
        this.tri(mat, L[0], L[i], L[i + 1], [A[3], A[4]], [B[3], B[4]], [C[3], C[4]], want);
        this._nrm = null;
      }
    }
    this._raw = false;
  }
  quad(mat, a, b, c, d, ua, ub, uc, ud, want){
    if (this.ground && this.anchor === null && !this._raw && convex4(a, b, c, d)) return this.drape(mat, [[...a, ...ua], [...b, ...ub], [...c, ...uc], [...d, ...ud]], want);
    this.tri(mat, a, b, c, ua, ub, uc, want); this.tri(mat, a, c, d, ua, uc, ud, want); }
  // a box from its centre, size and turn about Y (UVs in metres times uvs)
  box(mat, x, y, z, sx, sy, sz, yaw = 0, uvs = 1){
    if (this.ground && this.anchor === null && !this._raw) return this.rigid(x, z, () => this.box(mat, x, y, z, sx, sy, sz, yaw, uvs));
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const P = (dx, dy, dz) => [x + dx * c + dz * s, y + dy, z - dx * s + dz * c];
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const v = [P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, hy, -hz), P(-hx, hy, -hz), P(-hx, -hy, hz), P(hx, -hy, hz), P(hx, hy, hz), P(-hx, hy, hz)];
    const N = (dx, dy, dz) => [dx * c + dz * s, dy, -dx * s + dz * c];
    const U = (a, b) => [a * uvs, b * uvs];
    this.quad(mat, v[4], v[5], v[6], v[7], U(0, 0), U(sx, 0), U(sx, sy), U(0, sy), N(0, 0, 1));
    this.quad(mat, v[1], v[0], v[3], v[2], U(0, 0), U(sx, 0), U(sx, sy), U(0, sy), N(0, 0, -1));
    this.quad(mat, v[5], v[1], v[2], v[6], U(0, 0), U(sz, 0), U(sz, sy), U(0, sy), N(1, 0, 0));
    this.quad(mat, v[0], v[4], v[7], v[3], U(0, 0), U(sz, 0), U(sz, sy), U(0, sy), N(-1, 0, 0));
    this.quad(mat, v[3], v[7], v[6], v[2], U(0, 0), U(sx, 0), U(sx, sz), U(0, sz), N(0, 1, 0));
    if (y - hy > 0.01) this.quad(mat, v[0], v[1], v[5], v[4], U(0, 0), U(sx, 0), U(sx, sz), U(0, sz), N(0, -1, 0));
  }
  // any three.js geometry, moved to (x, y, z) and merged in (spheres for globe lamps and the like)
  geo(mat, g, x, y, z){
    const G = g.index ? g.toNonIndexed() : g, P = G.attributes.position, N = G.attributes.normal, U = G.attributes.uv, p = this.part(mat);
    const dy = this.lift(x, z);
    for (let i = 0; i < P.count; i++){ p.pos.push(P.getX(i) + x, P.getY(i) + y + dy, P.getZ(i) + z); p.nrm.push(N.getX(i), N.getY(i), N.getZ(i)); p.uv.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0); }
    if (G !== g) G.dispose();
  }
  // a cylinder (or a cone when r1 = 0) standing on (x, y0, z)
  cyl(mat, x, y0, z, r0, r1, h, seg = 12, cap = true){
    if (this.ground && this.anchor === null && !this._raw) return this.rigid(x, z, () => this.cyl(mat, x, y0, z, r0, r1, h, seg, cap));
    for (let i = 0; i < seg; i++){
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const p = (a, r, y) => [x + Math.cos(a) * r, y, z + Math.sin(a) * r];
      const mid = (a0 + a1) / 2, out = [Math.cos(mid), (r0 - r1) / h, Math.sin(mid)];
      if (r1 > 0.001) this.quad(mat, p(a0, r0, y0), p(a1, r0, y0), p(a1, r1, y0 + h), p(a0, r1, y0 + h), [i / seg, 0], [(i + 1) / seg, 0], [(i + 1) / seg, 1], [i / seg, 1], out);
      else this.tri(mat, p(a0, r0, y0), p(a1, r0, y0), [x, y0 + h, z], [0, 0], [1, 0], [0.5, 1], out);
      if (cap && r1 > 0.001) this.tri(mat, [x, y0 + h, z], p(a0, r1, y0 + h), p(a1, r1, y0 + h), [0.5, 0.5], [0, 0], [1, 0], [0, 1, 0]);
    }
  }
  // a flat polygon at height y, facing up (or down), UVs in metres times uvs
  flat(mat, P, y, uvs = 1, down = false){
    const t = triangulate(P);
    for (const [i, j, k] of t){
      const a = P[i], b = P[j], c = P[k];
      this.tri(mat, [a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], [a[0] * uvs, a[1] * uvs], [b[0] * uvs, b[1] * uvs], [c[0] * uvs, c[1] * uvs], [0, down ? -1 : 1, 0]);
    }
  }
  // one wall from a to b (each [x, z]), y0..y1, facing `out` ([x, z]); UVs in bays (bay m) and storeys
  wall(mat, a, b, y0, y1, out, bay = 3.2, storey = 3.3, u0 = 0){
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    this.quad(mat, [a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]],
      [u0 / bay, y0 / storey], [(u0 + L) / bay, y0 / storey], [(u0 + L) / bay, y1 / storey], [u0 / bay, y1 / storey], [out[0], 0, out[1]]);
  }
  // a strip along a polyline (roads, paths), width w, at height y
  ribbon(mat, pts, w, y, uvs = 0.25){
    const n = pts.length; if (n < 2) return;
    const L = [], R = [];
    for (let i = 0; i < n; i++){
      const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      let nx = -dz, nz = dx, k = 1;
      if (i > 0 && i < n - 1){
        // miter, limited at sharp corners
        const d1x = p[0] - a[0], d1z = p[1] - a[1], l1 = Math.hypot(d1x, d1z) || 1;
        const n1x = -d1z / l1, n1z = d1x / l1;
        const dot = n1x * nx + n1z * nz; k = 1 / Math.max(0.5, dot);
      }
      L.push([p[0] + nx * w / 2 * k, p[1] + nz * w / 2 * k]); R.push([p[0] - nx * w / 2 * k, p[1] - nz * w / 2 * k]);
    }
    for (let i = 0; i < n - 1; i++){
      const a = L[i], b = L[i + 1], c = R[i + 1], d = R[i];
      this.quad(mat, [a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], [d[0], y, d[1]],
        [a[0] * uvs, a[1] * uvs], [b[0] * uvs, b[1] * uvs], [c[0] * uvs, c[1] * uvs], [d[0] * uvs, d[1] * uvs], [0, 1, 0]);
    }
    // round the ends of each segment a little at the joins (a disc), so bends have no gaps
    for (let i = 1; i < n - 1; i++){
      const a = pts[i - 1], p = pts[i], b = pts[i + 1];
      const t0 = Math.atan2(p[1] - a[1], p[0] - a[0]), t1 = Math.atan2(b[1] - p[1], b[0] - p[0]);
      let turn = Math.abs(t1 - t0); if (turn > Math.PI) turn = 2 * Math.PI - turn;
      if (turn > 0.17) this.disc(mat, p[0], p[1], w / 2, y, uvs);     // a nearly straight join needs none
    }
  }
  disc(mat, x, z, r, y, uvs = 0.25, seg = 10){
    if (this.ground && this.anchor === null && !this._raw){
      const P = []; for (let i = seg - 1; i >= 0; i--){ const a = (i / seg) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; P.push([px, y, pz, px * uvs, pz * uvs]); }
      return this.drape(mat, P, [0, 1, 0]);
    }
    for (let i = 0; i < seg; i++){
      const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
      const p = [x + Math.cos(a0) * r, y, z + Math.sin(a0) * r], q = [x + Math.cos(a1) * r, y, z + Math.sin(a1) * r];
      this.tri(mat, [x, y, z], p, q, [x * uvs, z * uvs], [p[0] * uvs, p[2] * uvs], [q[0] * uvs, q[2] * uvs], [0, 1, 0]);
    }
  }
  build(parent, { shadows = true, receive = true } = {}){
    const out = [];
    for (const [mat, p] of this.parts){
      if (!p.pos.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(p.nrm, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(p.uv, 2));
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat);
      m.castShadow = shadows; m.receiveShadow = receive; m.matrixAutoUpdate = false; m.updateMatrix();
      parent.add(m); out.push(m);
    }
    this.parts.clear();
    return out;
  }
}

// ---------- roofs over a rectangle (an oriented box from obb()) ----------
// gable: ridge along the long side; hip: four slopes. Returns the ridge height above the eaves.
export function roofRect(B, mat, ends, o, h, kind, pitch = 0.75, overhang = 0.4){
  const L = o.L + overhang, W = o.W + overhang, r = o.W * pitch;
  const P = (s, t, y) => [o.cx + o.ux * s + o.vx * t, y, o.cz + o.uz * s + o.vz * t];
  const U = (s, t) => [s * 0.25, t * 0.25];
  if (kind === 'gable'){
    const sl = Math.hypot(W, r);
    B.quad(mat, P(-L, -W, h), P(L, -W, h), P(L, 0, h + r), P(-L, 0, h + r), U(-L, 0), U(L, 0), U(L, sl), U(-L, sl), [-o.vx, 1, -o.vz]);
    B.quad(mat, P(L, W, h), P(-L, W, h), P(-L, 0, h + r), P(L, 0, h + r), U(L, 0), U(-L, 0), U(-L, sl), U(L, sl), [o.vx, 1, o.vz]);
    // the gable ends, in the wall's own material
    for (const s of [-1, 1]){
      const x = s * o.L;
      B.tri(ends, P(x, -o.W, h), P(x, o.W, h), P(x, 0, h + o.W * pitch), [0, h / 3.3], [2 * o.W / 3.2, h / 3.3], [o.W / 3.2, (h + r) / 3.3], [o.ux * s, 0, o.uz * s]);
    }
    // the underside of the eaves
    B.quad(mat, P(-L, -W, h - 0.02), P(L, -W, h - 0.02), P(L, -o.W, h - 0.02), P(-L, -o.W, h - 0.02), U(0, 0), U(1, 0), U(1, 1), U(0, 1), [0, -1, 0]);
    B.quad(mat, P(-L, W, h - 0.02), P(L, W, h - 0.02), P(L, o.W, h - 0.02), P(-L, o.W, h - 0.02), U(0, 0), U(1, 0), U(1, 1), U(0, 1), [0, -1, 0]);
    return r;
  }
  // hip
  const rl = Math.max(0, L - W);
  const sl = Math.hypot(W, r);
  B.quad(mat, P(-L, -W, h), P(L, -W, h), P(rl, 0, h + r), P(-rl, 0, h + r), U(-L, 0), U(L, 0), U(rl, sl), U(-rl, sl), [-o.vx, 1, -o.vz]);
  B.quad(mat, P(L, W, h), P(-L, W, h), P(-rl, 0, h + r), P(rl, 0, h + r), U(L, 0), U(-L, 0), U(-rl, sl), U(rl, sl), [o.vx, 1, o.vz]);
  B.tri(mat, P(L, -W, h), P(L, W, h), P(rl, 0, h + r), U(-W, 0), U(W, 0), U(0, sl), [o.ux, 1, o.uz]);
  B.tri(mat, P(-L, W, h), P(-L, -W, h), P(-rl, 0, h + r), U(-W, 0), U(W, 0), U(0, sl), [-o.ux, 1, -o.uz]);
  B.quad(mat, P(-L, -W, h - 0.02), P(L, -W, h - 0.02), P(L, W, h - 0.02), P(-L, W, h - 0.02), U(0, 0), U(1, 0), U(1, 1), U(0, 1), [0, -1, 0]);
  return r;
}

// offset an outline inward by d (each corner moved along its bisector; fine for the gentle insets of a
// mansard or a parapet)
export function inset(P, d){
  const cw = areaXZ(P) > 0, n = P.length, out = [];
  for (let i = 0; i < n; i++){
    const a = P[(i - 1 + n) % n], p = P[i], b = P[(i + 1) % n];
    const e1 = norm2(p[0] - a[0], p[1] - a[1]), e2 = norm2(b[0] - p[0], b[1] - p[1]);
    // inward normals
    const s = cw ? 1 : -1;
    const n1 = [-e1[1] * s, e1[0] * s], n2 = [-e2[1] * s, e2[0] * s];
    let bx = n1[0] + n2[0], bz = n1[1] + n2[1]; const bl = Math.hypot(bx, bz) || 1; bx /= bl; bz /= bl;
    const k = Math.min(3, 1 / Math.max(0.3, bx * n1[0] + bz * n1[1]));
    out.push([p[0] + bx * d * k, p[1] + bz * d * k]);
  }
  return out;
}
function norm2(x, z){ const l = Math.hypot(x, z) || 1; return [x / l, z / l]; }
// outward normal of edge a→b of an outline
export function outward(P, a, b){
  const cw = areaXZ(P) > 0, e = norm2(b[0] - a[0], b[1] - a[1]);
  return cw ? [e[1], -e[0]] : [-e[1], e[0]];
}
