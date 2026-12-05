// Builds the town from the map data: the ground, Peddie Lake, the roads and paths, every building
// (walls with windows, roofs, doors, porches, signs), the landmarks (the chapel's steeple, Annenberg
// Hall's columns, Longstreet's dome, the Octagon House, the Samuel Sloan House), trees, and the
// insides of the chapel, the dining hall and the dorms. Also the walking grid: which half-metre squares
// you can walk on.
import * as THREE from 'three';
import { BUILDINGS, ROADS, AREAS, BOUNDS } from './campus-data.js';
import { INFO, EXTRA, NOT_IN_1982 } from './places.js';
import { Builder, toPts, areaXZ, inPoly, centroid, distToPoly, obb, roofRect, inset, outward, triangulate } from './build.js';
import { mat, tex, QA } from './textures.js';
import { rng, textCanvas } from './util.js';
import { buildInterior, chapelEnd, CHAPEL_PITCH } from './interiors.js';
import { heightAt, normalAt, GRID } from './terrain.js';

// ---------- the walking grid ----------
export const CELL = 0.5;
export const BLOCK = 1, PAVED = 2, WATER = 4, INDOOR = 8, NOTREE = 16, FIELD = 32;
const GX0 = BOUNDS.x0 - 40, GZ0 = BOUNDS.z0 - 40, GW = Math.ceil((BOUNDS.x1 - BOUNDS.x0 + 80) / CELL), GH = Math.ceil((BOUNDS.z1 - BOUNDS.z0 + 80) / CELL);
export const grid = new Uint8Array(GW * GH);
export const LIMITS = { x0: GX0 + 2, z0: GZ0 + 2, x1: GX0 + GW * CELL - 2, z1: GZ0 + GH * CELL - 2 };
export function cellAt(x, z){
  const i = Math.floor((x - GX0) / CELL), j = Math.floor((z - GZ0) / CELL);
  if (i < 0 || j < 0 || i >= GW || j >= GH) return BLOCK;
  return grid[j * GW + i];
}
function mark(x, z, bits){ const i = Math.floor((x - GX0) / CELL), j = Math.floor((z - GZ0) / CELL); if (i >= 0 && j >= 0 && i < GW && j < GH) grid[j * GW + i] |= bits; }
function clear(x, z, bits){ const i = Math.floor((x - GX0) / CELL), j = Math.floor((z - GZ0) / CELL); if (i >= 0 && j >= 0 && i < GW && j < GH) grid[j * GW + i] &= ~bits; }
// fill a polygon (cell centres inside it)
function fillPoly(P, bits, unset = false){
  let z0 = 1e9, z1 = -1e9; for (const p of P){ z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
  const j0 = Math.max(0, Math.floor((z0 - GZ0) / CELL)), j1 = Math.min(GH - 1, Math.ceil((z1 - GZ0) / CELL));
  for (let j = j0; j <= j1; j++){
    const z = GZ0 + (j + 0.5) * CELL, xs = [];
    for (let k = 0, m = P.length - 1; k < P.length; m = k++){
      const a = P[k], b = P[m];
      if ((a[1] > z) !== (b[1] > z)) xs.push(a[0] + (z - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2){
      const i0 = Math.max(0, Math.ceil((xs[k] - GX0) / CELL - 0.5)), i1 = Math.min(GW - 1, Math.floor((xs[k + 1] - GX0) / CELL - 0.5));
      for (let i = i0; i <= i1; i++){ if (unset) grid[j * GW + i] &= ~bits; else grid[j * GW + i] |= bits; }
    }
  }
}
// mark the cells along a line (a wall), a little wider than a cell so you can't squeeze through corners
export function markLine(a, b, bits, r = 0.15){
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 0.15));
  for (let k = 0; k <= n; k++){
    const x = a[0] + (b[0] - a[0]) * k / n, z = a[1] + (b[1] - a[1]) * k / n;
    mark(x - r, z - r, bits); mark(x + r, z - r, bits); mark(x - r, z + r, bits); mark(x + r, z + r, bits); mark(x, z, bits);
  }
}
function markDisc(x, z, r, bits){ for (let dz = -r; dz <= r; dz += CELL * 0.8) for (let dx = -r; dx <= r; dx += CELL * 0.8) if (dx * dx + dz * dz <= r * r) mark(x + dx, z + dz, bits); }
// where your feet are: the ground outside, the floor inside a building (each one is level, at the height
// of the ground at its door)
const floors = [];
export function groundY(x, z){
  if (cellAt(x, z) & INDOOR) for (const f of floors) if (x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1 && inPoly(x, z, f.P)) return f.y;
  return heightAt(x, z);
}
export { heightAt };
// can you stand here? (a circle of radius r)
export function walkable(x, z, r = 0.25){
  for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]){
    const c = cellAt(x + dx, z + dz);
    if (c & BLOCK) return false;
    if ((c & WATER) && !(c & PAVED)) return false;
  }
  return true;
}

// ---------- heights of the ground layers (at least 1 cm apart, so nothing flickers) ----------
const Y = { wood: 0.02, wetland: 0.02, grass: 0.015, pitch: 0.03, track: 0.04, water: 0.025, pool: 0.05, parking: 0.05, walk: 0.06, road: 0.07, line: 0.08, path: 0.09 };

export const places = [];     // every named thing you can go to: { name, title, kind, x, z, yaw, poly, info, door }
export const named = [];      // buildings with polygons, for "which building is this?"

// the year the game is set in: 1982 (the 1980s, as in the class of 1982's photos) or today
export let YEAR = 1982;
export const builtBy = (name) => { const i = INFO[name]; if (!i) return true; const since = YEAR < 2000 && i.y1982 && i.y1982.since || i.since; return !since || since <= YEAR; };
// an unnamed building on today's map that wasn't there in the game's year
export const notYet = (P) => YEAR < 2000 && NOT_IN_1982.some(([x, z]) => inPoly(x, z, P));
export function buildWorld(scene, opts = {}){
  YEAR = opts.year || 1982;
  const root = new THREE.Group(); scene.add(root);
  const B = new Builder();
  B.ground = heightAt; B.normal = normalAt; B.grid = GRID.step; B.gx0 = GRID.x0; B.gz0 = GRID.z0;
  const R = rng(1864);
  // the ground
  // in tiles, not one huge square: a triangle kilometres across loses depth precision, and the roads
  // 7 cm above it flickered and vanished when seen from eye height
  // squares lined up with the terrain grid, so each is cut only along the cells' diagonals
  const grass = mat('grass'), T = GRID.step * 3;
  const X0 = GRID.x0 + Math.floor((BOUNDS.x0 - 200 - GRID.x0) / T) * T, Z0 = GRID.z0 + Math.floor((BOUNDS.z0 - 200 - GRID.z0) / T) * T;
  const X1 = GRID.x0 + Math.ceil((BOUNDS.x1 + 200 - GRID.x0) / T) * T, Z1 = GRID.z0 + Math.ceil((BOUNDS.z1 + 200 - GRID.z0) / T) * T;
  for (let x = X0; x < X1; x += T) for (let z = Z0; z < Z1; z += T) B.flat(grass, [[x, z], [x + T, z], [x + T, z + T], [x, z + T]], -0.04, 1 / 6);
  // and farther out, bigger squares a little lower, out to the fog
  const F = 1400, S = 200;
  B.grid = S;                         // far away, in the fog: cut coarsely
  for (let x = X0 - F; x < X1 + F; x += S) for (let z = Z0 - F; z < Z1 + F; z += S){
    if (x >= X0 && x + S <= X1 && z >= Z0 && z + S <= Z1) continue;
    const cx0 = Math.max(x, X0), cx1 = Math.min(x + S, X1), cz0 = Math.max(z, Z0), cz1 = Math.min(z + S, Z1);
    if (cx0 < cx1 && cz0 < cz1){
      // this big square overlaps the near tiles: draw only the parts outside them
      for (const [a0, a1, b0, b1] of [[x, cx0, z, z + S], [cx1, x + S, z, z + S], [cx0, cx1, z, cz0], [cx0, cx1, cz1, z + S]]) if (a1 > a0 && b1 > b0) B.flat(grass, [[a0, b0], [a1, b0], [a1, b1], [a0, b1]], -0.04, 1 / 6);
    } else B.flat(grass, [[x, z], [x + S, z], [x + S, z + S], [x, z + S]], -0.04, 1 / 6);
  }
  B.grid = GRID.step;

  // ---- areas: water, fields, parking, woods ----
  const waters = [];
  for (const a of AREAS){
    const P = toPts(a.p);
    const kind = a.k;
    if (kind === 'water'){ B.flat(mat('water', { roughness: 0.18, metalness: 0.1, color: 0xb8d0d8 }), P, Y.water, 1 / 12); fillPoly(P, WATER | NOTREE); waters.push(P); }
    else if (kind === 'pitch'){ B.flat(mat('pitch'), P, Y.pitch, 1 / 8); fillPoly(P, FIELD | NOTREE); }
    else if (kind === 'track'){ B.flat(mat('track'), P, Y.track, 1 / 4); fillPoly(P, FIELD | NOTREE); }
    else if (kind === 'parking'){ B.flat(mat('asphalt'), P, Y.parking, 1 / 4); fillPoly(P, PAVED | NOTREE); }
    else if (kind === 'pool'){ B.flat(mat('pool', { color: 0x4ab0d8, roughness: 0.2 }), P, Y.pool, 1); fillPoly(P, WATER | NOTREE); }
    else if (kind === 'wood' || kind === 'wetland'){ B.flat(mat('wood_floor_ground'), P, Y.wood, 1 / 6); a.P = P; }
  }

  // ---- roads and paths ----
  const asphalt = mat('asphalt'), walk = mat('path'), yellow = mat('line_yellow', { color: 0xe8c040, roughness: 0.7 });
  const streams = mat('water');
  for (const r of ROADS){
    const P = toPts(r.p);
    if (r.t === 'stream'){ B.ribbon(streams, P, r.w, Y.water + 0.005, 1 / 12); for (let i = 0; i + 1 < P.length; i++) markLine(P[i], P[i + 1], WATER | NOTREE, 1.2); continue; }
    const isRoad = !['footway', 'path', 'cycleway', 'steps', 'pedestrian'].includes(r.t);
    if (isRoad){
      B.ribbon(asphalt, P, r.w, Y.road, 0.25);
      // sidewalks along the town's streets (OpenStreetMap doesn't draw most of them)
      if (['primary', 'secondary', 'tertiary', 'residential'].includes(r.t)) B.ribbon(walk, P, r.w + 4, Y.walk, 0.25);
      if (['primary', 'secondary'].includes(r.t)){ B.ribbon(yellow, offsetLine(P, 0.12), 0.1, Y.line, 1); B.ribbon(yellow, offsetLine(P, -0.12), 0.1, Y.line, 1); }
    } else B.ribbon(walk, P, r.w, Y.path, 0.25);
    const w = isRoad && r.t !== 'service' ? r.w + 4 : r.w;
    for (let i = 0; i + 1 < P.length; i++) markLine(P[i], P[i + 1], PAVED | NOTREE, w / 2);
    if (r.n) r.P = P;
  }

  // ---- buildings ----
  const list = BUILDINGS.map((b, i) => ({ ...b, P: toPts(b.p), i }));
  for (const e of EXTRA){ list.push({ n: e.n, k: 'house', P: rectPts(e.x, e.z, e.w, e.d, e.rot), extra: e, i: list.length }); }
  // houses that the map doesn't have yet: fill gaps along the town's streets, so South Main Street
  // isn't empty on the side across from campus (marked as such on their panel)
  for (const b of fillerHouses(list, R)) list.push(b);
  const signs = new Signs();
  // is (x, z) inside some building other than b? (a door must not open into the house next door)
  const inOther = (b, x, z) => list.some((q) => q !== b && inPoly(x, z, q.P));
  for (const b of list){ building(B, b, signs, root, R, inOther); B.anchor = null; }

  // the quad, where Wilson Hall stood (1869–1978): a flagpole and a plaque
  flagpole(B, -95, 92, root);
  signs.add('Wilson Hall stood here', '1869–1978: dorm, dining hall, chapel, classrooms', -95, 98.5, Math.PI, 'plaque');
  places.push({ name: 'The Quad (Wilson Hall)', title: 'The Quad: where Wilson Hall stood', kind: 'landmark', x: -95, z: 101, yaw: 0, info: { blurb: 'Wilson Hall, the school\'s first building, stood here from 1869 until it was pulled down in 1978: five storeys of Second Empire brick with a slate mansard roof and a belfry. It held dorm rooms, the dining hall, the library, classrooms, the chapel and a gym. Its bell is now in the Annenberg Hall lobby.' } });
  places.push({ name: 'Peddie Lake', title: 'Peddie Lake', kind: 'landmark', x: 70, z: -120, yaw: Math.PI / 2, info: { blurb: 'The lake between the campus and downtown Hightstown, held back by the dam at Main Street.' } });
  places.push({ name: 'Etra Road & South Main', title: 'Corner of Etra Road and South Main Street', kind: 'street', x: -248, z: 150, yaw: -Math.PI / 2, info: { blurb: 'The southwest corner of campus, with the houses around it.' } });
  places.push({ name: 'Downtown (Main Street)', title: 'Downtown Hightstown', kind: 'street', x: -40, z: -505, yaw: 0, info: { blurb: 'Main Street at the lake, where South Main Street begins. Peddie began in 1864 at the First Baptist Church on Main Street.' } });

  // ---- trees ----
  streetLife(B, R);
  plantTrees(root, list, R);
  signs.build(root);
  const meshes = B.build(root);
  for (const m of meshes) m.userData.static = true;
  return { root, meshes, places, named };
}

