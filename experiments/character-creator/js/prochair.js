// Hair styles made here rather than by MakeHuman's artists (there are no CC0 spikes or mohawks):
// cone-shaped spikes rooted in the scalp. They're built in the same form as MakeHuman's fitted parts
// (each vertex = a body vertex + an offset that stretches with the head), so they follow every head
// shape, grow with the head, and move with the head bone, like any other hair.
import { rng } from './util.js';

// every spiked style: which part of the scalp, how many, how long, which way they lean
const STYLES = {
  spiky: { label: 'Spiky', spacing: 0.017, len: [0.035, 0.06], radius: 0.0125, up: 0.55, back: 0.18, strip: null, under: 'short04' },
  mohawk: { label: 'Mohawk', spacing: 0.0085, len: [0.075, 0.1], radius: 0.016, up: 0.3, back: 0.22, strip: 0.014, flat: 0.5, under: null },
  liberty: { label: 'Liberty spikes', spacing: 0.024, len: [0.11, 0.15], radius: 0.012, up: 0.6, back: 0.1, strip: null, under: 'short04' },
};
export const UNDER = Object.fromEntries(Object.entries(STYLES).map(([k, v]) => [k, v.under]));

export function makeSpikedHair(base){
  const P = base.pos, rv = base.bodyRV, N = base.meta.vertexCount;
  const bones = base.meta.bones.map((b) => b[0]), head = bones.indexOf('head');
  // scalp: body vertices that move only with the head, above the eyes, not the face
  const eyes = [...base.eyeL, ...base.eyeR];
  let eyeY = 0, eyeZ = 0; for (const v of eyes){ eyeY += P[v * 3 + 1]; eyeZ += P[v * 3 + 2]; } eyeY /= eyes.length; eyeZ /= eyes.length;
  const isBody = new Uint8Array(N); for (const v of rv) isBody[v] = 1;
  const headW = (v) => { let w = 0; for (let k = 0; k < 4; k++) if (base.skinIndex[v * 4 + k] === head) w += base.skinWeight[v * 4 + k]; return w; };
  const headVerts = [];
  let cx = 0, cy = 0, cz = 0;
  for (let v = 0; v < N; v++) if (isBody[v] && headW(v) > 0.98){ headVerts.push(v); cx += P[v * 3]; cy += P[v * 3 + 1]; cz += P[v * 3 + 2]; }
  cx /= headVerts.length; cy /= headVerts.length; cz /= headVerts.length;
  // the rest pose's normals
  const nrm = new Float32Array(N * 3), I = base.bodyIndex;
  for (let t = 0; t < I.length; t += 3){
    const a = rv[I[t]] * 3, b = rv[I[t + 1]] * 3, c = rv[I[t + 2]] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const o of [a, b, c]){ nrm[o] += nx; nrm[o + 1] += ny; nrm[o + 2] += nz; }
  }
  const scalp = headVerts.filter((v) => {
    const y = P[v * 3 + 1] - eyeY, z = P[v * 3 + 2] - eyeZ;
    // above the forehead's hairline in front, above the ears at the sides, down to the nape behind
    return y > 0.045 + Math.max(0, z + 0.03) * 0.9 && y > -0.02 - Math.max(0, -z - 0.05) * 0.8;
  });
  // the head's size, for stretching the offsets (as MakeHuman's own hair does)
  const ext = (k, f) => scalp.concat(headVerts).reduce((best, v) => (f(P[v * 3 + k], P[best * 3 + k]) ? v : best));
  const sx = [ext(0, (a, b) => a > b), ext(0, (a, b) => a < b)], sy = [ext(1, (a, b) => a > b), ext(1, (a, b) => a < b)], sz = [ext(2, (a, b) => a > b), ext(2, (a, b) => a < b)];
  const scale = { x: [sx[0], sx[1], Math.abs(P[sx[0] * 3] - P[sx[1] * 3])], y: [sy[0], sy[1], Math.abs(P[sy[0] * 3 + 1] - P[sy[1] * 3 + 1])], z: [sz[0], sz[1], Math.abs(P[sz[0] * 3 + 2] - P[sz[1] * 3 + 2])] };
  const out = [];
  for (const [id, S] of Object.entries(STYLES)){
    const r = rng(id.length * 7919 + 13);
    // spread the roots out: shuffle the scalp, keep those far enough from the ones already kept
    const cand = scalp.filter((v) => !S.strip || Math.abs(P[v * 3] - cx) < S.strip).sort(() => r() - 0.5);
    const roots = [];
    for (const v of cand){
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
      if (roots.every((u) => (P[u * 3] - x) ** 2 + (P[u * 3 + 1] - y) ** 2 + (P[u * 3 + 2] - z) ** 2 > S.spacing * S.spacing)) roots.push(v);
    }
    const refs = [], w = [], off = [], uv = [], index = [];
    const K = 7;   // sides of each cone
    for (const v of roots){
      const px = P[v * 3], py = P[v * 3 + 1], pz = P[v * 3 + 2];
      let nx = nrm[v * 3], ny = nrm[v * 3 + 1], nz = nrm[v * 3 + 2];
      const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
      // lean: out of the scalp, then up and a little back, with a little randomness
      let dx = nx + (r() - 0.5) * 0.3, dy = ny + S.up, dz = nz - S.back + (r() - 0.5) * 0.3;
      if (S.strip){ dx *= 0.15; }
      const dl = Math.hypot(dx, dy, dz); dx /= dl; dy /= dl; dz /= dl;
      const len = S.len[0] + r() * (S.len[1] - S.len[0]);
      // tallest along the middle of a mohawk, lower at its front and back
      const L = S.strip ? len * (0.72 + 0.28 * Math.max(0, 1 - Math.abs((py - cy) - 0.03) / 0.1)) : len;
      // a frame round the spike's axis
      let ax = Math.abs(dy) < 0.9 ? 0 : 1, ay = Math.abs(dy) < 0.9 ? 1 : 0, az = 0;
      let ux = ay * dz - az * dy, uy = az * dx - ax * dz, uz = ax * dy - ay * dx; const ul = Math.hypot(ux, uy, uz); ux /= ul; uy /= ul; uz /= ul;
      const wx = dy * uz - dz * uy, wy = dz * ux - dx * uz, wz = dx * uy - dy * ux;
      const start = refs.length / 3;
      // rings: sunk into the scalp, the base, two thirds up (a little bent), then the tip
      const rings = [[-0.006, S.radius * 0.9], [0.0, S.radius], [L * 0.6, S.radius * 0.45], [L, 0]];
      rings.forEach(([h, rad], ri) => {
        const bend = ri >= 2 ? (ri - 1) * 0.004 : 0;
        for (let k = 0; k <= K; k++){
          const a = k / K * Math.PI * 2, ca = Math.cos(a) * (S.flat || 1), sa = Math.sin(a);
          const ox = dx * h + (ux * ca + wx * sa) * rad - nz * 0 + 0, oy = dy * h + (uy * ca + wy * sa) * rad + bend, oz = dz * h + (uz * ca + wz * sa) * rad - bend;
          refs.push(v, v, v); w.push(1, 0, 0); off.push(ox * 10, oy * 10, oz * 10);   // (offsets are in decimetres, as MakeHuman's)
          uv.push(k / K, ri / 3);
        }
      });
      for (let ri = 0; ri < 3; ri++) for (let k = 0; k < K; k++){
        const a = start + ri * (K + 1) + k, b = a + 1, c = a + K + 1, d = c + 1;
        index.push(a, c, b, b, c, d);
      }
    }
    out.push({ kind: 'hair', id, label: S.label, key: 'proc-' + id, scale, tex: {}, del: null, zDepth: 60, alpha: false, gray: 0.25, proc: true,
      refs: Uint16Array.from(refs), w: Float32Array.from(w), off: Float32Array.from(off), uv: Float32Array.from(uv), index: Uint32Array.from(index) });
  }
  return out;
}