// a parallel line (for the road's yellow lines)
function offsetLine(P, d){
  return P.map((p, i) => {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
    let dx = b[0] - a[0], dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1;
    return [p[0] - dz / l * d, p[1] + dx / l * d];
  });
}
function rectPts(x, z, w, d, rot){
  const c = Math.cos(rot), s = Math.sin(rot);
  return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([a, b]) => [x + a * c + b * s, z - a * s + b * c]);
}

// ---------- one building ----------
const WALL_STYLES = ['clapboard_white', 'clapboard_cream', 'clapboard_yellow', 'clapboard_grey', 'clapboard_blue', 'clapboard_green', 'clapboard_red', 'clapboard_white', 'clapboard_brown', 'clapboard_yellow'];
function building(B, b, signs, root, R, inOther){
  let info = b.n && INFO[b.n] || (b.extra || null) || {};
  // the campus as it was in the game's year: older names and looks, and nothing built after it
  if (YEAR < 2000 && info.y1982) info = { ...info, ...info.y1982 };
  if (info.since && info.since > YEAR) return;
  if (!b.n && notYet(b.P)) return;
  if (info.special === 'octagon'){
    const [cx, cz] = centroid(b.P), oct = [];
    for (let i = 0; i < 8; i++){ const a = -(i / 8) * Math.PI * 2 + Math.PI / 8; oct.push([cx + Math.cos(a) * 6.6, cz + Math.sin(a) * 6.6]); }
    b.P = oct;
  }
  const P = b.P, A = Math.abs(areaXZ(P));
  if (A < 6) return;
  // each building stands level at the height of the ground at its door (worked out below); its
  // foundation shows where the ground falls away
  const o = obb(P), rect = A / o.area;
  const kind = info.kind || (b.k === 'house' || b.k === 'detached' || b.k === 'residential' ? 'house' : b.k === 'garage' || b.k === 'shed' ? 'shed' : b.k === 'apartments' ? 'apartments' : b.k === 'dormitory' ? 'dorm' : b.k === 'school' ? 'academic' : b.k === 'church' ? 'church' : A < 330 ? 'house' : 'town');
  let style = info.style, roof = info.roof, lv = info.lv || +b.lv || 0, storey = info.storey || 3.3;
  if (!style){
    if (kind === 'house'){ style = WALL_STYLES[(b.i * 7) % WALL_STYLES.length]; }
    else if (kind === 'shed'){ style = 'clapboard_grey'; }
    else if (kind === 'apartments'){ style = 'brick_tan'; }
    else if (kind === 'dorm' || kind === 'academic'){ style = 'brick_windows'; }
    else style = A > 1500 ? 'panel' : 'brick_dark';
  }
  if (!lv) lv = kind === 'shed' ? 1 : kind === 'house' ? 2 : A > 2500 ? 1 : 2;
  if (kind === 'house' || kind === 'shed') storey = 2.9;
  if (A > 2500 && !info.lv){ storey = 6; }
  if (!roof) roof = kind === 'house' || kind === 'shed' ? (rect > 0.78 ? 'gable' : 'mansard') : kind === 'church' ? 'gable' : A > 1200 ? 'flat' : rect > 0.8 ? 'hip' : 'flat';
  // a gable or hip roof covers the outline's bounding rectangle, so on an L-shaped or ragged outline it
  // would hang in the air past the walls: those get a mansard, which follows the outline
  if ((roof === 'gable' || roof === 'hip') && rect < 0.9) roof = rect < 0.55 && kind !== 'house' ? 'flat' : 'mansard';
  // a sliver of height per building, so two that touch never share a roof plane
  const h = lv * storey + (b.i % 7) * 0.035;
  const wallMat = mat(style), bay = info.bay || (info.special === 'chapel' ? 4.2 : kind === 'house' || kind === 'shed' ? 3.6 : style === 'panel' ? 8 : 3.4);
  const enter = info.enter && !b.filler;
  const roofMat = kind === 'house' && b.i % 3 === 1 ? mat('slate') : kind === 'house' || kind === 'shed' ? mat('shingle') : mat('slate');

  // which side faces the street or a path: the door goes there
  const door = doorEdge(P);
  const doorN = door ? outward(P, P[door.k], P[(door.k + 1) % P.length]) : null;
  let lowest = 1e9; for (const q of P) lowest = Math.min(lowest, heightAt(q[0], q[1]));
  const base = door ? heightAt((P[door.k][0] + P[(door.k + 1) % P.length][0]) / 2 + doorN[0] * 1.5, (P[door.k][1] + P[(door.k + 1) % P.length][1]) / 2 + doorN[1] * 1.5) : heightAt(...centroid(P));
  B.anchor = base;
  // 337 South Main Street is drawn from the user's photo, and the other houses along South Main (many of
  // them Victorian, the user says) as variations on it
  const vic = !door ? null : info.special === 'queenanne' ? { colour: info.colour || 'lavender', HW: 5.5, D: 12, bay: true, tip: true }
    : kind === 'house' && !info.special && A > 60 && nearSouthMain(o.cx, o.cz) ? victorianVariant(b.i, P, doorN, info) : null;
  const qa = vic ? victorian(B, P, doorN, roofMat, vic) : null;
  let interior = null;
  if (enter){
    interior = buildInterior(B, b, info, { P, o, h, storey, wallMat, bay, door, blocked: (x, z) => inOther(b, x, z) });
    if (!interior) fillPoly(P, BLOCK | NOTREE);
  } else if (!qa){
    let u = 0;
    for (let k = 0; k < P.length; k++){
      const a = P[k], c = P[(k + 1) % P.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
      B.wall(wallMat, a, c, 0, h, outward(P, a, c), bay, storey, u); u += L;
    }
    fillPoly(P, BLOCK | NOTREE);
  }
  fillPoly(inset(P, -3), NOTREE);
  if (interior){ let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const q of P){ x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); } floors.push({ P, y: base, x0, x1, z0, z1 }); }
  // the foundation, down to the ground on the low side
  if (lowest < base - 0.02){
    const found = mat('foundation', { tex: 'brick_plain', color: 0xa89888 }), Q = qa ? qa.main : P;
    for (let k = 0; k < Q.length; k++){ const a = Q[k], c = Q[(k + 1) % Q.length]; B.wall(found, a, c, lowest - base - 0.3, 0, outward(Q, a, c), 2, 1); }
  }

  // the roof
  const plain = style.startsWith('brick') ? mat('brick_plain') : wallMat;
  let top = h;
  if (qa) top = qa.top;
  else if (info.special === 'octagon') pyramidRoof(B, P, h, roofMat, 2.2, true);
  else if (roof === 'gable' || roof === 'hip') top = h + roofRect(B, roofMat, gableMat(style), o, h, roof, info.kind === 'chapel' ? CHAPEL_PITCH : kind === 'house' ? 0.8 : 0.55);
  else if (roof === 'mansard') top = kind === 'house' || kind === 'shed' ? mansard(B, P, h, roofMat, 1.6, 2.2) : mansard(B, P, h, roofMat, 2.6, 3.6);
  else flatRoof(B, P, h, plain, kind === 'house');

  // the door, a step, maybe a porch
  if (qa){ door.x = qa.door.x; door.z = qa.door.z; door.yaw = qa.door.yaw; }
  else if (door && !enter){
    const [a, c] = [P[door.k], P[(door.k + 1) % P.length]], n = outward(P, a, c);
    const t = 0.5, x = a[0] + (c[0] - a[0]) * t, z = a[1] + (c[1] - a[1]) * t;
    const yaw = Math.atan2(n[0], n[1]);
    B.box(mat(kind === 'house' ? 'door_white' : 'door'), x + n[0] * 0.04, 1.2, z + n[1] * 0.04, kind === 'house' ? 1.0 : 1.8, 2.4, 0.06, yaw, 1);
    if (kind === 'house' && (info.porch || (b.i % 3 === 0 && door.L > 6))) porch(B, a, c, n, Math.min(door.L - 1, 7), h);
    else B.box(mat('step', { color: 0xb0aaa0 }), x + n[0] * 0.5, 0.1, z + n[1] * 0.5, kind === 'house' ? 1.6 : 2.6, 0.2, 0.9, yaw, 1);
    door.x = x + n[0] * 3; door.z = z + n[1] * 3; door.yaw = yaw;
  } else if (door && interior){ door.x = interior.door.x; door.z = interior.door.z; door.yaw = interior.door.yaw; }

  if (info.drive && door) driveway(B, qa ? qa.main : P, doorN, qa ? mat('qa_garage_' + (info.colour || 'lavender'), { tex: 'qa_scale_plain_' + (info.colour || 'lavender') }) : kind === 'house' ? gableMat(style) : wallMat, roofMat);

  // landmarks
  if (info.special === 'chapel') steeple(B, P, o, h);
  if (info.special === 'temple') templeFront(B, P, h);
  if (info.special === 'dome') dome(B, P, h);
  if (info.special === 'cupola') cupola(B, o.cx, o.cz, top, 1.4);
  if (info.special === 'octagon') porchRing(B, P, 2.2, 3.0);
  if (info.special === 'sloan'){ sloanHouse(B, P, o, h); }

  // a sign, the list of places
  if (b.n){
    const title = info.title || b.n;
    const d = door || { x: o.cx, z: o.cz, yaw: 0 };
    if (qa){ signs.add(title, '', qa.sign[0], qa.sign[1], qa.sign[2]); markDisc(qa.sign[0], qa.sign[1], 0.3, BLOCK); }
    else if (door){
      const [a, c] = [P[door.k], P[(door.k + 1) % P.length]], n = outward(P, a, c);
      const sx = (a[0] + c[0]) / 2 + n[0] * (enter ? 4.2 : 3.2) + (c[0] - a[0]) / door.L * 2.6, sz = (a[1] + c[1]) / 2 + n[1] * (enter ? 4.2 : 3.2) + (c[1] - a[1]) / door.L * 2.6;
      signs.add(title, info.since ? 'Built ' + info.since : kind === 'dorm' ? 'Dormitory' : '', sx, sz, Math.atan2(n[0], n[1]));
      markDisc(sx, sz, 0.3, BLOCK);
    }
    const place = { name: b.n, title, kind, x: d.x, z: d.z, yaw: d.yaw, poly: P, info, interior, h };
    places.push(place); named.push(place);
  } else if (b.filler || b.k === 'house' || b.no){
    named.push({ name: b.no ? `${b.no} ${b.st || ''}`.trim() : 'House', title: b.no ? `${b.no} ${b.st || ''}`.trim() : b.filler ? 'A house (placeholder)' : 'A house', kind, poly: P, filler: b.filler,
      info: { blurb: b.filler ? 'The map data has no buildings on this stretch yet, so this house stands in for the real ones. Send a photo or a memory of what was here and it can be made right.' : 'A house in Hightstown.' } });
  }
}

// the same wall without windows, for gable ends
function gableMat(style){
  if (style.startsWith('clapboard')) return mat(style + '_plain', { tex: style.replace('clapboard', 'siding') });
  if (style.startsWith('brick')) return mat('brick_plain');
  return mat(style);
}
// the edge nearest a road or path (and long enough for a door)
function doorEdge(P){
  let best = null;
  for (let k = 0; k < P.length; k++){
    const a = P[k], c = P[(k + 1) % P.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (L < 3) continue;
    const n = outward(P, a, c), mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2;
    let d = 40;
    for (let s = 1; s < 40; s += 1){ if (cellAt(mx + n[0] * s, mz + n[1] * s) & PAVED){ d = s; break; } }
    const score = d - Math.min(L, 12) * 0.15;
    if (!best || score < best.score) best = { k, L, score, d };
  }
  return best;
}

function flatRoof(B, P, h, plain, low){
  B.flat(mat('flatroof'), P, h + (low ? 0 : 0.3), 1 / 4);
  if (!low){
    // parapet: a short wall above the roof all round, and its top
    for (let k = 0; k < P.length; k++){ const a = P[k], c = P[(k + 1) % P.length]; B.wall(plain, a, c, h, h + 0.7, outward(P, a, c), 3.4, 3.3); }
    const I = inset(P, 0.3);
    for (let k = 0; k < P.length; k++){
      const a = P[k], c = P[(k + 1) % P.length], ia = I[k], ic = I[(k + 1) % P.length];
      B.quad(mat('coping', { color: 0xd8d0c0 }), [a[0], h + 0.7, a[1]], [c[0], h + 0.7, c[1]], [ic[0], h + 0.7, ic[1]], [ia[0], h + 0.7, ia[1]], [0, 0], [1, 0], [1, 1], [0, 1], [0, 1, 0]);
      B.wall(plain, ic, ia, h + 0.3, h + 0.7, outward(I, ic, ia).map((v) => -v), 3.4, 3.3);
    }
  }
}
// sloping sides that follow the outline (d metres in, rising by rise), then a flat top; returns the rise
function mansard(B, P, h, roofMat, d, rise){
  const I = inset(P, d);
  for (let k = 0; k < P.length; k++){
    const a = P[k], c = P[(k + 1) % P.length], ia = I[k], ic = I[(k + 1) % P.length], n = outward(P, a, c);
    const L = Math.hypot(c[0] - a[0], c[1] - a[1]);
    B.quad(roofMat, [a[0], h, a[1]], [c[0], h, c[1]], [ic[0], h + rise, ic[1]], [ia[0], h + rise, ia[1]], [0, 0], [L / 4, 0], [L / 4, 0.7], [0, 0.7], [n[0], 0.7, n[1]]);
  }
  B.flat(roofMat, I, h + rise, 1 / 4);
  return h + rise;
}
function pyramidRoof(B, P, h, roofMat, rise, lantern){
  const [cx, cz] = centroid(P);
  for (let k = 0; k < P.length; k++){
    const a = P[k], c = P[(k + 1) % P.length], n = outward(P, a, c);
    B.tri(roofMat, [a[0], h, a[1]], [c[0], h, c[1]], [cx, h + rise, cz], [0, 0], [1, 0], [0.5, 1], [n[0], 1, n[1]]);
  }
  if (lantern){
    // the glazed lantern on top of the Octagon House
    const lp = []; for (let i = 0; i < 8; i++){ const a = i / 8 * Math.PI * 2 + Math.PI / 8; lp.push([cx + Math.cos(a) * 1.5, cz + Math.sin(a) * 1.5]); }
    for (let k = 0; k < 8; k++){ const a = lp[k], c = lp[(k + 1) % 8]; B.wall(mat('lantern_glass', { tex: 'clapboard_white', color: 0xffffff }), a, c, h + rise - 0.6, h + rise + 1.4, outward(lp, a, c), 1.2, 2.0); }
    pyramidRoof(B, lp, h + rise + 1.4, roofMat, 0.8, false);
  }
}
// a porch along one wall: floor, posts, a roof
function porch(B, a, c, n, len, h){
  const mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2, L = Math.hypot(c[0] - a[0], c[1] - a[1]);
  const ux = (c[0] - a[0]) / L, uz = (c[1] - a[1]) / L, depth = 2.4, yaw = Math.atan2(n[0], n[1]);
  const wood = mat('porch_white', { color: 0xf0ece4 });
  B.box(mat('porch_floor', { color: 0x8a7a68 }), mx + n[0] * depth / 2, 0.25, mz + n[1] * depth / 2, len, 0.5, depth, yaw, 1);
  for (const s of [-0.5, -0.17, 0.17, 0.5]){ const px = mx + ux * s * (len - 0.3) + n[0] * (depth - 0.2), pz = mz + uz * s * (len - 0.3) + n[1] * (depth - 0.2); B.box(wood, px, 1.65, pz, 0.18, 2.3, 0.18, yaw, 1); markDisc(px, pz, 0.2, BLOCK); }
  B.box(mat('shingle'), mx + n[0] * (depth / 2 + 0.1), 2.85, mz + n[1] * (depth / 2 + 0.1), len + 0.4, 0.14, depth + 0.4, yaw, 0.25);
  void h;
}
// a verandah all the way round (the Octagon House)
function porchRing(B, P, depth, y){
  const O = inset(P, -depth), wood = mat('porch_white', { color: 0xf0ece4 });
  B.flat(mat('porch_floor', { color: 0x8a7a68 }), O, 0.4, 1);
  for (let k = 0; k < P.length; k++){
    const a = P[k], c = P[(k + 1) % P.length], oa = O[k], oc = O[(k + 1) % P.length], n = outward(P, a, c);
    B.quad(mat('shingle'), [oa[0], y, oa[1]], [oc[0], y, oc[1]], [c[0], y + 0.6, c[1]], [a[0], y + 0.6, a[1]], [0, 0], [1, 0], [1, 1], [0, 1], [n[0], 1, n[1]]);
    B.quad(mat('soffit', { color: 0xf0ece4 }), [oa[0], y - 0.02, oa[1]], [oc[0], y - 0.02, oc[1]], [c[0], y + 0.58, c[1]], [a[0], y + 0.58, a[1]], [0, 0], [1, 0], [1, 1], [0, 1], [0, -1, 0]);
    B.wall(mat('porch_floor'), oa, oc, 0, 0.4, n, 1, 1);
    B.box(wood, oa[0], (0.4 + y) / 2, oa[1], 0.18, y - 0.4, 0.18, 0, 1);
    markDisc(oa[0], oa[1], 0.2, BLOCK);
  }
  fillPoly(O, NOTREE);
}
// the chapel's white steeple at the end that faces the quad, and a portico with columns
function steeple(B, P, o, h){
  const s = chapelEnd(o), ridge = h + o.W * CHAPEL_PITCH, T = ridge + 1.6;
  const ex = o.cx + o.ux * o.L * s, ez = o.cz + o.uz * o.L * s;
  const white = mat('white_trim', { color: 0xf4f2ec, roughness: 0.6 }), yaw = Math.atan2(o.ux * s, o.uz * s);
  // the tower stands on the roof just behind the front wall: brick, then white stages and a spire
  const tx = ex - o.ux * s * 2.8, tz = ez - o.uz * s * 2.8;
  B.box(mat('brick_plain'), tx, (h + 0.4 + T) / 2, tz, 4.6, T - h - 0.4, 4.6, yaw, 0.3);
  B.box(white, tx, T + 0.15, tz, 5.0, 0.3, 5.0, yaw, 1);
  B.box(white, tx, T + 2.3, tz, 3.6, 4, 3.6, yaw, 1);
  B.box(mat('louvre', { color: 0x3a3a3a }), tx, T + 2.5, tz, 3.7, 2.2, 1.2, yaw, 1);
  B.box(mat('louvre'), tx, T + 2.5, tz, 1.2, 2.2, 3.7, yaw, 1);
  B.box(white, tx, T + 4.45, tz, 4.0, 0.3, 4.0, yaw, 1);
  B.cyl(white, tx, T + 4.6, tz, 1.5, 1.4, 2.6, 8);
  B.cyl(white, tx, T + 7.2, tz, 1.45, 0, 9, 8);
  B.cyl(mat('gold', { color: 0xd8b040, metalness: 0.6, roughness: 0.3 }), tx, T + 16.1, tz, 0.12, 0.12, 0.7, 6);
  // the portico, as in the 1982 photos: four tall white columns the full height of the wall, under a
  // pediment, in front of a white-painted wall with a classical doorway, the name plaque and a window
  portico(B, o, s, h, white);
}
let porticoFace = null;
function portico(B, o, s, h, white){
  const ux = o.ux * s, uz = o.uz * s, ex = o.cx + ux * o.L, ez = o.cz + uz * o.L;
  const F = (t, d) => [ex + ux * d + o.vx * t, ez + uz * d + o.vz * t];
  const yaw = Math.atan2(ux, uz), D = 3.4, HW = 5.2;
  const step = mat('step', { color: 0xb0aaa0 });
  // a porch two steps up (kept low: the walk has no heights)
  let [x, z] = F(0, D / 2 + 0.1); B.box(step, x, 0.15, z, HW * 2 + 0.4, 0.3, D + 0.2, yaw, 1);
  [x, z] = F(0, D + 0.45); B.box(step, x, 0.1, z, HW * 2 + 0.4, 0.2, 0.5, yaw, 1);
  [x, z] = F(0, D + 0.95); B.box(step, x, 0.05, z, HW * 2 + 0.4, 0.1, 0.5, yaw, 1);
  for (const t of [-3.75, -1.25, 1.25, 3.75]){
    [x, z] = F(t, D - 0.6);
    B.box(white, x, 0.45, z, 1.2, 0.3, 1.2, yaw, 1);
    B.cyl(white, x, 0.6, z, 0.46, 0.4, h - 1.5, 16);
    B.box(white, x, h - 0.82, z, 1.1, 0.14, 1.1, yaw, 1);
    markDisc(x, z, 0.5, BLOCK);
  }
  // entablature and pediment
  [x, z] = F(0, (D + 0.2) / 2); B.box(white, x, h - 0.3, z, HW * 2, 0.9, D + 0.2, yaw, 1);
  const rise = HW * CHAPEL_PITCH, y0 = h + 0.15;
  const P3 = (t, y, d) => { const [px, pz] = F(t, d); return [px, y, pz]; };
  B.tri(white, P3(-HW, y0, D + 0.2), P3(HW, y0, D + 0.2), P3(0, y0 + rise, D + 0.2), [0, 0], [1, 0], [0.5, 1], [ux, 0, uz]);
  B.quad(mat('slate'), P3(-HW - 0.2, y0 - 0.05, D + 0.4), P3(0, y0 + rise + 0.1, D + 0.4), P3(0, y0 + rise + 0.1, -0.2), P3(-HW - 0.2, y0 - 0.05, -0.2), [0, 0], [1, 0], [1, 1], [0, 1], [-o.vx, 1, -o.vz]);
  B.quad(mat('slate'), P3(HW + 0.2, y0 - 0.05, D + 0.4), P3(0, y0 + rise + 0.1, D + 0.4), P3(0, y0 + rise + 0.1, -0.2), P3(HW + 0.2, y0 - 0.05, -0.2), [0, 0], [1, 0], [1, 1], [0, 1], [o.vx, 1, o.vz]);
  // the painted wall behind (around the door gap, which is 2.4 m wide and 3.6 m high)
  const painted = mat('brick_painted'), dW = 1.2, dH = 3.6;
  const wallQuad = (t0, t1, y1, y2, m, u = [0, 0, 1, 1]) => {
    const a = P3(t0, y1, 0.03), b = P3(t1, y1, 0.03), c = P3(t1, y2, 0.03), d = P3(t0, y2, 0.03);
    B.quad(m, a, b, c, d, [u[0], u[1]], [u[2], u[1]], [u[2], u[3]], [u[0], u[3]], [ux, 0, uz]);
  };
  wallQuad(-HW, -dW - 0.35, 0, h, painted, [0, 0, (HW - dW - 0.35) / 3.4, h / 3.3]);
  wallQuad(dW + 0.35, HW, 0, h, painted, [0, 0, (HW - dW - 0.35) / 3.4, h / 3.3]);
  // above the door: the cornice, the plaque and the window, drawn once on a canvas
  if (!porticoFace){
    const tc = textCanvas(256, 512), g = tc.ctx;
    g.fillStyle = '#eeece6'; g.fillRect(0, 0, 256, 512);
    g.strokeStyle = 'rgba(0,0,0,0.06)'; for (let y = 0; y < 512; y += 8){ g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
    // window (12 panes) with a frame
    g.fillStyle = '#ffffff'; g.fillRect(58, 28, 140, 190); g.fillStyle = '#4a5a68'; g.fillRect(68, 38, 120, 170);
    g.strokeStyle = '#ffffff'; g.lineWidth = 5; for (let i = 1; i < 3; i++){ g.beginPath(); g.moveTo(68 + i * 40, 38); g.lineTo(68 + i * 40, 208); g.stroke(); }
    for (let j = 1; j < 4; j++){ g.beginPath(); g.moveTo(68, 38 + j * 42.5); g.lineTo(188, 38 + j * 42.5); g.stroke(); }
    // the plaque
    g.fillStyle = '#f6f4ee'; g.fillRect(28, 262, 200, 92); g.strokeStyle = '#c8c4b8'; g.lineWidth = 4; g.strokeRect(36, 270, 184, 76);
    g.fillStyle = '#6a6458'; g.textAlign = 'center'; g.font = 'bold 26px Georgia, serif'; g.fillText('AYER', 128, 300); g.fillText('MEMORIAL CHAPEL', 128, 332);
    // the door's cornice
    g.fillStyle = '#ffffff'; g.fillRect(8, 440, 240, 30); g.fillStyle = '#d8d4cc'; g.fillRect(8, 470, 240, 6); g.fillRect(20, 476, 18, 36); g.fillRect(218, 476, 18, 36);
    tc.tex.needsUpdate = true; porticoFace = new THREE.MeshStandardMaterial({ map: tc.tex, roughness: 0.8 });
  }
  wallQuad(-dW - 0.35, dW + 0.35, dH, h, porticoFace);
  // the doorway's white pilasters
  for (const t of [-dW - 0.18, dW + 0.18]){ [x, z] = F(t, 0.08); B.box(white, x, dH / 2, z, 0.34, dH, 0.14, yaw, 1); }
}
// Annenberg Hall: four Corinthian columns under a pediment, on the side facing the quad
function templeFront(B, P, h){
  const quad = [-95, 92];
  let best = null;
  for (let k = 0; k < P.length; k++){
    const a = P[k], c = P[(k + 1) % P.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (L < 10) continue;
    const n = outward(P, a, c), mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2;
    const toward = ((quad[0] - mx) * n[0] + (quad[1] - mz) * n[1]) / Math.hypot(quad[0] - mx, quad[1] - mz);
    if (!best || toward > best.toward) best = { a, c, n, L, mx, mz, toward };
  }
  if (!best) return;
  const { a, c, n, L, mx, mz } = best, ux = (c[0] - a[0]) / L, uz = (c[1] - a[1]) / L, yaw = Math.atan2(n[0], n[1]);
  const white = mat('stone_white', { color: 0xece6d8, roughness: 0.7 }), W = Math.min(16, L - 2), D = 4.5, ch = h - 2.6;
  B.box(mat('step', { color: 0xb0aaa0 }), mx + n[0] * D / 2, 0.45, mz + n[1] * D / 2, W + 2, 0.9, D + 1, yaw, 1);
  for (const t of [-0.5, -1 / 6, 1 / 6, 0.5]){
    const cx = mx + ux * t * W + n[0] * (D - 0.6), cz = mz + uz * t * W + n[1] * (D - 0.6);
    B.box(white, cx, 1.1, cz, 1.3, 0.4, 1.3, yaw, 1); B.cyl(white, cx, 1.3, cz, 0.5, 0.42, ch - 1.8, 16);
    B.cyl(white, cx, ch - 0.5, cz, 0.42, 0.62, 0.55, 12);     // the capital
    markDisc(cx, cz, 0.6, BLOCK);
  }
  B.box(white, mx + n[0] * D / 2, ch + 0.4, mz + n[1] * D / 2, W + 1.6, 1.0, D + 0.4, yaw, 1);
  const P0 = (t, y, d) => [mx + ux * t + n[0] * d, y, mz + uz * t + n[1] * d];
  B.tri(white, P0(-(W / 2 + 0.8), ch + 0.9, D + 0.2), P0(W / 2 + 0.8, ch + 0.9, D + 0.2), P0(0, ch + 3.4, D + 0.2), [0, 0], [1, 0], [0.5, 1], [n[0], 0, n[1]]);
  B.quad(mat('slate'), P0(-(W / 2 + 1), ch + 0.85, D + 0.4), P0(0, ch + 3.5, D + 0.4), P0(0, ch + 3.5, -0.1), P0(-(W / 2 + 1), ch + 0.85, -0.1), [0, 0], [1, 0], [1, 1], [0, 1], [-ux, 1, -uz]);
  B.quad(mat('slate'), P0(W / 2 + 1, ch + 0.85, D + 0.4), P0(0, ch + 3.5, D + 0.4), P0(0, ch + 3.5, -0.1), P0(W / 2 + 1, ch + 0.85, -0.1), [0, 0], [1, 0], [1, 1], [0, 1], [ux, 1, uz]);
  B.box(mat('door'), mx + n[0] * 0.05, 1.9, mz + n[1] * 0.05, 2.4, 3.0, 0.08, yaw, 1);
  // the frieze with its motto
  frieze(B, mx + n[0] * (D + 0.42), ch + 0.4, mz + n[1] * (D + 0.42), yaw, W);
}
let friezeMat = null;
function frieze(B, x, y, z, yaw, W){
  if (!friezeMat){
    const tc = textCanvas(1024, 64), g = tc.ctx;
    g.fillStyle = '#ece6d8'; g.fillRect(0, 0, 1024, 64); g.fillStyle = '#5a5040'; g.font = 'bold 38px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('M E M O R I A L   H A L L', 512, 34); tc.tex.needsUpdate = true;
    friezeMat = new THREE.MeshStandardMaterial({ map: tc.tex, roughness: 0.7 });
  }
  const c = Math.cos(yaw), s = Math.sin(yaw), hw = W / 2;
  const P = (dx, dy) => [x + dx * c, y + dy, z - dx * s];
  B.quad(friezeMat, P(-hw, -0.4), P(hw, -0.4), P(hw, 0.4), P(-hw, 0.4), [0, 0], [1, 0], [1, 1], [0, 1], [s, 0, c]);
}
function dome(B, P, h){
  // the observatory is the round corner of the outline (a run of short edges); fall back to the west end
  const n = P.length, round = [];
  for (let k = 0; k < n; k++){
    const a = P[(k - 1 + n) % n], p = P[k], b = P[(k + 1) % n];
    if (Math.hypot(p[0] - a[0], p[1] - a[1]) < 1.7 && Math.hypot(b[0] - p[0], b[1] - p[1]) < 1.7) round.push(p);
  }
  let x, z;
  if (round.length >= 3){ [x, z] = centroid(round); }
  else { let best = P[0]; for (const p of P) if (p[0] < best[0]) best = p; const [cx, cz] = centroid(P), dx = best[0] - cx, dz = best[1] - cz, l = Math.hypot(dx, dz) || 1; x = best[0] - dx / l * 2.6; z = best[1] - dz / l * 2.6; }
  const r = round.length >= 3 ? Math.max(1.8, Math.min(2.8, Math.max(...round.map((p) => Math.hypot(p[0] - x, p[1] - z))))) : 2.4;
  B.cyl(mat('brick_plain'), x, h - 0.5, z, r, r, 3.8, 16);
  B.cyl(mat('white_trim', { color: 0xf4f2ec }), x, h + 3.3, z, r + 0.15, r + 0.15, 0.3, 16);
  const g = new THREE.SphereGeometry(r, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  addGeo(B, g, mat('copper'), x, h + 3.6, z);
}
function cupola(B, x, z, y, s){
  const white = mat('white_trim', { color: 0xf4f2ec });
  B.box(white, x, y, z, s * 2, s * 1.4, s * 2, 0, 1);
  B.box(mat('louvre', { color: 0x3a3a3a }), x, y, z, s * 2.05, s * 0.8, s * 1.1, 0, 1);
  B.cyl(mat('copper'), x, y + s * 0.7, z, s * 1.35, 0, s * 1.6, 4);
}
function sloanHouse(B, P, o, h){
  // the cross-shaped plan: a second wing across the first, a square cupola, a deep bracketed cornice
  const style = mat('clapboard_cream'), W = 4.5;
  const P2 = rectPts(o.cx, o.cz, o.L * 2 + 4, W * 2, o.yaw + Math.PI / 2);
  let u = 0;
  for (let k = 0; k < 4; k++){ const a = P2[k], c = P2[(k + 1) % 4], L = Math.hypot(c[0] - a[0], c[1] - a[1]); B.wall(style, a, c, 0, h - 0.1, outward(P2, a, c), 3.6, 2.9, u); u += L; }
  fillPoly(P2, BLOCK | NOTREE);
  B.flat(mat('flatroof'), P2, h - 0.1, 1 / 4);
  for (const Q of [P, P2]) for (let k = 0; k < 4; k++){
    const a = Q[k], c = Q[(k + 1) % 4], n = outward(Q, a, c), O = [[a[0] + n[0] * 0.7, a[1] + n[1] * 0.7], [c[0] + n[0] * 0.7, c[1] + n[1] * 0.7]];
    B.quad(mat('soffit', { color: 0xf0ece4 }), [a[0], h - 0.4, a[1]], [c[0], h - 0.4, c[1]], [O[1][0], h - 0.2, O[1][1]], [O[0][0], h - 0.2, O[0][1]], [0, 0], [1, 0], [1, 1], [0, 1], [0, -1, 0]);
    B.wall(mat('white_trim', { color: 0xf4f2ec }), O[0], O[1], h - 0.2, h + 0.3, n, 1, 1);
  }
  cupola(B, o.cx, o.cz, h + 1.1, 1.6);
  // the verandah across the front (toward South Main Street, the east side)
  let best = 0, bx = -1e9;
  for (let k = 0; k < 4; k++){ const a = P2[k], c = P2[(k + 1) % 4], n = outward(P2, a, c); if (n[0] > bx){ bx = n[0]; best = k; } }
  const a = P2[best], c = P2[(best + 1) % 4];
  porch(B, a, c, outward(P2, a, c), Math.hypot(c[0] - a[0], c[1] - a[1]) - 0.5, h);
}
function addGeo(B, g, m, x, y, z){
  g = g.index ? g.toNonIndexed() : g;
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  const part = B.part(m);
  for (let i = 0; i < p.count; i++){ part.pos.push(p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z); part.nrm.push(n.getX(i), n.getY(i), n.getZ(i)); part.uv.push(uv.getX(i), uv.getY(i)); }
}
export { addGeo, fillPoly, rectPts, markDisc };

function flagpole(B, x, z, root){
  B.cyl(mat('white_trim', { color: 0xf4f2ec }), x, 0, z, 0.12, 0.06, 14, 8);
  B.cyl(mat('gold', { color: 0xd8b040, metalness: 0.6, roughness: 0.3 }), x, 14, z, 0.14, 0.14, 0.25, 8);
  B.cyl(mat('step', { color: 0xb0aaa0 }), x, 0, z, 1.6, 1.6, 0.2, 16);
  markDisc(x, z, 0.4, BLOCK);
  // the flag (its own mesh, so it can wave)
  const tc = textCanvas(256, 136), g = tc.ctx;
  for (let i = 0; i < 13; i++){ g.fillStyle = i % 2 ? '#ffffff' : '#b22234'; g.fillRect(0, i * 136 / 13, 256, 136 / 13 + 1); }
  g.fillStyle = '#3c3b6e'; g.fillRect(0, 0, 104, 73); g.fillStyle = '#fff';
  for (let r = 0; r < 9; r++) for (let c = 0; c < (r % 2 ? 5 : 6); c++){ g.beginPath(); g.arc(8 + c * 17 + (r % 2 ? 8 : 0), 5 + r * 7.6, 1.8, 0, 7); g.fill(); }
  tc.tex.needsUpdate = true;
  const geo = new THREE.PlaneGeometry(2.6, 1.4, 12, 1); geo.translate(1.3, 0, 0);
  const flag = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tc.tex, side: THREE.DoubleSide, roughness: 0.8 }));
  flag.position.set(x + 0.08, 13.2 + heightAt(x, z), z); flag.castShadow = true;
  root.add(flag);
  const base = geo.attributes.position.array.slice();
  flag.userData.wave = (t) => {
    const a = geo.attributes.position.array;
    for (let i = 0; i < a.length; i += 3){ const u = base[i]; a[i + 2] = Math.sin(u * 2.2 - t * 5) * 0.12 * u; }
    geo.attributes.position.needsUpdate = true;
  };
  root.userData.flag = flag;
}

// houses where the map has none: walk the town's streets, and every ~18 m on each side, if the lot is
// empty (no building, road, water or field within its footprint), put a house facing the street
function fillerHouses(list, R){
  const out = [];
  const near = (x, z, r) => { for (let dz = -r; dz <= r; dz += 1.5) for (let dx = -r; dx <= r; dx += 1.5){ const c = cellAt(x + dx, z + dz); if (c & (BLOCK | WATER | FIELD | PAVED | NOTREE)) return true; } return false; };
  // mark the mapped buildings first so houses don't land on them
  for (const b of list) fillPoly(inset(b.P, -4), NOTREE);
  for (const r of ROADS){
    if (!r.n || !['residential', 'primary', 'secondary', 'tertiary'].includes(r.t)) continue;
    if (/Turnpike|Etra|Franklin|Mercer|Stockton/.test(r.n) && r.n !== 'South Main Street') continue;
    const P = toPts(r.p);
    for (let i = 0; i + 1 < P.length; i++){
      const a = P[i], b = P[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 10) continue;
      const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
      for (let s = 9; s < L - 9; s += 18){
        for (const side of [-1, 1]){
          const nx = -uz * side, nz = ux * side, off = r.w / 2 + 2 + 5 + 6;
          const x = a[0] + ux * s + nx * off, z = a[1] + uz * s + nz * off;
          if (x < BOUNDS.x0 || x > BOUNDS.x1 || z < BOUNDS.z0 || z > BOUNDS.z1) continue;
          if (near(x, z, 6)) continue;
          // campus land: keep it open (the map has every Peddie building)
          if (x > -215 && x < 420 && z > -280 && z < 420) continue;
          const w = 8 + R() * 3, d = 9 + R() * 4, yaw = Math.atan2(nx, nz);
          const Pts = rectPts(x, z, w, d, yaw);
          fillPoly(inset(Pts, -3), NOTREE);
          out.push({ k: 'house', P: Pts, i: list.length + out.length, filler: true });
        }
      }
    }
  }
  return out;
}

// ---------- signs: one canvas for all of them ----------
class Signs {
  constructor(){ this.items = []; }
  add(title, sub, x, z, yaw, kind = 'post'){ this.items.push({ title, sub, x, z, yaw, kind }); }
  build(root){
    const n = this.items.length, cols = 4, rows = Math.ceil(n / cols), W = 512, H = 160;
    const tc = textCanvas(W * cols, Math.max(H, H * rows)), g = tc.ctx;
    const B = new Builder(), post = mat('sign_post', { color: 0x2a2a2a, roughness: 0.6 });
    const face = new THREE.MeshStandardMaterial({ map: tc.tex, roughness: 0.6 }); face.name = 'signs';
    this.items.forEach((it, i) => {
      const cx = (i % cols) * W, cy = Math.floor(i / cols) * H;
      const plaque = it.kind === 'plaque';
      g.fillStyle = plaque ? '#5a4a2a' : '#1e3a2a'; g.fillRect(cx, cy, W, H);
      g.strokeStyle = plaque ? '#d8b860' : '#f4ead0'; g.lineWidth = 6; g.strokeRect(cx + 8, cy + 8, W - 16, H - 16);
      g.fillStyle = plaque ? '#f4e0a0' : '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      let fs = 52; g.font = `bold ${fs}px Georgia, serif`; while (g.measureText(it.title).width > W - 40 && fs > 22){ fs -= 2; g.font = `bold ${fs}px Georgia, serif`; }
      g.fillText(it.title, cx + W / 2, cy + (it.sub ? 64 : H / 2));
      if (it.sub){ let f2 = 30; g.font = `${f2}px Georgia, serif`; while (g.measureText(it.sub).width > W - 40 && f2 > 16){ f2 -= 1; g.font = `${f2}px Georgia, serif`; } g.fillStyle = '#e8dcb8'; g.fillText(it.sub, cx + W / 2, cy + 114); }
      // the board: 1.8 m by 0.56 m, on two posts, facing out along yaw
      const c = Math.cos(it.yaw), s = Math.sin(it.yaw), hw = 0.9, y0 = plaque ? 0.5 : 0.75, y1 = y0 + 0.56;
      const P = (dx, y, dz) => [it.x + dx * c + dz * s, y, it.z - dx * s + dz * c];
      const u0 = cx / (W * cols), u1 = (cx + W) / (W * cols), v0 = 1 - (cy + H) / (H * rows), v1 = 1 - cy / (H * rows);
      B.quad(face, P(-hw, y0, 0.03), P(hw, y0, 0.03), P(hw, y1, 0.03), P(-hw, y1, 0.03), [u0, v0], [u1, v0], [u1, v1], [u0, v1], [s, 0, c]);
      B.quad(face, P(hw, y0, -0.03), P(-hw, y0, -0.03), P(-hw, y1, -0.03), P(hw, y1, -0.03), [u0, v0], [u1, v0], [u1, v1], [u0, v1], [-s, 0, -c]);
      B.box(post, it.x, (y1 + y0) / 2, it.z, 1.86, y1 - y0 + 0.06, 0.05, it.yaw, 1);
      for (const dx of [-0.8, 0.8]){ const p = P(dx, 0, 0); B.box(post, p[0], y0 / 2, p[2], 0.08, y0, 0.08, it.yaw, 1); }
    });
    tc.tex.needsUpdate = true;
    B.build(root, { shadows: true });
  }
}

// ---------- trees ----------
// a driveway up the right side of a house (as you face it from the street) to a detached garage at the
// back, with a parking bay off its left side halfway up, along the back of the house
function driveway(B, P, n, plain, roofMat){                                            // n: toward the street
  const r = [n[1], -n[0]];                                                              // your right, facing the house
  const pr = (q) => [q[0] * n[0] + q[1] * n[1], q[0] * r[0] + q[1] * r[1]];
  let fFront = -1e9, fBack = 1e9, rMax = -1e9, rMin = 1e9;
  for (const q of P){ const [f, rr] = pr(q); fFront = Math.max(fFront, f); fBack = Math.min(fBack, f); rMax = Math.max(rMax, rr); rMin = Math.min(rMin, rr); }
  const W = (f, rr) => [n[0] * f + r[0] * rr, n[1] * f + r[1] * rr];
  const rc = rMax + 3.2, hw = 1.5;
  // from the sidewalk (the first paved cell toward the street) back to the garage
  let fStreet = fFront + 3;
  for (let f = fFront + 1; f < fFront + 30; f += 0.5){ const [x, z] = W(f, rc); if (cellAt(x, z) & PAVED){ fStreet = f; break; } fStreet = f; }
  const gL = 6.6, gW = 6.0, fGarage = fBack - 8;                  // the garage's front wall
  const asphalt = mat('drive', { tex: 'asphalt', color: 0xd8d4cc });
  const quad = (f0, f1, r0, r1) => [W(f0, r0), W(f0, r1), W(f1, r1), W(f1, r0)];
  const keep = B.anchor; B.anchor = null;                         // the drive follows the ground
  const drive = quad(fStreet, fGarage - 0.1, rc - hw, rc + hw);
  B.flat(asphalt, drive, 0.04, 1 / 4); fillPoly(drive, PAVED | NOTREE);
  // the parking bay: off the left side, halfway up, running along the back of the house
  const fMid = Math.min((fStreet + fGarage) / 2, fBack - 1.2), bay = quad(fMid, fMid - 2.8, rc - hw - 5.5, rc - hw + 0.05);
  B.flat(asphalt, bay, 0.045, 1 / 4); fillPoly(bay, PAVED | NOTREE);
  // the garage: clapboard walls, a gable roof with its end to the drive, a white door
  const g0 = fGarage, g1 = fGarage - gL, r0 = rc - gW / 2, r1 = rc + gW / 2, h = 2.7;
  const G = [W(g0, r0), W(g0, r1), W(g1, r1), W(g1, r0)];
  B.anchor = heightAt(...W(g0, rc));                               // the garage stands level at its door
  for (let k = 0; k < 4; k++){ const p0 = G[k], p1 = G[(k + 1) % 4]; B.wall(plain, p0, p1, 0, h, outward(G, p0, p1), 3.6, 2.9); }
  const [cx, cz] = W((g0 + g1) / 2, rc);
  roofRect(B, roofMat, plain, { cx, cz, ux: n[0], uz: n[1], vx: r[0], vz: r[1], L: gL / 2, W: gW / 2 }, h, 'gable', 0.6, 0.3);
  const [ax, az] = W(g0 + 0.03, rc - 1.3), [bx, bz] = W(g0 + 0.03, rc + 1.3);
  B.quad(mat('garage_door'), [ax, 0, az], [bx, 0, bz], [bx, 2.2, bz], [ax, 2.2, az], [0, 0], [1, 0], [1, 1], [0, 1], [n[0], 0, n[1]]);
  fillPoly(G, BLOCK | NOTREE);
  B.anchor = keep;
}

// South Main Street, for "is this house on it?"
let southMainPts = null;
function nearSouthMain(x, z){
  if (!southMainPts){ southMainPts = []; for (const r of ROADS) if (r.n === 'South Main Street') southMainPts.push(toPts(r.p)); }
  for (const L of southMainPts) for (let i = 0; i + 1 < L.length; i++){
    const a = L[i], b = L[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
    if (Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < 38) return true;
  }
  return false;
}
// a Victorian house sized to its outline: its colour, which side the round bay is on, or none
const VIC_COLOURS = ['white', 'cream', 'sage', 'grey', 'yellow', 'blue', 'buff', 'white', 'rose', 'cream'];
function victorianVariant(i, P, n, info){
  const r = [n[1], -n[0]];
  let fMin = 1e9, fMax = -1e9, rMin = 1e9, rMax = -1e9;
  for (const q of P){ const f = q[0] * n[0] + q[1] * n[1], rr = q[0] * r[0] + q[1] * r[1]; fMin = Math.min(fMin, f); fMax = Math.max(fMax, f); rMin = Math.min(rMin, rr); rMax = Math.max(rMax, rr); }
  const HW = Math.max(3.6, Math.min(5.6, (rMax - rMin) / 2)), D = Math.max(7.5, Math.min(12, fMax - fMin));
  const named = info.style && info.style.startsWith('clapboard_') ? info.style.slice(10) : null;
  const alias = { green: 'sage', red: 'rose', brown: 'buff' }, c = named && (QA[named] ? named : alias[named]);
  return { colour: c || VIC_COLOURS[(i * 7) % VIC_COLOURS.length], HW, D, bay: i % 3 !== 0 && HW > 4, mirror: i % 2 === 1 };
}

// 337 South Main Street, from the user's photo (taken from the street): a Queen Anne house. Two storeys
// of clapboard on a red brick foundation under a hip roof; a big front gable on the left with three attic
// windows and red shingles at the peak; a round two-storey bay on the right in fish-scale shingles under a
// small gable of its own; a raised porch across the rest of the front with turned posts, a white railing
// and a little gable over the steps at its left end; a concrete walk from the steps to the street.
// Built in the house's own frame: f toward the street from the main front wall, r to your right as you
// face the house. Returns the main block's outline (for the driveway), the door and a spot for the sign.
function victorian(B, P, n, roofMat, V){
  const colour = V.colour, r = V.mirror ? [-n[1], n[0]] : [n[1], -n[0]], yaw = Math.atan2(n[0], n[1]);
  let fFront = -1e9, rMin = 1e9, rMax = -1e9;
  for (const q of P){ const f = q[0] * n[0] + q[1] * n[1], rr = q[0] * r[0] + q[1] * r[1]; fFront = Math.max(fFront, f); rMin = Math.min(rMin, rr); rMax = Math.max(rMax, rr); }
  const R0 = (rMin + rMax) / 2;
  // set back far enough that the porch steps stop short of the sidewalk
  let dStreet = 30;
  for (let d = 0; d < 30; d += 0.5){ const x = n[0] * (fFront + d) + r[0] * R0, z = n[1] * (fFront + d) + r[1] * R0; if (cellAt(x, z) & PAVED){ dStreet = d; break; } }
  const F0 = Math.min(fFront - 1.2, fFront + dStreet - 0.6 - 4.4);
  const W = (f, rr) => [n[0] * (F0 + f) + r[0] * (R0 + rr), n[1] * (F0 + f) + r[1] * (R0 + rr)];
  const P3 = (f, y, rr) => { const [x, z] = W(f, rr); return [x, y, z]; };
  const box = (m, f, y, rr, sr, sy, sf) => { const [x, z] = W(f, rr); B.box(m, x, y, z, sr, sy, sf, yaw, 1); };
  // a wall from (f0, r0) to (f1, r1) with the texture's v starting at its own bottom
  const wallT = (m, f0, r0, f1, r1, y0, y1, bay, storey, out) => {
    const a = W(f0, r0), b = W(f1, r1), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    B.quad(m, [a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], [0, 0], [L / bay, 0], [L / bay, (y1 - y0) / storey], [0, (y1 - y0) / storey], out);
  };
  // an outward direction (x, y, z) for the builder to face a surface along
  const outF = (sf, sr) => [n[0] * sf + r[0] * sr, 0, n[1] * sf + r[1] * sr];
  const siding = mat('qa_siding_' + colour), scale = mat('qa_scale_' + colour), found = mat('qa_found', { tex: 'brick_plain', color: 0xc86a5a });
  const white = mat('white_trim', { color: 0xf4f2ec, roughness: 0.6 });
  const Y0 = 0.9, Y1 = 6.9, HW = V.HW, D = V.D;
  // the main block
  const main = [[0, -HW], [0, HW], [-D, HW], [-D, -HW]];
  for (let k = 0; k < 4; k++){
    const [f0, r0] = main[k], [f1, r1] = main[(k + 1) % 4], out = k === 0 ? outF(1, 0) : k === 1 ? outF(0, 1) : k === 2 ? outF(-1, 0) : outF(0, -1);
    wallT(siding, f0, r0, f1, r1, Y0, Y1, 2.75, 3.0, out);
    wallT(found, f0, r0, f1, r1, 0, Y0, 2.0, 1.0, out);
  }
  for (const [f, rr] of main) box(white, f, (Y0 + Y1) / 2, rr, 0.18, Y1 - Y0, 0.18);       // corner boards
  const mainW = main.map(([f, rr]) => W(f, rr));
  fillPoly(mainW, BLOCK | NOTREE);
  const [cx, cz] = W(-D / 2, 0);
  roofRect(B, roofMat, siding, { cx, cz, ux: n[0], uz: n[1], vx: r[0], vz: r[1], L: D / 2, W: HW }, Y1, 'hip', 0.8, 0.45);
  // the round bay on the right: seven facets of a flattened half-circle, fish scales, a window in each
  const bc = HW * 0.6, br = HW * 0.4, bayPts = [];
  if (V.bay) for (let i = 0; i <= 6; i++){ const a = i / 6 * Math.PI; bayPts.push([Math.sin(a) * 1.65, bc + br * Math.cos(a)]); }
  if (V.bay) for (let i = 0; i < 6; i++){
    const [f0, r0] = bayPts[i], [f1, r1] = bayPts[i + 1], mf = (f0 + f1) / 2, mr = (r0 + r1) / 2 - bc, l = Math.hypot(mf, mr) || 1;
    // walk the outline the other way round so each facet faces out
    wallT(scale, f1, r1, f0, r0, Y0, Y1, Math.hypot(f1 - f0, r1 - r0), 3.0, outF(mf / l, mr / l));
    wallT(found, f1, r1, f0, r0, 0, Y0, 2.0, 1.0, outF(mf / l, mr / l));
  }
  if (V.bay){ B.flat(white, bayPts.map(([f, rr]) => W(f, rr)), Y1 - 0.02, 1, true); fillPoly(bayPts.map(([f, rr]) => W(f, rr)), BLOCK | NOTREE); }
  // its gable, overhanging the bay on brackets, with one attic window
  const gableSmall = mat('qa_gable_small_' + colour), gableBig = V.tip ? mat('qa_gable_337') : mat('qa_gable_' + colour);
  const sg = { c: bc, w: br * 1.09, pitch: 0.95, front: 1.8 };
  if (V.bay){ const [x, z] = W(sg.front - 2.1, sg.c); roofRect(B, roofMat, mat('qa_scale_plain_' + colour), { cx: x, cz: z, ux: n[0], uz: n[1], vx: r[0], vz: r[1], L: 2.1, W: sg.w }, Y1, 'gable', sg.pitch, 0.3); }
  if (V.bay){
    B.tri(gableSmall, P3(sg.front + 0.02, Y1, sg.c - sg.w), P3(sg.front + 0.02, Y1, sg.c + sg.w), P3(sg.front + 0.02, Y1 + sg.w * sg.pitch, sg.c), [0, 0], [1, 0], [0.5, 1], outF(1, 0));
    box(white, sg.front / 2, Y1 - 0.06, sg.c, sg.w * 2 + 0.1, 0.12, sg.front + 0.1);
    for (const s of [-1, 1]) box(white, sg.front - 0.25, Y1 - 0.45, sg.c + s * (sg.w - 0.15), 0.12, 0.7, 0.5);
  }
  // the big front gable on the left
  const bg = { c: -HW * 0.42, w: HW * 0.56, pitch: 1.12, front: 0.25 };
  { const [x, z] = W(bg.front - 2.3, bg.c); roofRect(B, roofMat, siding, { cx: x, cz: z, ux: n[0], uz: n[1], vx: r[0], vz: r[1], L: 2.3, W: bg.w }, Y1, 'gable', bg.pitch, 0.35); }
  B.tri(gableBig, P3(bg.front + 0.02, Y1, bg.c - bg.w), P3(bg.front + 0.02, Y1, bg.c + bg.w), P3(bg.front + 0.02, Y1 + bg.w * bg.pitch, bg.c), [0, 0], [1, 0], [0.5, 1], outF(1, 0));
  box(white, bg.front / 2, Y1 - 0.08, bg.c, bg.w * 2 + 0.2, 0.16, bg.front + 0.3);
  // the porch: raised on a red base, across the front from the left corner to the bay
  const p0 = -HW - 0.4, p1 = V.bay ? bc - br + 0.05 : HW + 0.4, pd = 2.6, deck = 1.0, pc = (p0 + p1) / 2, pw = p1 - p0;
  box(found, pd / 2, deck / 2 - 0.03, pc, pw, deck - 0.06, pd);
  box(mat('porch_floor', { color: 0x8a8a84 }), pd / 2, deck - 0.02, pc, pw + 0.1, 0.06, pd + 0.1);
  const porchW = [W(0, p0), W(0, p1), W(pd + 0.05, p1), W(pd + 0.05, p0)];
  fillPoly(porchW, BLOCK | NOTREE);
  const ph = 3.6, stepsR = p0 + 1.1;
  for (const rr of [p0 + 0.15, stepsR + 0.95, (stepsR + 0.95 + p1 - 0.15) / 2, p1 - 0.15]){
    const [x, z] = W(pd - 0.15, rr);
    B.cyl(white, x, deck, z, 0.09, 0.09, ph - deck, 8);
    box(white, pd - 0.15, ph - 0.25, rr, 0.5, 0.3, 0.12);                                   // bracket
  }
  box(white, pd - 0.15, ph - 0.08, pc, pw + 0.1, 0.22, 0.22);                               // beam and frieze
  box(white, pd - 0.15, ph - 0.36, pc, pw - 0.2, 0.06, 0.08);
  { const [x, z] = W(pd / 2, pc); roofRect(B, roofMat, white, { cx: x, cz: z, ux: r[0], uz: r[1], vx: n[0], vz: n[1], L: pw / 2, W: pd / 2 + 0.05 }, ph, 'hip', 0.35, 0.3); }
  // a little gable over the steps
  { const [x, z] = W(pd - 0.6, stepsR); roofRect(B, roofMat, white, { cx: x, cz: z, ux: n[0], uz: n[1], vx: r[0], vz: r[1], L: 0.85, W: 1.25 }, ph + 0.05, 'gable', 0.55, 0.2); }
  // the railing along the front, right of the steps
  const rail = mat('balusters', { color: 0xffffff, transparent: false, alphaTest: 0.5, side: THREE.DoubleSide });
  { const a0 = stepsR + 0.95, a1 = p1 - 0.15; wallT(rail, pd - 0.15, a0, pd - 0.15, a1, deck, deck + 0.85, 0.9, 0.85, outF(1, 0)); }
  // the steps, coming down toward the street
  const step = mat('qa_steps', { color: 0xf0eee8 });
  for (let i = 0; i < 6; i++){ const top = deck - i * deck / 6; box(step, pd + 0.14 + i * 0.28, top / 2, stepsR, 1.7, top, 0.28); }
  fillPoly([W(pd, stepsR - 0.9), W(pd, stepsR + 0.9), W(pd + 1.8, stepsR + 0.9), W(pd + 1.8, stepsR - 0.9)], BLOCK | NOTREE);
  // the front door, under the porch at the left
  { const a = W(0.03, -HW + 0.4), b = W(0.03, -HW + 1.5);
    B.quad(mat('door'), [a[0], deck, a[1]], [b[0], deck, b[1]], [b[0], deck + 2.3, b[1]], [a[0], deck + 2.3, a[1]], [0, 0], [1, 0], [1, 1], [0, 1], outF(1, 0)); }
  // the concrete walk from the steps to the sidewalk
  let fEnd = pd + 2;
  for (let f = pd + 2; f < pd + 30; f += 0.5){ const [x, z] = W(f, stepsR); fEnd = f; if (cellAt(x, z) & PAVED) break; }
  const walk = [W(pd + 1.8, stepsR - 0.6), W(pd + 1.8, stepsR + 0.6), W(fEnd, stepsR + 0.6), W(fEnd, stepsR - 0.6)];
  { const keep = B.anchor; B.anchor = null; B.flat(mat('path'), walk, 0.05, 1 / 4); B.anchor = keep; }       // the walk follows the ground
  fillPoly(walk, PAVED | NOTREE);
  fillPoly(inset(mainW, -3), NOTREE);
  const [dx, dz] = W(pd + 3.5, stepsR), [sx, sz] = W(pd + 4.5, stepsR - 2.2);
  return { main: mainW, top: Y1 + HW * 0.8, door: { x: dx, z: dz, yaw }, sign: [sx, sz, yaw] };
}

// ---- what's on the streets, from the 1982 photos: wooden telephone poles and their wires along the
// streets, big cars in the parking lots, lamp posts on the campus paths, basketball hoops ----
const CAR_COLOURS = [0x9a1e1e, 0xe8e0c8, 0x5a3a24, 0x1e2a4a, 0xb8bcc0, 0x2a4a2a, 0xc8a050, 0x7a1a2a];
function streetLife(B, R){
  const wood = mat('pole', { color: 0x5a4632 }), wire = mat('wire', { color: 0x1a1a1a, side: THREE.DoubleSide }) /* flat ribbons, seen from both sides */, dark = mat('lamppost', { color: 0x22262a, roughness: 0.6 });
  const lamp = mat('lamp_glass', { color: 0xfff8e8, emissive: 0xffe8b0, emissiveIntensity: 0.6 });
  const streets = ['primary', 'secondary', 'tertiary', 'residential'];
  let poles = 0, lamps = 0;
  for (const r of ROADS){
    const street = streets.includes(r.t), foot = (r.t === 'footway' || r.t === 'path') && r.p.length >= 4;
    if (!street && !foot) continue;
    const P = toPts(r.p), gap = street ? 38 : 30, off = street ? r.w / 2 + 2.6 : 1.3;
    let carry = gap * 0.5, prev = null;
    for (let i = 0; i + 1 < P.length; i++){
      const a = P[i], c = P[i + 1], L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (L < 0.01) continue;
      const ux = (c[0] - a[0]) / L, uz = (c[1] - a[1]) / L;
      for (let d = carry; d < L; d += gap){
        const x = a[0] + ux * d - uz * off, z = a[1] + uz * d + ux * off;
        carry = d + gap - L;
        if (cellAt(x, z) & (BLOCK | WATER | INDOOR)) { prev = null; continue; }
        if (street){
          if (poles > 260 || (!r.n && r.t === 'residential')) continue;
          // the pole, its cross-arm, and wires to the last one
          B.cyl(wood, x, 0, z, 0.13, 0.11, 9, 6);
          B.box(wood, x, 8.5, z, 1.8, 0.12, 0.12, Math.atan2(-uz, ux) + Math.PI / 2, 1);
          markDisc(x, z, 0.25, BLOCK); poles++;
          if (prev && Math.hypot(prev[0] - x, prev[1] - z) < gap * 1.6){
            for (const k of [-0.7, 0, 0.7]){
              const ax = prev[0] + prev[2] * k, az = prev[1] + prev[3] * k, bx = x - uz * k, bz = z + ux * k;
              // from the top of one pole to the top of the next, whatever the ground does between them
              const ya = heightAt(prev[0], prev[1]) + (k === 0 ? 8.1 : 8.6), yb = heightAt(x, z) + (k === 0 ? 8.1 : 8.6);
              const L2 = Math.hypot(bx - ax, bz - az), px = -(bz - az) / L2 * 0.015, pz = (bx - ax) / L2 * 0.015;
              B.raw(() => {
                B.quad(wire, [ax, ya - 0.015, az], [bx, yb - 0.015, bz], [bx, yb + 0.015, bz], [ax, ya + 0.015, az], [0, 0], [1, 0], [1, 1], [0, 1], [px, 0, pz]);
                B.quad(wire, [ax - px, ya, az - pz], [bx - px, yb, bz - pz], [bx + px, yb, bz + pz], [ax + px, ya, az + pz], [0, 0], [1, 0], [1, 1], [0, 1], [0, 1, 0]);
              });
            }
          }
          prev = [x, z, -uz, ux];
        } else if (inCampus(x, z) && lamps < 170){
          B.cyl(dark, x, 0, z, 0.07, 0.05, 3.4, 6);
          B.box(dark, x, 3.42, z, 0.42, 0.06, 0.42, 0, 1);
          B.box(lamp, x, 3.7, z, 0.32, 0.5, 0.32, 0, 1);
          B.cyl(dark, x, 3.95, z, 0.26, 0.02, 0.22, 4);
          markDisc(x, z, 0.2, BLOCK); lamps++;
        }
      }
    }
  }
  // parked cars: rows across each lot
  const bodies = CAR_COLOURS.map((c, i) => mat('car' + i, { color: c, roughness: 0.35, metalness: 0.3 }));
  const glass = mat('car_glass', { color: 0x1e2830, roughness: 0.1 }), tyre = mat('tyre', { color: 0x161616 }), chrome = mat('chrome', { color: 0xd0d4d8, metalness: 0.8, roughness: 0.25 });
  let cars = 0;
  for (const a of AREAS){
    if (a.k !== 'parking') continue;
    const P = toPts(a.p), o = obb(P);
    for (let sv = -o.W + 3; sv <= o.W - 3; sv += 6) for (let su = -o.L + 1.6; su <= o.L - 1.6; su += 2.8){
      if (cars > 140 || R() > 0.5) continue;
      const x = o.cx + o.ux * su + o.vx * sv, z = o.cz + o.uz * su + o.vz * sv;
      if (!inPoly(x, z, P) || (cellAt(x, z) & BLOCK)) continue;
      const nose = R() < 0.5 ? 1 : -1;
      car(B, x, z, Math.atan2(o.vx * nose, o.vz * nose), bodies[(R() * bodies.length) | 0], glass, tyre, chrome);
      cars++;
    }
  }
  // basketball hoops at both ends of the courts by the health center
  const hoopMat = mat('backboard', { color: 0xf4f4f0 }), rim = mat('rim', { color: 0xd8501e, metalness: 0.4 });
  for (const a of AREAS){
    if (a.k !== 'pitch') continue;
    const P = toPts(a.p), [cx, cz] = centroid(P);
    if (![[101, 38], [120, 51]].some(([x, z]) => Math.hypot(x - cx, z - cz) < 6)) continue;
    const o = obb(P);
    for (const e of [-1, 1]){
      const x = o.cx + o.ux * e * (o.L - 0.6), z = o.cz + o.uz * e * (o.L - 0.6), yaw = Math.atan2(o.ux, o.uz);
      B.cyl(dark, x, 0, z, 0.08, 0.08, 3.4, 6);
      B.box(hoopMat, x - o.ux * e * 0.5, 3.35, z - o.uz * e * 0.5, 1.8, 1.05, 0.05, yaw, 1);
      B.cyl(rim, x - o.ux * e * 0.8, 3.05, z - o.uz * e * 0.8, 0.23, 0.23, 0.03, 10, false);
      markDisc(x, z, 0.3, BLOCK);
    }
  }
}
const inCampus = (x, z) => x > -215 && x < 420 && z > -280 && z < 420;
// a big 1970s car: long body, a low cabin, chrome bumpers, black tyres. yaw: the way the nose points
function car(B, x, z, yaw, body, glass, tyre, chrome){
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const at = (f, side) => [x + s * f + c * side, z + c * f - s * side];      // f: forward, side: right
  B.box(body, x, 0.62, z, 1.9, 0.62, 5.2, yaw, 1);
  let [px, pz] = at(-0.35, 0); B.box(glass, px, 1.17, pz, 1.66, 0.5, 2.3, yaw, 1);
  B.box(body, px, 1.44, pz, 1.7, 0.05, 2.0, yaw, 1);
  for (const f of [2.62, -2.62]){ [px, pz] = at(f, 0); B.box(chrome, px, 0.45, pz, 1.96, 0.16, 0.1, yaw, 1); }
  for (const f of [1.6, -1.6]) for (const side of [-0.86, 0.86]){ [px, pz] = at(f, side); B.box(tyre, px, 0.33, pz, 0.24, 0.66, 0.66, yaw, 1); }
  const [ax, az] = at(1.9, 0), [bx, bz] = at(-1.9, 0); markDisc(ax, az, 1.0, BLOCK); markDisc(bx, bz, 1.0, BLOCK); markDisc(x, z, 1.0, BLOCK);
}

function plantTrees(root, list, R){
  const spots = [];
  const ok = (x, z) => { const c = cellAt(x, z); return !(c & (BLOCK | PAVED | WATER | NOTREE | FIELD)); };
  // along streets
  for (const r of ROADS){
    if (!['residential', 'primary', 'secondary', 'tertiary'].includes(r.t)) continue;
    const P = toPts(r.p);
    for (let i = 0; i + 1 < P.length; i++){
      const a = P[i], b = P[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
      for (let s = R() * 10; s < L; s += 11 + R() * 6) for (const side of [-1, 1]){
        if (R() < 0.35) continue;
        const off = r.w / 2 + 3.2 + R() * 1.5, x = a[0] + ux * s - uz * side * off, z = a[1] + uz * s + ux * side * off;
        if (ok(x, z)) spots.push([x, z, 0]);
      }
    }
  }
  // campus lawns and back gardens: scattered
  for (let k = 0; k < 9000 && spots.length < 1500; k++){
    const x = BOUNDS.x0 + R() * (BOUNDS.x1 - BOUNDS.x0), z = BOUNDS.z0 + R() * (BOUNDS.z1 - BOUNDS.z0);
    if (!ok(x, z)) continue;
    // fewer in the open middle of campus (the quad, the fields)
    if (Math.hypot(x + 95, z - 92) < 28) continue;
    if (R() < 0.55) continue;
    spots.push([x, z, R() < 0.12 ? 1 : 0]);
  }
  // the woods by the lake: dense
  for (const a of AREAS){
    if (a.k !== 'wood' && a.k !== 'wetland') continue;
    const P = toPts(a.p); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const p of P){ x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    const n = Math.min(900, Math.abs(areaXZ(P)) / 60);
    for (let k = 0; k < n * 3 && n > 0; k++){
      const x = x0 + R() * (x1 - x0), z = z0 + R() * (z1 - z0);
      if (x < BOUNDS.x0 - 30 || x > BOUNDS.x1 + 30 || z < BOUNDS.z0 - 30 || z > BOUNDS.z1 + 30) continue;
      if (inPoly(x, z, P) && ok(x, z) && R() < 0.4) spots.push([x, z, R() < 0.2 ? 1 : 0]);
    }
  }
  if (spots.length > 1800) spots.length = 1800;
  const N = spots.length;
  // few triangles each: there are well over a thousand trees
  const trunkG = new THREE.CylinderGeometry(0.16, 0.26, 1, 5, 1, true); trunkG.translate(0, 0.5, 0);
  const leafG = new THREE.DodecahedronGeometry(1, 0);
  const pineG = new THREE.ConeGeometry(1, 1, 8); pineG.translate(0, 0.5, 0);
  const trunks = new THREE.InstancedMesh(trunkG, mat('bark', { color: 0x5a4636 }), N);
  const nl = spots.filter((s) => !s[2]).length;
  const leaves = new THREE.InstancedMesh(leafG, mat('leaves', { color: 0xffffff, roughness: 0.85, flatShading: true }), nl);
  const pines = new THREE.InstancedMesh(pineG, mat('pine', { color: 0x2e4a2a, roughness: 0.9, flatShading: true }), Math.max(1, N - nl));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
  const greens = [0x4a7a34, 0x5a8a3a, 0x3e6a2e, 0x6a8a3a, 0x8a9a3a, 0xb08a30, 0xc06a28];
  let li = 0, pi = 0;
  spots.forEach(([x, z, pine], i) => {
    const s = 0.8 + R() * 0.6, th = (pine ? 1.4 : 3.2) * s;
    const gy = heightAt(x, z) - 0.05;
    m.compose(new THREE.Vector3(x, gy, z), q.identity(), new THREE.Vector3(s, th, s)); trunks.setMatrixAt(i, m);
    if (pine){ m.compose(new THREE.Vector3(x, gy + th * 0.6, z), q.identity(), new THREE.Vector3(2.2 * s, 7.5 * s, 2.2 * s)); pines.setMatrixAt(pi++, m); }
    else {
      const r = (2.4 + R() * 1.6) * s;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), R() * 6);
      m.compose(new THREE.Vector3(x, gy + th + r * 0.7, z), q, new THREE.Vector3(r, r * (0.85 + R() * 0.3), r)); leaves.setMatrixAt(li, m);
      // early autumn: mostly green, a few turning
      leaves.setColorAt(li, col.set(greens[R() < 0.8 ? (R() * 5) | 0 : 5 + ((R() * 2) | 0)])); li++;
    }
    markDisc(x, z, 0.25, BLOCK);
  });
  for (const t of [trunks, leaves, pines]){ t.castShadow = true; t.receiveShadow = true; t.instanceMatrix.needsUpdate = true; t.computeBoundingSphere(); root.add(t); }
  if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
  root.userData.treeCount = N;
}
export { tex };
