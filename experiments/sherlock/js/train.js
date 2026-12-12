// Where the mystery happens: six rooms in a row you can walk through, and the stormy night outside.
// The same plan dressed three ways (locations.js): the Midnight Express (carriages joined by gangways,
// the countryside rushing past), Blackwood Manor (a country house's rooms joined by doorways, a garden
// in the rain) and the SS Aurora (an ocean liner's rooms with portholes, the sea outside).
// Coordinates: the floor is y = 0, x runs across (±HW inside the walls), z runs along the building from
// the front (the baggage car / garage / engine room) to the back (the observation car / conservatory /
// promenade deck, and the open platform / terrace / aft deck beyond it). A train stands still: the
// countryside moves past it.
//
// Everything static is merged into one mesh per material (Batch). Walls and furniture are also kept as
// rectangles for walking into (tall ones stop your real head in VR; low ones only stop the stick).
// Lamps: glowing fixtures everywhere, and a few real point lights that follow you to the nearest ones.
import * as THREE from 'three';
import { V, clamp, Batch, mat, tex, noiseRng, textCanvas, roundRect } from './util.js';
import { loc, signName } from './locations.js';

// sizes for each look (set when a building is made; only one exists at a time)
const LOOKS = {
  train: { hw: 1.4, ceil: 2.45, doorH: 2.05, gap: 0.9, door: [-0.5, 0.5], sideDoor: [0.62, 1.35], win: 'rect' },
  // (1.5: the house and the ship have wide rooms, not carriage-wide corridors: at 3.8 m and 3.2 m across
  // they still looked like the train)
  manor: { hw: 4.5, ceil: 3.7, doorH: 2.7, gap: 0.3, door: [-0.9, 0.9], sideDoor: [1.0, 2.2], win: 'tall', light: 14 },
  ship: { hw: 2.4, ceil: 2.45, doorH: 2.0, gap: 0.5, door: [-0.5, 0.5], sideDoor: [0.9, 1.7], win: 'port' },
};
export let HW = 1.4;            // half the inside width
export let CEIL = 2.45;         // ceiling height
const T = 0.08;                 // wall thickness
let DOOR_H = 2.05;
const SLOTS = [
  { id: 'baggage', len: 13 }, { id: 'kitchen', len: 11 }, { id: 'dining', len: 15 },
  { id: 'lounge', len: 15 }, { id: 'sleeper', len: 20 }, { id: 'observation', len: 13 },
];
const PLATFORM = 2.4;
export const SPEED = 17;        // m/s the countryside rushes past (the train)
const titleCase = (s) => s.replace(/\b\w/g, (c) => c.toUpperCase());

// ---------- textures ----------
function woodTex(){
  return tex('wood', (g, S) => {
    const R = noiseRng(3);
    g.fillStyle = '#4a2414'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 900; i++){ const y = R() * S; g.strokeStyle = `rgba(${30 + R() * 40},${10 + R() * 18},${4},${0.25 + R() * 0.3})`; g.lineWidth = 1 + R() * 2; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= S; x += 32) g.lineTo(x, y + Math.sin(x * 0.02 + i) * 3); g.stroke(); }
    // panels
    g.strokeStyle = 'rgba(20,8,2,0.7)'; g.lineWidth = 6; g.strokeRect(10, 10, S - 20, S - 20);
    g.strokeStyle = 'rgba(160,90,50,0.35)'; g.lineWidth = 3; g.strokeRect(22, 22, S - 44, S - 44);
  }, { repeat: [1, 1] });
}
function carpetTex(name, a, b){
  return tex(name, (g, S) => {
    g.fillStyle = a; g.fillRect(0, 0, S, S);
    g.strokeStyle = b; g.lineWidth = 10;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++){ const x = i * S / 4 + S / 8, y = j * S / 4 + S / 8; g.beginPath(); g.moveTo(x, y - 40); g.lineTo(x + 40, y); g.lineTo(x, y + 40); g.lineTo(x - 40, y); g.closePath(); g.stroke(); }
    const R = noiseRng(9); for (let i = 0; i < 4000; i++){ g.fillStyle = `rgba(0,0,0,${R() * 0.12})`; g.fillRect(R() * S, R() * S, 2, 2); }
  });
}
function planksTex(){
  return tex('planks', (g, S) => {
    const R = noiseRng(5);
    for (let i = 0; i < 8; i++){ const c = 80 + R() * 30; g.fillStyle = `rgb(${c},${c * 0.7},${c * 0.45})`; g.fillRect(i * S / 8, 0, S / 8, S); g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(i * S / 8, 0, 3, S); }
    for (let i = 0; i < 1500; i++){ g.fillStyle = `rgba(30,20,10,${R() * 0.2})`; g.fillRect(R() * S, R() * S, 1, 8 + R() * 30); }
  });
}
function tilesTex(){
  return tex('tiles', (g, S) => {
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++){ g.fillStyle = (i + j) % 2 ? '#2a2a2e' : '#e8e4da'; g.fillRect(i * S / 8, j * S / 8, S / 8, S / 8); }
  });
}
function rainTex(){
  return tex('rain', (g, S) => {
    g.clearRect(0, 0, S, S);
    const R = noiseRng(11);
    for (let i = 0; i < 260; i++){
      const x = R() * S, y = R() * S, r = 1.5 + R() * 4;
      g.fillStyle = 'rgba(200,215,235,0.55)'; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      if (R() < 0.4){ g.strokeStyle = 'rgba(200,215,235,0.35)'; g.lineWidth = r * 0.8; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 6, y + 20 + R() * 60); g.stroke(); }
    }
  }, { repeat: [1, 1] });
}
function groundTex(){
  return tex('ground', (g, S) => {
    const R = noiseRng(21);
    g.fillStyle = '#1a2416'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 9000; i++){ const c = R(); g.fillStyle = c < 0.5 ? `rgba(40,58,30,${R() * 0.6})` : `rgba(10,14,8,${R() * 0.6})`; g.fillRect(R() * S, R() * S, 3 + R() * 6, 3 + R() * 6); }
  });
}
function mountainsTex(){
  return tex('mountains', (g, S) => {
    g.clearRect(0, 0, S * 2, S);
    const R = noiseRng(31);
    for (const [base, col, amp] of [[0.55, '#151b28', 0.35], [0.7, '#0e131c', 0.25]]){
      g.fillStyle = col; g.beginPath(); g.moveTo(0, S);
      let h = base; for (let x = 0; x <= S; x += 8){ h = clamp(h + (R() - 0.5) * 0.06, base - amp, base + 0.1); g.lineTo(x, S * h); }
      g.lineTo(S, S); g.closePath(); g.fill();
    }
  }, { size: 1024 });
}

// the manor's walls: green damask wallpaper
function wallpaperTex(){
  return tex('wallpaper', (g, S) => {
    g.fillStyle = '#2e4a36'; g.fillRect(0, 0, S, S);
    g.fillStyle = 'rgba(200,180,110,0.22)';
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++){
      const x = i * S / 4 + (j % 2) * S / 8 + S / 16, y = j * S / 4 + S / 8;
      g.beginPath(); g.ellipse(x, y, 20, 34, 0, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.moveTo(x, y - 52); g.quadraticCurveTo(x + 28, y, x, y + 52); g.quadraticCurveTo(x - 28, y, x, y - 52); g.globalAlpha = 0.6; g.fill(); g.globalAlpha = 1;
    }
    for (let x = 0; x < S; x += S / 16){ g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(x, 0, 2, S); }
  });
}
// the ship's walls: cream painted panels with rivets
function shipWallTex(){
  return tex('shipwall', (g, S) => {
    g.fillStyle = '#e8e2d2'; g.fillRect(0, 0, S, S);
    g.strokeStyle = 'rgba(90,80,60,0.35)'; g.lineWidth = 4; g.strokeRect(4, 4, S - 8, S - 8);
    g.fillStyle = 'rgba(90,80,60,0.4)'; for (let k = 16; k < S; k += 40){ for (const [x, y] of [[k, 14], [k, S - 14], [14, k], [S - 14, k]]){ g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); } }
  });
}
function teakTex(){
  return tex('teak', (g, S) => {
    const R = noiseRng(55);
    for (let i = 0; i < 10; i++){ const c = 130 + R() * 30; g.fillStyle = `rgb(${c},${c * 0.68},${c * 0.4})`; g.fillRect(0, i * S / 10, S, S / 10); g.fillStyle = '#1a120a'; g.fillRect(0, i * S / 10, S, 4); }
    for (let i = 0; i < 1200; i++){ g.fillStyle = `rgba(60,30,10,${R() * 0.15})`; g.fillRect(R() * S, R() * S, 10 + R() * 40, 1); }
  });
}
function parquetTex(){
  return tex('parquet', (g, S) => {
    const R = noiseRng(57), n = 8, w = S / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++){
      const c = 90 + R() * 30; g.fillStyle = `rgb(${c},${c * 0.62},${c * 0.36})`; g.fillRect(i * w, j * w, w, w);
      g.strokeStyle = 'rgba(30,15,5,0.5)'; g.lineWidth = 2;
      for (let k = 1; k < 4; k++){ g.beginPath(); if ((i + j) % 2){ g.moveTo(i * w + k * w / 4, j * w); g.lineTo(i * w + k * w / 4, j * w + w); } else { g.moveTo(i * w, j * w + k * w / 4); g.lineTo(i * w + w, j * w + k * w / 4); } g.stroke(); }
    }
  });
}
function stoneTex(name, a, b){
  return tex(name, (g, S) => {
    const R = noiseRng(61);
    g.fillStyle = a; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++){ const c = R() * 0.12; g.fillStyle = `rgba(0,0,0,${c})`; g.fillRect(i * S / 4 + 3, j * S / 4 + 3, S / 4 - 6, S / 4 - 6); }
    g.strokeStyle = b; g.lineWidth = 5; for (let k = 0; k <= 4; k++){ g.beginPath(); g.moveTo(0, k * S / 4); g.lineTo(S, k * S / 4); g.moveTo(k * S / 4, 0); g.lineTo(k * S / 4, S); g.stroke(); }
  });
}
function plateTex(){
  return tex('plate', (g, S) => {
    g.fillStyle = '#5a5e64'; g.fillRect(0, 0, S, S);
    g.fillStyle = '#7a7e84';
    for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++){ g.save(); g.translate(i * S / 12 + S / 24, j * S / 12 + S / 24); g.rotate((i + j) % 2 ? 0.8 : -0.8); g.fillRect(-12, -3, 24, 6); g.restore(); }
  });
}
function lawnTex(){
  return tex('lawn', (g, S) => {
    const R = noiseRng(71);
    g.fillStyle = '#16260f'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 12000; i++){ g.fillStyle = R() < 0.5 ? `rgba(40,70,25,${R() * 0.5})` : `rgba(5,12,4,${R() * 0.5})`; g.fillRect(R() * S, R() * S, 2, 4 + R() * 6); }
  });
}

// a sign: big light text on a dark plaque
function signTex(name, text, w = 512, h = 128){
  return tex('sign-' + name, (g) => {
    g.canvas.width = w; g.canvas.height = h;
    g.fillStyle = '#1c1208'; roundRect(g, 0, 0, w, h, 18); g.fill();
    g.strokeStyle = '#c8a050'; g.lineWidth = 8; roundRect(g, 6, 6, w - 12, h - 12, 14); g.stroke();
    g.fillStyle = '#f4dc9a'; g.textAlign = 'center'; g.textBaseline = 'middle';
    let fs = h * 0.56; g.font = `bold ${fs}px Georgia, serif`; while (g.measureText(text).width > w - 40){ fs -= 2; g.font = `bold ${fs}px Georgia, serif`; }
    g.fillText(text, w / 2, h / 2 + 2);
  }, { size: Math.max(w, h) });
}

export class Train {
  constructor(scene, locationId = 'train'){
    this.scene = scene;
    this.L = loc(locationId); this.look = this.L.look;
    const K = this.K = LOOKS[this.look];
    HW = K.hw; CEIL = K.ceil; DOOR_H = K.doorH; this.GAP = K.gap;
    this.group = new THREE.Group(); scene.add(this.group);
    this.walls = [];        // { x0, z0, x1, z1, tall }
    this.items = [];        // things you can look at: { id, name, pos, proxy, text }
    this.lamps = [];        // lamp positions (for the moving point lights)
    this.cars = {};
    this.proxies = new THREE.Group(); this.proxies.visible = false; this.group.add(this.proxies);
    this.spots = {};        // places people stand: place id → [{ x, z, yaw }]
    this.own = [];          // textures and materials made just for this building (freed by dispose)
    this.M = {
      wood: mat('wood', { map: woodTex(), rough: 0.55 }),
      woodDark: mat('woodDark', { color: 0x2a140a, rough: 0.5 }),
      ceiling: mat('ceiling', { color: 0xe8dcc0, rough: 0.9 }),
      brass: mat('brass', { color: 0xc8a050, rough: 0.35, metal: 0.8 }),
      red: mat('redCarpet', { map: carpetTex('carpet-red', '#6a1418', '#8a2a20'), rough: 0.95 }),
      blue: mat('blueCarpet', { map: carpetTex('carpet-blue', '#1a2a4a', '#2a3a6a'), rough: 0.95 }),
      green: mat('greenCarpet', { map: carpetTex('carpet-green', '#1a3424', '#2a4a30'), rough: 0.95 }),
      planks: mat('planks', { map: planksTex(), rough: 0.9 }),
      tiles: mat('tiles', { map: tilesTex(), rough: 0.4 }),
      cloth: mat('tablecloth', { color: 0xf4f0e6, rough: 0.9 }),
      velvet: mat('velvet', { color: 0x6a1a24, rough: 0.95 }),
      greenVelvet: mat('greenVelvet', { color: 0x1e4a2e, rough: 0.95 }),
      leather: mat('leather', { color: 0x4a2a18, rough: 0.6 }),
      steel: mat('steel', { color: 0x8a9098, rough: 0.4, metal: 0.7 }),
      iron: mat('iron', { color: 0x2a2a2e, rough: 0.6, metal: 0.5 }),
      white: mat('whiteEnamel', { color: 0xf0f0ea, rough: 0.3 }),
      crate: mat('crate', { color: 0x8a6a40, rough: 0.9 }),
      canvas: mat('canvasBag', { color: 0x9a8a6a, rough: 1 }),
      bedding: mat('bedding', { color: 0xe8e4f0, rough: 0.9 }),
      blanket: mat('blanket', { color: 0x2a3a6a, rough: 0.95 }),
      book: mat('books', { color: 0x6a2a1a, rough: 0.8 }),
      lamp: mat('lamp', { color: 0xfff0c0, emissive: 0xffd890, emissiveIntensity: 1.6, rough: 0.5 }),
      glass: mat('glass', { color: 0x9ab0c8, map: rainTex(), transparent: true, opacity: 0.32, rough: 0.05, metal: 0.2, depthWrite: false }),
      black: mat('blackPaint', { color: 0x141414, rough: 0.6 }),
      plant: mat('plant', { color: 0x2a5a2a, rough: 0.8 }),
      paper: mat('paper', { color: 0xf0ead8, rough: 0.9 }),
    };
    const M = this.M;
    // the look: walls (above the dado / below it), frames, floors, the joins between rooms
    if (this.look === 'manor'){
      Object.assign(M, { wall: mat('wallpaper', { map: wallpaperTex(), rough: 0.85 }), dado: M.wood, frame: mat('whitePaint', { color: 0xece6d8, rough: 0.6 }), ceiling: mat('plaster', { color: 0xf2eee4, rough: 0.95 }),
        joinFloor: mat('parquet', { map: parquetTex(), rough: 0.6 }), joinWall: mat('wallpaper'), outsideFloor: mat('flagstones', { map: stoneTex('flagstones', '#6a665e', '#3a3832'), rough: 0.95 }), rail: mat('stoneRail', { color: 0x9a948a, rough: 0.9 }), canopy: mat('awning', { color: 0x5a1a1a, rough: 0.9 }) });
      M.floors = { baggage: mat('concrete', { map: stoneTex('concrete', '#5a5852', '#4a4842'), rough: 1 }), kitchen: M.tiles, dining: M.joinFloor, lounge: M.red, sleeper: M.blue, observation: mat('conservatoryTiles', { map: stoneTex('terracotta', '#8a4a30', '#5a3020'), rough: 0.8 }) };
    } else if (this.look === 'ship'){
      Object.assign(M, { wall: mat('shipWall', { map: shipWallTex(), rough: 0.6 }), dado: mat('teakPanel', { map: teakTex(), rough: 0.5 }), frame: M.brass, ceiling: mat('shipCeiling', { color: 0xf4f2ea, rough: 0.8 }),
        joinFloor: mat('plate', { map: plateTex(), rough: 0.5, metal: 0.4 }), joinWall: mat('shipWall'), outsideFloor: mat('teakDeck', { map: teakTex(), rough: 0.7 }), rail: mat('shipRail', { color: 0xf0f0ea, rough: 0.4 }), canopy: mat('shipCanopy', { color: 0xf0ece0, rough: 0.8 }) });
      M.floors = { baggage: M.joinFloor, kitchen: M.tiles, dining: M.red, lounge: M.blue, sleeper: M.green, observation: M.outsideFloor };
    } else {
      Object.assign(M, { wall: M.wood, dado: M.wood, frame: M.brass, joinFloor: M.iron, joinWall: M.black, outsideFloor: M.iron, rail: M.brass, canopy: M.black });
      M.floors = { baggage: M.planks, kitchen: M.tiles, dining: M.red, lounge: M.green, sleeper: M.blue, observation: M.red };
    }
    const B = this.B = new Batch();
    let z = 0;
    SLOTS.forEach((S0, i) => {
      const C = { id: S0.id, len: S0.len, name: titleCase(this.L.rooms[S0.id]), door: S0.id === 'sleeper' ? K.sideDoor : K.door, z0: z, z1: z + S0.len, i };
      this.cars[C.id] = C;
      z += C.len;
      if (i < SLOTS.length - 1){
        const next = SLOTS[i + 1].id === 'sleeper' ? K.sideDoor : K.door;
        this.gangway(C, { door: next }, z, z + this.GAP); z += this.GAP;
      }
    });
    this.length = z;
    for (const C of Object.values(this.cars)){ this.shell(C); this[C.id](C); }
    this.platform(this.cars.observation);
    this.meshes = B.build(this.group);
    this.boxLog = B.log;
    this.buildOutside();
    this.buildLights();
  }
  // free everything this building made (shared cached materials and textures stay)
  dispose(){
    for (const o of [this.group, this.outside, this.sky, this.hemi, this.moon, ...this.pool]) if (o) o.removeFromParent();
    const seen = new Set();
    for (const root of [this.group, this.outside, this.sky]) root && root.traverse((o) => {
      if (o.geometry && !o.geometry.userData.keep && !seen.has(o.geometry)){ seen.add(o.geometry); o.geometry.dispose(); }
      const m = o.material; if (m && m.userData && m.userData.own && !seen.has(m)){ seen.add(m); if (m.map) m.map.dispose(); m.dispose(); }
    });
    if (this.sky) this.sky.material.dispose();
    if (this.sea) this.sea.material.dispose();
    if (this.rain) this.rain.material.dispose();
  }
  // ---------- helpers ----------
  wall(x0, z0, x1, z1, tall = true){ this.walls.push({ x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), tall }); }
  item(id, name, pos, r, text, extra = {}){
    const proxy = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), mat('proxy', { basic: true }));
    proxy.position.copy(pos); proxy.userData.item = id; this.proxies.add(proxy);
    const it = { id, name, pos: pos.clone(), r, text, proxy, ...extra };
    this.items.push(it); return it;
  }
  // a little brass table lamp with a glowing shade
  tableLamp(x, y, z){
    const B = this.B;
    const base = new THREE.CylinderGeometry(0.05, 0.06, 0.02, 12); base.translate(x, y + 0.01, z); B.add(base, this.M.brass);
    const stem = new THREE.CylinderGeometry(0.008, 0.008, 0.2, 6); stem.translate(x, y + 0.12, z); B.add(stem, this.M.brass);
    const shade = new THREE.CylinderGeometry(0.035, 0.075, 0.09, 14); shade.translate(x, y + 0.24, z); B.add(shade, this.M.lamp);
    this.lamps.push(V(x, y + 0.3, z));
  }
  spot(place, x, z, yaw){ (this.spots[place] = this.spots[place] || []).push({ x, z, yaw }); }
  sign(text, x, y, z, rotY = 0, w = 0.9, h = 0.22){
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: signTex(text, text, 512, Math.round(512 * h / w)), toneMapped: false }));
    m.position.set(x, y, z); m.rotation.y = rotY; this.group.add(m); return m;
  }
  lamp(x, y, z, kind = 'ceiling'){
    const B = this.B;
    // (the brass rim hangs 1.2 cm below the ceiling, the glowing glass below that: nothing flush)
    if (kind === 'ceiling'){ B.box(x - 0.22, y - 0.012, z - 0.22, x + 0.22, y, z + 0.22, this.M.brass, 1, 'lamp-rim'); B.box(x - 0.18, y - 0.07, z - 0.18, x + 0.18, y - 0.024, z + 0.18, this.M.lamp, 1, 'lamp'); }
    else if (kind === 'chandelier'){
      // a brass rod, a ring and a circle of glowing candle bulbs, hanging well below the high ceiling
      const rod = new THREE.CylinderGeometry(0.012, 0.012, 0.7, 6); rod.translate(x, y - 0.35, z); B.add(rod, this.M.brass);
      const ring = new THREE.TorusGeometry(0.42, 0.02, 6, 24); ring.rotateX(Math.PI / 2); ring.translate(x, y - 0.72, z); B.add(ring, this.M.brass);
      const hub = new THREE.SphereGeometry(0.09, 10, 8); hub.translate(x, y - 0.74, z); B.add(hub, this.M.brass);
      for (let k = 0; k < 8; k++){ const a = k / 8 * Math.PI * 2, bx = x + Math.cos(a) * 0.42, bz = z + Math.sin(a) * 0.42; const b = new THREE.SphereGeometry(0.045, 8, 6); b.scale(1, 1.4, 1); b.translate(bx, y - 0.65, bz); B.add(b, this.M.lamp); }
      this.lamps.push(V(x, y - 0.8, z)); return;
    } else { const g = new THREE.SphereGeometry(0.07, 10, 8); g.translate(x, y, z); B.add(g, this.M.lamp); }
    this.lamps.push(V(x, y - 0.15, z));
  }
  // a side wall from z0 to z1 at side s (-1 left, +1 right) with windows [{ z0, z1 }] between ya and yb
  // (ya / yb default to the look's: tall sash windows in the manor; on the ship small square openings
  // behind round portholes, unless big is set, as on the promenade deck)
  sideWall(s, z0, z1, wins, ya, yb, { big = false } = {}){
    const B = this.B, M = this.M, xa = s < 0 ? -HW - T : HW, xb = s < 0 ? -HW : HW + T;
    const port = this.look === 'ship' && !big;
    if (ya == null){ ya = this.look === 'manor' ? 0.75 : 0.95; yb = this.look === 'manor' ? CEIL - 0.45 : 1.95; }
    if (port){ ya = 1.22; yb = 1.7; wins = wins.map((w) => { const c = (w.z0 + w.z1) / 2; return { z0: c - 0.24, z1: c + 0.24 }; }); }
    const lower = Math.min(ya, 0.95);
    B.box(xa, 0, z0, xb, lower, z1, M.dado, 1.2, 'dado');
    if (lower < ya) B.box(xa, lower, z0, xb, ya, z1, M.wall, 1.2, 'wall');
    B.box(xa, yb, z0, xb, CEIL, z1, M.wall, 1.2, 'wall');
    let z = z0;
    for (const w of wins){
      B.box(xa, ya, z, xb, yb, w.z0, M.wall, 1.2, 'wall');
      const gl = new THREE.PlaneGeometry(w.z1 - w.z0, yb - ya); gl.rotateY(s < 0 ? Math.PI / 2 : -Math.PI / 2); gl.translate((xa + xb) / 2, (ya + yb) / 2, (w.z0 + w.z1) / 2);
      B.add(gl, M.glass);
      const fx = s < 0 ? xb + 0.01 : xa - 0.01, fx2 = s < 0 ? xb + 0.04 : xa - 0.04;
      if (port){
        // a round porthole: a wall-coloured plate with a round hole over the square opening, and a brass ring
        const sh = new THREE.Shape(); sh.moveTo(-0.27, -0.27); sh.lineTo(0.27, -0.27); sh.lineTo(0.27, 0.27); sh.lineTo(-0.27, 0.27); sh.lineTo(-0.27, -0.27);
        const hole = new THREE.Path(); hole.absarc(0, 0, 0.2, 0, Math.PI * 2, true); sh.holes.push(hole);
        const plate = new THREE.ShapeGeometry(sh, 24); plate.rotateY(s < 0 ? Math.PI / 2 : -Math.PI / 2); plate.translate(fx, (ya + yb) / 2, (w.z0 + w.z1) / 2);
        B.add(plate, M.wall);
        const ring = new THREE.TorusGeometry(0.215, 0.022, 8, 28); ring.rotateY(Math.PI / 2); ring.translate(s < 0 ? xb + 0.025 : xa - 0.025, (ya + yb) / 2, (w.z0 + w.z1) / 2);
        B.add(ring, M.brass);
      } else B.box(Math.min(fx, fx2), ya - 0.04, w.z0 - 0.03, Math.max(fx, fx2), ya, w.z1 + 0.03, M.frame, 1, 'sill');
      z = w.z1;
    }
    B.box(xa, ya, z, xb, yb, z1, M.wall, 1.2, 'wall');
    this.wall(xa, z0, xb, z1, true);
  }
  windows(z0, z1, w = 1.0, gap = 0.55){
    if (this.look === 'manor'){ w *= 0.85; gap += 0.4; }
    const out = [], n = Math.floor((z1 - z0 - gap) / (w + gap)), start = z0 + (z1 - z0 - (n * w + (n - 1) * gap)) / 2;
    for (let i = 0; i < n; i++) out.push({ z0: start + i * (w + gap), z1: start + i * (w + gap) + w });
    return out;
  }
  // an end wall at z (the wall's inside face) with a doorway [d0, d1]; dir +1 if the car is on the +z side
  endWall(z, dir, door, closed = false){
    const B = this.B, M = this.M, za = dir > 0 ? z - 0.1 : z, zb = dir > 0 ? z : z + 0.1;
    B.box(-HW, 0, za, door[0], CEIL, zb, M.wall, 1.2, 'end');
    B.box(door[1], 0, za, HW, CEIL, zb, M.wall, 1.2, 'end');
    B.box(door[0], DOOR_H, za, door[1], CEIL, zb, M.wall, 1.2, 'end');
    this.wall(-HW, za, door[0], zb); this.wall(door[1], za, HW, zb);
    // door frame, 1 cm proud on both sides
    for (const [fz0, fz1] of [[za - 0.03, za - 0.01], [zb + 0.01, zb + 0.03]]){
      B.box(door[0] - 0.06, 0, fz0, door[0], DOOR_H + 0.06, fz1, M.frame, 1, 'frame');
      B.box(door[1], 0, fz0, door[1] + 0.06, DOOR_H + 0.06, fz1, M.frame, 1, 'frame');
      B.box(door[0], DOOR_H, fz0, door[1], DOOR_H + 0.06, fz1, M.frame, 1, 'frame');
    }
    if (closed){ B.box(door[0], 0, za + 0.03, door[1], DOOR_H, zb - 0.03, M.woodDark, 1, 'door'); this.wall(door[0], za, door[1], zb); }
  }
  shell(C){
    const B = this.B, M = this.M;
    B.box(-HW - T, -0.12, C.z0, HW + T, 0, C.z1, M.floors[C.id], 1, 'floor');
    if (this.look === 'manor' && C.id === 'observation') this.glassRoof(C);
    else B.box(-HW - T, CEIL, C.z0, HW + T, CEIL + 0.1, C.z1, M.ceiling, 1, 'ceiling');
    this.endWall(C.z0, 1, C.i > 0 ? C.door : this.K.door, C.i === 0);
    this.endWall(C.z1, -1, C.door, false);
    // the room's name over each end door, on the inside
    const sw = Math.min(1.1, C.door[1] - C.door[0] + 0.5), sx = (C.door[0] + C.door[1]) / 2, name = signName(this.L.rooms[C.id]);
    this.sign(name, sx, DOOR_H + 0.2, C.z0 + 0.02, 0, sw, 0.2);
    this.sign(name, sx, DOOR_H + 0.2, C.z1 - 0.02, Math.PI, sw, 0.2);
    // ceiling lamps (a chandelier-ish double row in the manor's wider rooms)
    const chand = this.look === 'manor' && (C.id === 'dining' || C.id === 'lounge');
    const xs = C.id === 'sleeper' ? [(this.K.sideDoor[0] + HW) / 2] : this.look === 'manor' && !chand ? [-HW / 2, HW / 2] : [0];
    if (!(this.look === 'manor' && C.id === 'observation')) for (let z = C.z0 + 2.2; z < C.z1 - 1; z += 3.6) for (const x of xs) this.lamp(x, CEIL, z, chand ? 'chandelier' : 'ceiling');
  }
  gangway(a, b, z0, z1){
    const B = this.B, M = this.M;
    const x0 = Math.min(a.door[0], b.door[0]) - 0.05, x1 = Math.max(a.door[1], b.door[1]) + 0.05;
    // the end walls already stop at z0/z1 (0.1 thick), so the join sits between them
    B.box(x0 - 0.06, -0.12, z0, x1 + 0.06, -0.01, z1, M.joinFloor, 1, 'gang-floor');
    const za = z0 + 0.1, zb = z1 - 0.1;
    if (zb - za > 0.02){
      B.box(x0 - 0.06, 0, za, x0, DOOR_H + 0.1, zb, M.joinWall, 1, 'gang-wall');
      B.box(x1, 0, za, x1 + 0.06, DOOR_H + 0.1, zb, M.joinWall, 1, 'gang-wall');
      B.box(x0 - 0.06, DOOR_H + 0.1, za, x1 + 0.06, DOOR_H + 0.16, zb, M.joinWall, 1, 'gang-roof');
    }
    this.wall(x0 - 0.06, z0 - 0.1, x0, z1 + 0.1); this.wall(x1, z0 - 0.1, x1 + 0.06, z1 + 0.1);
    // the doorway walls of each car stop people walking sideways into the gap
    this.wall(-HW, z0, x0 - 0.06, z1); this.wall(x1 + 0.06, z0, HW, z1);
  }
  // ---------- the cars ----------
  baggage(C){
    const B = this.B, M = this.M, z0 = C.z0, z1 = C.z1;
    this.sideWall(-1, z0, z1, this.windows(z0 + 1, z1 - 1, 0.7, 2.2), 1.45, 1.95);
    this.sideWall(1, z0, z1, this.windows(z0 + 1, z1 - 1, 0.7, 2.2), 1.45, 1.95);
    // crates and trunks along both walls (grey machinery in the engine room; the manor's old car is on the left)
    const R = noiseRng(7), ship = this.look === 'ship', manor = this.look === 'manor';
    const machine = mat('machine', { color: 0x4a5a5a, rough: 0.5, metal: 0.6 });
    for (let z = z0 + 0.6; z < z1 - 1.2; z += 1.15){
      for (const s of [-1, 1]){
        if (s > 0 && z > z0 + 6 && z < z0 + 9.5) continue;     // (the workbench)
        if (manor && s < 0 && z > z0 + 7.6 && z < z1 - 0.6) continue;   // (the car)
        const w = 0.55 + R() * 0.3, h = 0.45 + R() * 0.5, x = s * (HW - w / 2 - 0.02);
        B.box(x - w / 2, 0, z, x + w / 2, h, z + 0.95, ship ? machine : R() < 0.5 ? M.crate : M.leather, 1.5, 'crate');
        if (R() < 0.5) B.box(x - w / 2 + 0.05, h, z + 0.1, x + w / 2 - 0.05, h + 0.3 + R() * 0.2, z + 0.75, M.canvas, 1.5, 'bag');
        this.wall(x - w / 2, z, x + w / 2, z + 0.95, false);
      }
    }
    // the workbench, tools on the wall over it
    const wz = z0 + 6.2;
    B.box(HW - 0.6, 0.82, wz, HW, 0.88, wz + 3.2, M.woodDark, 1, 'bench'); B.box(HW - 0.55, 0, wz + 0.05, HW - 0.5, 0.82, wz + 0.1, M.woodDark, 1, 'leg'); B.box(HW - 0.55, 0, wz + 3.1, HW - 0.5, 0.82, wz + 3.15, M.woodDark, 1, 'leg');
    // the tool board stops below the windows (their sills start at 1.41 m)
    B.box(HW - 0.03, 0.95, wz + 0.2, HW - 0.01, 1.38, wz + 3.0, M.planks, 1, 'toolboard');
    for (let k = 0; k < 6; k++){ if (k === 3) continue; B.box(HW - 0.06, 1.0 + (k % 2) * 0.05, wz + 0.4 + k * 0.45, HW - 0.03, 1.3 + (k % 2) * 0.05, wz + 0.48 + k * 0.45, M.steel, 1, 'tool'); }
    B.box(HW - 0.45, 0.88, wz + 2.3, HW - 0.1, 1.08, wz + 2.8, mat('redTin', { color: 0xa82a1a, rough: 0.5, metal: 0.4 }), 1, 'toolbox');
    this.wall(HW - 0.6, wz, HW, wz + 3.2, false);
    const Iw = this.L.items.workbench;
    this.item('workbench', Iw[0], V(HW - 0.3, 1.1, wz + 1.6), 0.5, Iw[1], { home: 'wrench', plain: Iw[2] });
    if (manor) this.vintageCar(-HW + 0.95, z0 + 8.6);
    if (ship){
      // pipes along the ceiling, a big engine casing in the middle of the far end
      for (const x of [-HW + 0.25, HW - 0.25]){ const pp = new THREE.CylinderGeometry(0.08, 0.08, z1 - z0 - 0.4, 10); pp.rotateX(Math.PI / 2); pp.translate(x, CEIL - 0.25, (z0 + z1) / 2); B.add(pp, M.steel); }
      const cas = new THREE.CylinderGeometry(0.55, 0.55, 2.2, 18); cas.rotateX(Math.PI / 2); cas.translate(0, 0.6, z1 - 2.2); B.add(cas, machine); this.wall(-0.6, z1 - 3.4, 0.6, z1 - 1.0, false);
    }
    // an oil drum
    const drum = new THREE.CylinderGeometry(0.3, 0.3, 0.85, 16); drum.translate(-HW + 0.35, 0.425, z1 - 0.8); B.add(drum, mat('drum', { color: 0x2a4a2a, rough: 0.5, metal: 0.4 })); this.wall(-HW, z1 - 1.1, -HW + 0.65, z1 - 0.5, false);
    // the locked door to the engine
    this.item('engine-door', this.L.items.front[0], V(0, 1.2, z0 + 0.15), 0.5, this.L.items.front[1]);
    this.lamp(-1.0, 2.1, z0 + 4, 'bulb');
    this.spot('baggage', -0.2, z0 + 4.2, Math.PI / 2); this.spot('baggage', 0.35, z0 + 4.9, -Math.PI * 0.7); this.spot('baggage', 0.1, z1 - 2.5, 0);
    this.sceneSpot('baggage', { body: { x: 0, z: z0 + 7.5, yaw: 0.4 }, weapon: { x: -0.55, z: z0 + 6.6 }, puddle: { x: 0.15, z: z0 + 8.3 } });
  }
  kitchen(C){
    const B = this.B, M = this.M, z0 = C.z0, z1 = C.z1;
    this.sideWall(-1, z0, z1, []);       // (the counter side: shelves instead of windows)
    this.sideWall(1, z0, z1, this.windows(z0 + 0.5, z1 - 0.5));
    // counter along the left wall, stove, sink, shelves above
    const cx = -HW + 0.62;
    B.box(-HW, 0, z0 + 0.6, cx, 0.88, z1 - 0.6, M.white, 1, 'counter');
    B.box(-HW, 0.88, z0 + 0.6, cx + 0.02, 0.92, z1 - 0.6, M.steel, 1, 'worktop');
    this.wall(-HW, z0 + 0.6, cx + 0.02, z1 - 0.6, false);
    const sz = z0 + 3.5;
    B.box(-HW + 0.06, 0.92, sz, cx - 0.04, 0.98, sz + 1.0, M.iron, 1, 'stove');
    for (const dz of [0.25, 0.75]){ const r = new THREE.CylinderGeometry(0.12, 0.12, 0.02, 14); r.translate(-HW + 0.32, 0.99, sz + dz); B.add(r, M.black); }
    B.box(-HW + 0.1, 0.8, sz + 2.2, cx - 0.08, 0.93, sz + 2.8, M.steel, 1, 'sink');
    for (const y of [1.45, 1.85]) B.box(-HW, y, z0 + 0.8, -HW + 0.32, y + 0.04, z1 - 0.8, M.woodDark, 1, 'shelf');
    // jars and tins on the shelves
    const R = noiseRng(13);
    for (let z = z0 + 1; z < z1 - 1; z += 0.28){ if (R() < 0.3) continue; const h = 0.12 + R() * 0.16, c = new THREE.CylinderGeometry(0.06, 0.06, h, 10); c.translate(-HW + 0.16, 1.49 + h / 2 + (R() < 0.5 ? 0.4 : 0), z); B.add(c, R() < 0.5 ? M.brass : M.white); }
    // pans hanging over the stove (one hook is empty if the pan is the weapon)
    this.panHooks = V(-HW + 0.3, 1.25, sz + 0.5);
    this.item('stove', 'The stove', V(-HW + 0.32, 1.1, sz + 0.5), 0.45, 'A big iron stove, still warm. Pans hang over it, but one hook is empty: the heavy frying pan is gone!', { home: 'pan', plain: 'A big iron stove, still warm. Pans hang over it.' });
    this.item('kitchen-shelf', 'The shelves', V(-HW + 0.2, 1.6, sz + 4.2), 0.45, 'Jars of sugar, tea and spices. There\'s a gap where the rolling pin usually lies.', { home: 'rollingpin', plain: 'Jars of sugar, tea and spices, and a wooden rolling pin.' });
    // flour sacks
    for (let k = 0; k < 3; k++){ const s = new THREE.SphereGeometry(0.28, 12, 8); s.scale(1, 1.3, 0.8); s.translate(HW - 0.35, 0.36, z1 - 1.2 - k * 0.55); B.add(s, M.canvas); }
    this.wall(HW - 0.65, z1 - 2.6, HW, z1 - 0.9, false);
    // an icebox
    B.box(HW - 0.7, 0, z0 + 0.4, HW, 1.6, z0 + 1.2, M.white, 1, 'icebox'); this.wall(HW - 0.7, z0 + 0.4, HW, z0 + 1.2, true);
    this.lamp(0, CEIL, z0 + 3.5); this.lamp(0, CEIL, z0 + 7.5);
    if (this.look === 'manor'){
      // a big scrubbed kitchen table, a dresser of plates on the right
      B.box(1.2, 0.8, z0 + 3.0, 2.2, 0.86, z0 + 6.6, mat('pine', { color: 0xc8a878, rough: 0.8 }), 1, 'kitchen-table');
      for (const x of [1.25, 2.1]) for (const z of [z0 + 3.1, z0 + 6.45]) B.box(x, 0, z, x + 0.06, 0.8, z + 0.06, M.woodDark, 1, 'table-leg');
      this.wall(1.2, z0 + 3.0, 2.2, z0 + 6.6, false);
      B.box(HW - 0.45, 0, z0 + 7.2, HW, 2.2, z0 + 8.8, M.woodDark, 1, 'dresser'); this.wall(HW - 0.45, z0 + 7.2, HW, z0 + 8.8, true);
      for (let k = 0; k < 6; k++){ const pl = new THREE.CylinderGeometry(0.13, 0.13, 0.02, 16); pl.rotateZ(Math.PI / 2); pl.translate(HW - 0.47, 1.5 + (k % 2) * 0.4, z0 + 7.5 + Math.floor(k / 2) * 0.5); B.add(pl, M.white); }
    }
    this.spot('kitchen', 0.2, z0 + 5.2, Math.PI); this.spot('kitchen', 0.25, z0 + 4.2, 0); this.spot('kitchen', -0.3, z0 + 3.0, -Math.PI / 2);
    this.sceneSpot('kitchen', { body: { x: 0.25, z: z0 + 5.5, yaw: 0.1 }, weapon: { x: 0.85, z: z0 + 4.7 }, puddle: { x: 0.05, z: z0 + 6.6 } });
  }
  dining(C){
    if (this.look === 'manor') return this.diningRoom(C);
    if (this.look === 'ship') return this.diningSaloon(C);
    const B = this.B, M = this.M, z0 = C.z0, z1 = C.z1;
    const wins = this.windows(z0 + 0.8, z1 - 2.6, 1.1, 1.1);
    this.sideWall(-1, z0, z1, wins); this.sideWall(1, z0, z1, wins);
    // tables by each window, two chairs each, a lamp on each table
    this.tables = [];
    for (const w of wins){
      const zc = (w.z0 + w.z1) / 2;
      for (const s of [-1, 1]){
        const xa = s < 0 ? -HW : 0.55, xb = s < 0 ? -0.55 : HW;
        B.box(xa, 0.74, zc - 0.45, xb, 0.78, zc + 0.45, M.cloth, 1, 'table');
        B.box((xa + xb) / 2 - 0.05, 0, zc - 0.05, (xa + xb) / 2 + 0.05, 0.74, zc + 0.05, M.brass, 1, 'table-leg');
        for (const dz of [-0.75, 0.75]){
          B.box(xa + 0.08, 0.44, zc + dz - 0.22, xb - 0.08, 0.5, zc + dz + 0.22, M.velvet, 1, 'chair');
          const back = dz < 0 ? [zc + dz - 0.26, zc + dz - 0.2] : [zc + dz + 0.2, zc + dz + 0.26];
          B.box(xa + 0.08, 0.5, back[0], xb - 0.08, 1.15, back[1], M.velvet, 1, 'chair-back');
          B.box(xa + 0.12, 0, zc + dz - 0.18, xa + 0.16, 0.44, zc + dz + 0.18, M.woodDark, 1, 'chair-leg');
        }
        this.wall(xa, zc - 1.0, xb, zc + 1.0, false);
        this.tableLamp(s * (HW - 0.16), 0.78, zc + 0.3);
        this.tables.push({ x: (xa + xb) / 2, z: zc, s });
        // plates and glasses on some tables
        if ((zc * 7 + s) % 3 > 1){ const p = new THREE.CylinderGeometry(0.11, 0.09, 0.015, 16); p.translate((xa + xb) / 2 - s * 0.1, 0.79, zc - 0.2); B.add(p, M.white); }
      }
    }
    // the bar at the back of the car
    const bz = z1 - 2.2;
    B.box(-HW, 0, bz, 0.2, 1.05, bz + 0.5, M.woodDark, 1, 'bar'); B.box(-HW, 1.05, bz - 0.04, 0.24, 1.09, bz + 0.54, M.brass, 1, 'bar-top');
    this.wall(-HW, bz, 0.24, bz + 0.5, false);
    for (let k = 0; k < 7; k++){ const b = new THREE.CylinderGeometry(0.04, 0.045, 0.3, 8); b.translate(-HW + 0.2 + k * 0.16, 1.55, z1 - 0.25); B.add(b, k % 2 ? mat('bottleGreen', { color: 0x1a4a2a, rough: 0.1 }) : mat('bottleBrown', { color: 0x5a2a0a, rough: 0.1 })); }
    B.box(-HW, 1.38, z1 - 0.4, 0.2, 1.4, z1 - 0.1, M.woodDark, 1, 'bar-shelf');
    // the Coke: always on a table
    const T0 = this.tables[2];
    this.cokePos = V(T0.x - T0.s * 0.15, 0.78, T0.z + 0.15);
    this.group.add(cokeBottle(this.cokePos));
    this.item('coke', 'A bottle of Coke', V(this.cokePos.x, 0.9, this.cokePos.z), 0.14, 'An ice-cold bottle of Coke, half drunk. Lots of people had some at dinner.');
    this.spot('dining', T0.x - T0.s * 0.2, T0.z - 0.85, 0.3);     // (you: by the Coke)
    this.spot('conductor', 0.6, bz - 0.7, Math.PI);
    this.playerStart = { x: 0, z: T0.z - 1.1, yaw: 0 };
  }
  // a high-backed dining chair at (x, z), facing +x (s = 1) or -x (s = -1)
  chair(x, z, s, cloth){
    const B = this.B, M = this.M;
    B.box(x - 0.22, 0.44, z - 0.22, x + 0.22, 0.5, z + 0.22, cloth, 1, 'chair');
    const bx = x - s * 0.22;
    B.box(Math.min(bx, bx - s * 0.06), 0.5, z - 0.22, Math.max(bx, bx - s * 0.06), 1.25, z + 0.22, M.woodDark, 1, 'chair-back');
    for (const dx of [-0.18, 0.15]) for (const dz of [-0.18, 0.15]) B.box(x + dx, 0, z + dz, x + dx + 0.04, 0.44, z + dz + 0.04, M.woodDark, 1, 'chair-leg');
  }
  // the manor's dining room: one long table down the middle under chandeliers, a sideboard, portraits
  diningRoom(C){
    const B = this.B, M = this.M, z0 = C.z0, z1 = C.z1;
    this.sideWall(-1, z0, z1, []);
    this.sideWall(1, z0, z1, this.windows(z0 + 0.8, z1 - 0.8, 1.1, 1.1));
    this.paintings(-1, z0, z1, 3);
    const ta = z0 + 2.4, tb = z1 - 3.6;
    B.box(-0.65, 0.74, ta, 0.65, 0.78, tb, M.woodDark, 1, 'table');
    B.box(-0.62, 0.78, ta + 0.1, 0.62, 0.79, tb - 0.1, M.cloth, 1, 'runner');
    for (const z of [ta + 0.3, tb - 0.35]) for (const x of [-0.5, 0.45]) B.box(x, 0, z, x + 0.05, 0.74, z + 0.05, M.woodDark, 1, 'table-leg');
    this.wall(-0.65, ta, 0.65, tb, false);
    const zs = []; for (let z = ta + 0.7; z < tb - 0.4; z += 0.95) zs.push(z);
    for (const z of zs){
      for (const s of [-1, 1]){
        this.chair(s * 1.0, z, -s, M.velvet); this.wall(s * 1.0 - 0.25, z - 0.25, s * 1.0 + 0.25, z + 0.25, false);
        const pl = new THREE.CylinderGeometry(0.12, 0.1, 0.015, 16); pl.translate(s * 0.4, 0.8, z); B.add(pl, M.white);
      }
    }
    // candlesticks down the middle of the table
    for (const z of [ta + 2.2, (ta + tb) / 2, tb - 2.2]){ const c = new THREE.CylinderGeometry(0.03, 0.06, 0.3, 10); c.translate(0, 0.94, z); B.add(c, M.brass); const f = new THREE.SphereGeometry(0.025, 8, 6); f.scale(1, 1.6, 1); f.translate(0, 1.13, z); B.add(f, M.lamp); this.lamps.push(V(0, 1.2, z)); }
    // a big rug under the table, palms in the corners, a pair of armchairs and a round table by the windows
    B.box(-2.2, 0, ta - 1.0, 2.2, 0.012, tb + 1.0, mat('rugRed', { color: 0x6a2420, rough: 1 }), 1, 'rug');
    for (const [x, z] of [[-HW + 0.6, z0 + 0.8], [HW - 0.6, z0 + 0.8], [HW - 0.6, z1 - 0.8], [-HW + 0.6, z1 - 0.8]]){ const p = new THREE.CylinderGeometry(0.28, 0.22, 0.55, 12); p.translate(x, 0.275, z); B.add(p, mat('terracottaPot', { color: 0x9a5030, rough: 0.9 })); const l = new THREE.SphereGeometry(0.55, 10, 8); l.scale(1, 1.6, 1); l.translate(x, 1.3, z); B.add(l, M.plant); this.wall(x - 0.35, z - 0.35, x + 0.35, z + 0.35, false); }
    this.armchair(HW - 0.7, z0 + 4.2, 1); this.armchair(HW - 0.7, z0 + 6.0, 1);
    const rt = new THREE.CylinderGeometry(0.4, 0.4, 0.04, 20); rt.translate(HW - 0.8, 0.7, z0 + 5.1); B.add(rt, M.woodDark); const rl = new THREE.CylinderGeometry(0.04, 0.07, 0.7, 8); rl.translate(HW - 0.8, 0.35, z0 + 5.1); B.add(rl, M.woodDark); this.wall(HW - 1.2, z0 + 4.7, HW - 0.4, z0 + 5.5, false);
    this.tableLamp(HW - 0.8, 0.72, z0 + 5.1);
    B.box(-HW, 0, z0 + 2.0, -HW + 0.55, 0.95, z0 + 4.4, M.woodDark, 1, 'sideboard'); this.wall(-HW, z0 + 2.0, -HW + 0.55, z0 + 4.4, false);
    // a sideboard with decanters on the left wall at the far end, where the butler stands
    const sz = z1 - 3.0;
    B.box(-HW, 0, sz - 1.2, -HW + 0.55, 0.95, sz + 1.2, M.woodDark, 1, 'sideboard'); this.wall(-HW, sz - 1.2, -HW + 0.55, sz + 1.2, false);
    for (let k = 0; k < 5; k++){ const b = new THREE.CylinderGeometry(0.05, 0.07, 0.26, 10); b.translate(-HW + 0.28, 1.08, sz - 0.8 + k * 0.4); B.add(b, k % 2 ? mat('bottleGreen', { color: 0x1a4a2a, rough: 0.1 }) : mat('bottleBrown', { color: 0x5a2a0a, rough: 0.1 })); }
    // the Coke, at your place at the table
    const cz = zs[3];
    this.tables = [{ x: 0.3, z: cz, s: 1 }];
    this.cokePos = V(0.42, 0.79, cz + 0.12);
    this.group.add(cokeBottle(this.cokePos));
    this.item('coke', 'A bottle of Coke', V(this.cokePos.x, 0.9, this.cokePos.z), 0.14, 'An ice-cold bottle of Coke, half drunk. Lots of people had some at dinner.');
    this.spot('dining', 1.45, cz - 0.5, -Math.PI / 2);
    this.spot('conductor', -HW + 1.1, sz, Math.PI / 2);
    this.playerStart = { x: 1.5, z: cz - 1.4, yaw: 0 };
  }
  // the ship's dining saloon: round tables for four, in two rows
  diningSaloon(C){
    const B = this.B, M = this.M, z0 = C.z0, z1 = C.z1;
    const wins = this.windows(z0 + 0.8, z1 - 2.6, 1.1, 1.1);
    this.sideWall(-1, z0, z1, wins); this.sideWall(1, z0, z1, wins);
    this.tables = [];
    for (let z = z0 + 2.0; z < z1 - 3.4; z += 2.6){
      for (const s of [-1, 1]){
        const x = s * 1.4;
        const top = new THREE.CylinderGeometry(0.5, 0.5, 0.04, 24); top.translate(x, 0.76, z); B.add(top, M.cloth);
        const leg = new THREE.CylinderGeometry(0.05, 0.2, 0.74, 10); leg.translate(x, 0.37, z); B.add(leg, M.brass);
        this.chair(x - 0.75, z, 1, M.velvet); this.chair(x + 0.75, z, -1, M.velvet);
        this.wall(x - 1.0, z - 0.5, x + 1.0, z + 0.5, false);
        this.tableLamp(x + 0.15, 0.78, z + 0.22);
        this.tables.push({ x, z, s });
      }
    }
    // the bar at the back
    const bz = z1 - 2.2;
    B.box(-HW, 0, bz, 0.2, 1.05, bz + 0.5, M.woodDark, 1, 'bar'); B.box(-HW, 1.05, bz - 0.04, 0.24, 1.09, bz + 0.54, M.brass, 1, 'bar-top');
    this.wall(-HW, bz, 0.24, bz + 0.5, false);
    for (let k = 0; k < 9; k++){ const b = new THREE.CylinderGeometry(0.04, 0.045, 0.3, 8); b.translate(-HW + 0.2 + k * 0.16, 1.55, z1 - 0.25); B.add(b, k % 2 ? mat('bottleGreen', { color: 0x1a4a2a, rough: 0.1 }) : mat('bottleBrown', { color: 0x5a2a0a, rough: 0.1 })); }
    B.box(-HW, 1.38, z1 - 0.4, 0.2, 1.4, z1 - 0.1, M.woodDark, 1, 'bar-shelf');
    const T0 = this.tables[2];
    this.cokePos = V(T0.x - T0.s * 0.2, 0.78, T0.z - 0.15);
    this.group.add(cokeBottle(this.cokePos));
    this.item('coke', 'A bottle of Coke', V(this.cokePos.x, 0.9, this.cokePos.z), 0.14, 'An ice-cold bottle of Coke, half drunk. Lots of people had some at dinner.');
    this.spot('dining', T0.x, T0.z - 0.85, 0);
    this.spot('conductor', 0.6, bz - 0.7, Math.PI);
    this.playerStart = { x: 0, z: T0.z - 1.1, yaw: 0 };
  }
  // an armchair against the wall on side s, facing into the room
  armchair(x, z, s){
    const B = this.B, M = this.M;
    B.box(x - 0.38, 0.2, z - 0.38, x + 0.38, 0.45, z + 0.38, M.greenVelvet, 1, 'armchair');
    B.box(s > 0 ? x + 0.25 : x - 0.38, 0.45, z - 0.38, s > 0 ? x + 0.38 : x - 0.25, 1.0, z + 0.38, M.greenVelvet, 1, 'armchair-back');
    for (const dz of [-0.38, 0.3]) B.box(x - 0.3, 0.45, z + dz, x + 0.3, 0.65, z + dz + 0.08, M.greenVelvet, 1, 'armchair-arm');
    B.box(x - 0.36, 0, z - 0.36, x + 0.36, 0.2, z + 0.36, M.woodDark, 1, 'armchair-base');
    this.wall(x - 0.4, z - 0.4, x + 0.4, z + 0.4, false);
  }
  // framed paintings along a windowless wall (side s), 1 cm proud of it
  paintings(s, z0, z1, n){
    const B = this.B, M = this.M, cols = [0x3a4a2a, 0x5a3a20, 0x2a3a5a, 0x6a4a3a, 0x4a2a2a];
    const x = s * HW, d = -s;
    for (let k = 0; k < n; k++){
      const zc = z0 + (k + 0.5) * (z1 - z0) / n, w = 0.9 + (k % 2) * 0.4, h = 1.1 - (k % 2) * 0.25, yc = 1.85;
      const xa = x + d * 0.01, xb = x + d * 0.06, xc = x + d * 0.07;
      B.box(Math.min(xa, xb), yc - h / 2 - 0.08, zc - w / 2 - 0.08, Math.max(xa, xb), yc + h / 2 + 0.08, zc + w / 2 + 0.08, mat('giltFrame', { color: 0xb08a3a, rough: 0.4, metal: 0.6 }), 1, 'frame');
      B.box(Math.min(xb, xc), yc - h / 2, zc - w / 2, Math.max(xb, xc), yc + h / 2, zc + w / 2, mat('painting' + (k % 5), { color: cols[k % 5], rough: 0.9 }), 1, 'painting');
    }
  }
  // the conservatory's glass roof: white glazing bars over glass
  glassRoof(C){
    const B = this.B, M = this.M;
    const gl = new THREE.PlaneGeometry(2 * HW + 2 * T, C.z1 - C.z0); gl.rotateX(Math.PI / 2); gl.translate(0, CEIL + 0.05, (C.z0 + C.z1) / 2); B.add(gl, M.glass);
    const white = mat('whitePaint', { color: 0xece6d8, rough: 0.6 });
    for (let z = C.z0; z <= C.z1 + 0.01; z += (C.z1 - C.z0) / 8) B.box(-HW - T, CEIL - 0.08, Math.min(z, C.z1 - 0.06), HW + T, CEIL, Math.min(z + 0.06, C.z1), white, 1, 'glazing-bar');
    for (const x of [-HW, -HW / 2, 0, HW / 2, HW - 0.06]) B.box(x, CEIL - 0.12, C.z0, x + 0.06, CEIL - 0.08, C.z1, white, 1, 'glazing-bar');
  }
  lounge(C){
    const B = this.B, M = this.M, z0 = C.z0, z1 = C.z1;
    const wins = this.windows(z0 + 0.6, z1 - 0.6, 1.3, 0.7);
    // (the manor's fireplace takes the place of a window on the right)
    const fz = z0 + 8.0, fireZ = [fz - 0.6, fz + 2.2];
    this.sideWall(-1, z0, z1, this.look === 'manor' ? [] : wins); this.sideWall(1, z0, z1, this.look === 'manor' ? wins.filter((w) => w.z1 < fireZ[0] || w.z0 > fireZ[1]) : wins);
    if (this.look === 'manor'){
      this.fireplace(fz);
      // portraits over the piano and beside the bookcase, a sofa facing the fire
      this.paintings(-1, z0 + 3.6, z0 + 7.4, 1); this.paintings(-1, z0 + 9.6, z1 - 0.6, 2);
      const sx = HW - 2.3, sa = fz - 0.3, sb = fz + 2.1;
      B.box(sx - 0.4, 0.2, sa, sx + 0.4, 0.45, sb, M.velvet, 1, 'sofa');
      B.box(sx - 0.4, 0.45, sa, sx - 0.22, 0.95, sb, M.velvet, 1, 'sofa-back');
      for (const z of [sa, sb - 0.16]) B.box(sx - 0.4, 0.45, z, sx + 0.4, 0.68, z + 0.16, M.velvet, 1, 'sofa-arm');
      B.box(sx - 0.38, 0, sa + 0.02, sx + 0.38, 0.2, sb - 0.02, M.woodDark, 1, 'sofa-base');
      this.wall(sx - 0.42, sa, sx + 0.42, sb, false);
      B.box(sx - 0.6, 0, sa - 1.0, HW - 0.7, 0.012, sb + 1.0, mat('rugBlue', { color: 0x2a3456, rough: 1 }), 1, 'rug');
      this.armchair(HW - 1.4, sa - 0.6, -1); this.armchair(HW - 1.4, sb + 0.6, -1);
      // a writing desk and a sofa against the left wall's far end
      B.box(-HW, 0.74, z1 - 4.2, -HW + 0.8, 0.79, z1 - 2.6, M.woodDark, 1, 'desk'); for (const z of [z1 - 4.15, z1 - 2.7]) B.box(-HW + 0.7, 0, z, -HW + 0.76, 0.74, z + 0.06, M.woodDark, 1, 'desk-leg'); this.wall(-HW, z1 - 4.2, -HW + 0.8, z1 - 2.6, false);
      this.tableLamp(-HW + 0.3, 0.79, z1 - 3.0);
    }
    if (this.look === 'ship') this.telescopeStand(z0 + 9.0);
    // a rug in the middle (1 cm above the carpet)
    B.box(-0.9, 0, z0 + 4.5, 0.9, 0.012, z0 + 9, mat('rug', { color: 0x7a3a1a, rough: 1 }), 1, 'rug');
    // armchairs by the windows
    for (const [s, z] of [[-1, z0 + 2.2], [1, z0 + 2.2], [-1, z0 + 10.6], [1, z0 + 10.6], [1, z0 + 12.4]]){
      const x = s * (HW - 0.45);
      B.box(x - 0.38, 0.2, z - 0.38, x + 0.38, 0.45, z + 0.38, M.greenVelvet, 1, 'armchair');
      B.box(s > 0 ? x + 0.25 : x - 0.38, 0.45, z - 0.38, s > 0 ? x + 0.38 : x - 0.25, 1.0, z + 0.38, M.greenVelvet, 1, 'armchair-back');
      for (const dz of [-0.38, 0.3]) B.box(x - 0.3, 0.45, z + dz, x + 0.3, 0.65, z + dz + 0.08, M.greenVelvet, 1, 'armchair-arm');
      B.box(x - 0.36, 0, z - 0.36, x + 0.36, 0.2, z + 0.36, M.woodDark, 1, 'armchair-base');
      this.wall(x - 0.4, z - 0.4, x + 0.4, z + 0.4, false);
    }
    // the card table (where two people play cards)
    const tz = z0 + 6.4;
    const top = new THREE.CylinderGeometry(0.42, 0.42, 0.04, 20); top.translate(0.75, 0.74, tz); B.add(top, M.greenVelvet);
    const leg = new THREE.CylinderGeometry(0.05, 0.08, 0.74, 8); leg.translate(0.75, 0.37, tz); B.add(leg, M.woodDark);
    this.wall(0.33, tz - 0.42, 1.17, tz + 0.42, false);
    for (let k = 0; k < 5; k++) B.box(0.6 + k * 0.06, 0.765, tz - 0.1 + (k % 2) * 0.08, 0.66 + k * 0.06, 0.768, tz - 0.02 + (k % 2) * 0.08, M.white, 1, 'card');
    // the piano, with a candlestick on top
    const pz = z0 + 4.2;
    B.box(-HW, 0, pz, -HW + 0.6, 1.3, pz + 1.5, M.black, 1, 'piano');
    B.box(-HW + 0.6, 0.7, pz + 0.05, -HW + 0.9, 0.75, pz + 1.45, M.black, 1, 'piano-keys');
    B.box(-HW + 0.6, 0.75, pz + 0.08, -HW + 0.85, 0.77, pz + 1.42, M.white, 1, 'piano-white');
    this.wall(-HW, pz, -HW + 0.9, pz + 1.5, false);
    this.candleTop = V(-HW + 0.3, 1.3, pz + 0.4);
    this.item('piano', 'The piano', V(-HW + 0.4, 1.1, pz + 0.75), 0.55, 'An upright piano. There\'s a ring in the dust on top, where a brass candlestick used to stand.', { home: 'candlestick', plain: 'An upright piano, a brass candlestick on top.' });
    // the bookcase
    const bz = z0 + 7.6;
    B.box(-HW, 0, bz, -HW + 0.35, 1.9, bz + 1.6, M.woodDark, 1, 'bookcase');
    const R = noiseRng(17);
    for (const y of [0.25, 0.75, 1.25]){ let z = bz + 0.05; while (z < bz + 1.5){ const w = 0.03 + R() * 0.05, h = 0.25 + R() * 0.15; B.box(-HW + 0.36, y, z, -HW + 0.38 + 0.0, y + h, z + w, mat('book' + Math.floor(R() * 4), { color: [0x6a2a1a, 0x1a3a5a, 0x2a4a2a, 0x8a6a2a][Math.floor(R() * 4)], rough: 0.8 }), 1, 'book'); z += w + 0.005; } }
    this.wall(-HW, bz, -HW + 0.4, bz + 1.6, true);
    this.item('bookcase', 'The bookcase', V(-HW + 0.3, 1.2, bz + 0.8), 0.6, 'Old books about birds, ships and faraway places. One shelf has a gap: a heavy book is missing, and one of the two lion bookends.', { home: 'book bookend', plain: 'Old books about birds, ships and faraway places, held up by two stone lions.' });
    // a small table with a glass on it
    const gz = z0 + 12.2;
    const st = new THREE.CylinderGeometry(0.25, 0.25, 0.03, 16); st.translate(-0.7, 0.6, gz); B.add(st, M.woodDark);
    const sl = new THREE.CylinderGeometry(0.03, 0.05, 0.6, 8); sl.translate(-0.7, 0.3, gz); B.add(sl, M.woodDark);
    this.wall(-0.95, gz - 0.25, -0.45, gz + 0.25, false);
    this.glassPos = { lounge: V(-0.7, 0.62, gz) };
    this.lamp(-HW + 0.1, 1.6, z0 + 3.2, 'bulb'); this.lamp(HW - 0.1, 1.6, z0 + 8.6, 'bulb');
    this.spot('lounge', 0.75, tz - 0.75, 0); this.spot('lounge', 0.75, tz + 0.75, Math.PI); this.spot('lounge', -HW + 1.25, pz + 0.75, -Math.PI / 2);
    this.sceneSpot('lounge', { body: { x: -0.1, z: z0 + 9.6, yaw: 0.3 }, weapon: { x: 0.45, z: z0 + 8.8 }, puddle: { x: 0.05, z: z0 + 10.9 } });
  }
  sleeper(C){
    const B = this.B, M = this.M, z0 = C.z0, z1 = C.z1;
    const CAB = 2.55, n = 7, cz0 = z0 + (C.len - CAB * n) / 2;
    const px = 0.45;          // the cabins' corridor wall
    const cw = this.look === 'train' ? M.wood : M.wall, bedW = this.look === 'manor' ? 1.45 : this.look === 'ship' ? 0.95 : 0.75;
    this.cabins = [];
    const cwins = []; for (let k = 0; k < n; k++) cwins.push({ z0: cz0 + k * CAB + 0.7, z1: cz0 + k * CAB + 1.85 });
    this.sideWall(-1, z0, z1, cwins);
    this.sideWall(1, z0, z1, this.windows(z0 + 0.6, z1 - 0.6, 1.0, 0.8));
    // the ends of the cabin block
    B.box(-HW, 0, z0, px + 0.1, CEIL, cz0, cw, 1.2, 'cabin-end'); this.wall(-HW, z0, px + 0.1, cz0);
    B.box(-HW, 0, cz0 + n * CAB, px + 0.1, CEIL, z1, cw, 1.2, 'cabin-end'); this.wall(-HW, cz0 + n * CAB, px + 0.1, z1);
    for (let k = 0; k < n; k++){
      const a = cz0 + k * CAB, b = a + CAB, dz0 = a + 0.25, dz1 = a + 0.95;
      // corridor wall with a doorway
      B.box(px, 0, a, px + 0.1, CEIL, dz0, cw, 1.2, 'cabin-wall');
      B.box(px, 0, dz1, px + 0.1, CEIL, b, cw, 1.2, 'cabin-wall');
      B.box(px, DOOR_H, dz0, px + 0.1, CEIL, dz1, cw, 1.2, 'cabin-wall');
      this.wall(px, a, px + 0.1, dz0); this.wall(px, dz1, px + 0.1, b);
      // the sliding door, slid open (along the wall, 2 cm out into the corridor)
      B.box(px + 0.12, 0.02, dz1 + 0.02, px + 0.16, DOOR_H - 0.02, dz1 + 0.68, M.woodDark, 1, 'cabin-door');
      this.wall(px + 0.1, dz1, px + 0.18, dz1 + 0.7);
      // walls between cabins
      if (k > 0){ B.box(-HW, 0, a - 0.04, px, CEIL, a + 0.04, cw, 1.2, 'cabin-split'); this.wall(-HW, a - 0.04, px, a + 0.04); }
      // bed along the outer wall, under the window
      B.box(-HW, 0, a + 0.12, -HW + bedW, 0.45, b - 0.12, M.woodDark, 1, 'bed');
      B.box(-HW + 0.02, 0.45, a + 0.16, -HW + bedW - 0.02, 0.6, b - 0.16, M.bedding, 1, 'mattress');
      B.box(-HW + 0.01, 0.6, a + 0.7, -HW + bedW - 0.01, 0.63, b - 0.17, M.blanket, 1, 'blanket');
      B.box(-HW + 0.1, 0.6, a + 0.2, -HW + bedW - 0.1, 0.72, a + 0.6, M.bedding, 1, 'pillow');
      if (this.look === 'manor') for (const z of [a + 0.12, b - 0.2]) B.box(-HW + bedW - 0.08, 0, z, -HW + bedW, 1.9, z + 0.08, M.woodDark, 1, 'bedpost');
      this.wall(-HW, a + 0.12, -HW + bedW, b - 0.12, false);
      // a suitcase
      B.box(-0.2, 0, b - 0.62, 0.3, 0.55, b - 0.42, k % 2 ? M.leather : mat('suitcaseBlue', { color: 0x2a3a5a, rough: 0.6 }), 1, 'suitcase');
      this.wall(-0.2, b - 0.62, 0.3, b - 0.42, false);
      this.lamp(-0.4, CEIL, a + CAB / 2);
      // the cabin number over the door, on the corridor side
      this.sign(titleCase(this.L.bedroom) + ' ' + (k + 1), px + 0.12, DOOR_H + 0.18, (dz0 + dz1) / 2, Math.PI / 2, 0.6, 0.18);
      this.cabins.push({ z0: a, z1: b, door: (dz0 + dz1) / 2 });
      this.spot('cabin' + (k + 1), -0.3, a + 1.4, Math.PI / 2 + 0.3);
    }
    // the fire extinguisher's bracket in the corridor (the manor: the linen cupboard and its doorstop)
    const Ib = this.L.items.bracket;
    if (this.look === 'manor'){
      B.box(HW - 0.45, 0, z0 + 0.8, HW, 2.1, z0 + 1.7, M.woodDark, 1, 'cupboard'); this.wall(HW - 0.45, z0 + 0.8, HW, z0 + 1.7, true);
      B.box(HW - 0.47, 1.0, z0 + 1.2, HW - 0.45, 1.04, z0 + 1.3, M.brass, 1, 'handle');
      this.item('bracket', Ib[0], V(HW - 0.4, 1.1, z0 + 1.25), 0.45, Ib[1], { home: this.L.weapons.find((w) => w.home === 'sleeper').id, plain: Ib[2] });
    } else {
      B.box(HW - 0.04, 0.6, z0 + 1.05, HW - 0.01, 1.2, z0 + 1.35, M.steel, 1, 'bracket');
      this.item('bracket', Ib[0], V(HW - 0.1, 0.9, z0 + 1.2), 0.3, Ib[1], { home: 'extinguisher', plain: Ib[2] });
    }
    this.sceneSpot('sleeper', { body: { x: 0.95, z: z0 + 10.5, yaw: 0 }, weapon: { x: 1.15, z: z0 + 9.2 }, puddle: { x: 0.95, z: z0 + 11.6 } });
  }
  observation(C){
    const B = this.B, M = this.M, z0 = C.z0, z1 = C.z1;
    const wins = this.windows(z0 + 0.6, z1 - 0.6, 1.6, 0.35);
    const yb = this.look === 'manor' ? CEIL - 0.2 : 2.2;
    // (the conservatory is white-painted glazing on a low brick wall, not wallpaper)
    const papered = [M.wall, M.dado];
    if (this.look === 'manor'){ M.wall = mat('whitePaint', { color: 0xece6d8, rough: 0.6 }); M.dado = mat('brickBed', { color: 0x8a4a34, rough: 0.95 }); }
    this.sideWall(-1, z0, z1, wins, 0.6, yb, { big: true }); this.sideWall(1, z0, z1, wins, 0.6, yb, { big: true });
    [M.wall, M.dado] = papered;
    // benches down the middle, facing out
    for (const z of [z0 + 2.5, z0 + 6.5]){
      if (this.look === 'manor'){
        B.box(-0.4, 0, z, 0.4, 0.55, z + 2.6, mat('brickBed', { color: 0x8a4a34, rough: 0.95 }), 1, 'plant-bed');
        for (let k = 0; k < 4; k++){ const l = new THREE.SphereGeometry(0.32, 10, 8); l.scale(1, 1.3, 1); l.translate((k % 2 ? 0.12 : -0.12), 0.85, z + 0.35 + k * 0.63); B.add(l, M.plant); }
        this.wall(-0.42, z, 0.42, z + 2.6, false); continue;
      }
      B.box(-0.3, 0, z, 0.3, 0.42, z + 2.6, M.woodDark, 1, 'bench');
      B.box(-0.34, 0.42, z, 0.34, 0.5, z + 2.6, M.velvet, 1, 'bench-seat');
      B.box(-0.05, 0.5, z, 0.05, 1.0, z + 2.6, M.velvet, 1, 'bench-back');
      this.wall(-0.35, z, 0.35, z + 2.6, false);
    }
    // plants in brass pots, an umbrella stand
    for (const z of [z0 + 1.2, z1 - 1.6]){ const p = new THREE.CylinderGeometry(0.2, 0.16, 0.4, 12); p.translate(HW - 0.3, 0.2, z); B.add(p, M.brass); const l = new THREE.SphereGeometry(0.35, 10, 8); l.scale(1, 1.4, 1); l.translate(HW - 0.3, 0.85, z); B.add(l, M.plant); this.wall(HW - 0.55, z - 0.25, HW, z + 0.25, false); }
    const uz = z1 - 0.8, Io = this.L.items.observ;
    if (this.look === 'ship'){
      // a brass hook for the lantern by the deck door, and life rings on the walls
      B.box(-HW + 0.01, 1.5, uz - 0.03, -HW + 0.12, 1.53, uz + 0.03, M.brass, 1, 'hook');
      for (const [x, z] of [[-HW, z0 + 4.4], [HW, z0 + 8.5]]){ const ring = new THREE.TorusGeometry(0.28, 0.07, 10, 24); ring.rotateY(Math.PI / 2); ring.translate(x + (x < 0 ? 0.09 : -0.09), 1.0, z); B.add(ring, mat('lifeRing', { color: 0xe05a20, rough: 0.6 })); }
      this.item(Io[0], Io[1], V(-HW + 0.1, 1.5, uz), 0.3, Io[2], { home: Io[4], plain: Io[3] });
    } else {
      const us = new THREE.CylinderGeometry(0.14, 0.12, 0.55, 12, 1, true); us.translate(-HW + 0.25, 0.275, uz); B.add(us, M.brass);
      for (let k = 0; k < 2; k++){ const u = new THREE.CylinderGeometry(0.012, 0.012, 0.9, 6); u.translate(-HW + 0.22 + k * 0.06, 0.45, uz + (k - 0.5) * 0.06); B.add(u, M.black); }
      this.wall(-HW, uz - 0.2, -HW + 0.45, uz + 0.2, false);
      this.item(Io[0], Io[1], V(-HW + 0.25, 0.6, uz), 0.35, Io[2], { home: Io[4], plain: Io[3] });
    }
    if (this.look === 'manor') for (const z of [z0 + 3.4, z0 + 7.8]){ for (const s of [-1, 1]){ const p = new THREE.CylinderGeometry(0.22, 0.17, 0.45, 12); p.translate(s * (HW - 0.3), 0.225, z); B.add(p, mat('terracottaPot', { color: 0x9a5030, rough: 0.9 })); const l = new THREE.SphereGeometry(0.42, 10, 8); l.scale(1, 1.5, 1); l.translate(s * (HW - 0.3), 1.0, z); B.add(l, M.plant); this.wall(s * (HW - 0.3) - 0.3, z - 0.3, s * (HW - 0.3) + 0.3, z + 0.3, false); } }
    this.lamp(-HW + 0.1, 2.3, z0 + 4.5, 'bulb'); this.lamp(HW - 0.1, 2.3, z0 + 8.5, 'bulb');
    this.spot('observation', 0.8, z0 + 9.8, -Math.PI / 2 - 0.4); this.spot('observation', 0.8, z0 + 10.8, -Math.PI / 2 + 0.4); this.spot('observation', -0.8, z0 + 4, Math.PI / 2);
    this.sceneSpot('observation', { body: { x: 0.85, z: z0 + 5.2, yaw: 0 }, weapon: { x: -0.75, z: z0 + 5.8 }, puddle: { x: 0.75, z: z0 + 2.0 } });
  }
  platform(C){
    const B = this.B, M = this.M, z0 = C.z1, z1 = C.z1 + PLATFORM;
    B.box(-HW - T, -0.12, z0, HW + T, 0, z1, M.outsideFloor, 1, 'platform-floor');
    // railings
    for (const s of [-1, 1]){ B.box(s * HW - 0.03, 0.95, z0 + 0.1, s * HW + 0.03, 1.0, z1, M.rail, 1, 'rail'); this.wall(s * HW - 0.05, z0, s * HW + 0.05, z1, false); this.wall(s * (HW + 0.5) - 0.3, z0, s * (HW + 0.5) + 0.3, z1, true); }
    B.box(-HW, 0.95, z1 - 0.06, HW, 1.0, z1, M.rail, 1, 'rail'); this.wall(-HW, z1 - 0.06, HW, z1, false); this.wall(-HW - 1, z1, HW + 1, z1 + 0.5, true);
    for (let k = 0; k <= 6; k++){ const x = -HW + k * (2 * HW) / 6; B.box(x - 0.02, 0, z1 - 0.05, x + 0.02, 0.95, z1 - 0.01, M.rail, 1, 'baluster'); }
    for (let k = 1; k < 4; k++) for (const s of [-1, 1]) B.box(s * HW - 0.02, 0, z0 + k * 0.6 - 0.02, s * HW + 0.02, 0.95, z0 + k * 0.6 + 0.02, M.rail, 1, 'baluster');
    // the canopy
    B.box(-HW - T, CEIL + 0.02, z0, HW + T, CEIL + 0.1, z1 - 0.4, M.canopy, 1, 'canopy');
    this.lamp(0, CEIL - 0.05, z0 + 1.0, 'bulb');
    this.spot('platform', -0.6, z0 + 1.2, Math.PI / 2); this.spot('platform', 0.6, z0 + 1.2, -Math.PI / 2); this.spot('platform', 0, z0 + 1.6, Math.PI);
    this.platformZ = [z0, z1];
  }
  // the manor's drawing-room fireplace, on the right wall (the poker hangs beside it)
  fireplace(z){
    const B = this.B, M = this.M, stone = mat('fireStone', { color: 0x8a8278, rough: 0.95 });
    B.box(HW - 0.5, 0, z, HW, 1.2, z + 1.6, stone, 1, 'fireplace');
    B.box(HW - 0.51, 0.1, z + 0.4, HW - 0.25, 0.85, z + 1.2, M.black, 1, 'firebox');
    B.box(HW - 0.62, 1.2, z - 0.06, HW, 1.27, z + 1.66, M.woodDark, 1, 'mantel');
    B.box(HW - 0.45, 1.27, z + 0.05, HW, CEIL, z + 1.55, M.wall, 1, 'chimney');
    // the glowing fire
    const fire = new THREE.SphereGeometry(0.22, 10, 8); fire.scale(1.4, 0.6, 1); fire.translate(HW - 0.38, 0.22, z + 0.8);
    B.add(fire, mat('fire', { color: 0xc84a10, emissive: 0xe84a08, emissiveIntensity: 1.1, rough: 1 }));
    // fire irons: a stand with the tongs (the poker hangs here too, unless it's gone)
    const st = new THREE.CylinderGeometry(0.012, 0.012, 0.75, 6); st.translate(HW - 0.65, 0.375, z + 1.85); B.add(st, M.iron);
    const base = new THREE.CylinderGeometry(0.1, 0.12, 0.03, 10); base.translate(HW - 0.65, 0.015, z + 1.85); B.add(base, M.iron);
    this.wall(HW - 0.62, z - 0.06, HW, z + 1.66, true); this.wall(HW - 0.78, z + 1.72, HW - 0.52, z + 1.98, false);
    this.lamps.push(V(HW - 0.7, 0.5, z + 0.8));
    const I = this.L.items.special;
    this.item(I[0], I[1], V(HW - 0.45, 0.8, z + 0.8), 0.55, I[2], { home: I[4], plain: I[3] });
  }
  // the ship's lounge: a wooden stand for the brass telescope, by the windows on the right
  telescopeStand(z){
    const B = this.B, M = this.M;
    for (const a of [0, 2.1, 4.2]){ const l = new THREE.CylinderGeometry(0.015, 0.02, 1.1, 6); l.rotateZ(0.18); l.rotateY(a); l.translate(HW - 0.4, 0.55, z); B.add(l, M.woodDark); }
    B.box(HW - 0.46, 1.08, z - 0.08, HW - 0.34, 1.12, z + 0.08, M.brass, 1, 'cradle');
    this.wall(HW - 0.65, z - 0.25, HW, z + 0.25, false);
    const I = this.L.items.special;
    this.item(I[0], I[1], V(HW - 0.4, 1.0, z), 0.35, I[2], { home: I[4], plain: I[3] });
  }
  // the manor's garage: an old motor car
  vintageCar(x, z){
    const B = this.B, paint = mat('carPaint', { color: 0x1a3a2a, rough: 0.3, metal: 0.5 });
    B.box(x - 0.75, 0.35, z, x + 0.75, 0.95, z + 3.6, paint, 1, 'car-body');
    B.box(x - 0.65, 0.95, z + 1.3, x + 0.65, 1.5, z + 2.9, paint, 1, 'car-cab');
    B.box(x - 0.6, 0.97, z + 0.3, x + 0.6, 1.0, z + 1.2, this.M.steel, 1, 'car-bonnet');
    for (const dx of [-0.78, 0.78]) for (const dz of [0.7, 2.9]){ const w = new THREE.CylinderGeometry(0.36, 0.36, 0.18, 16); w.rotateZ(Math.PI / 2); w.translate(x + dx, 0.36, z + dz); B.add(w, this.M.black); }
    for (const dx of [-0.45, 0.45]){ const l = new THREE.CylinderGeometry(0.1, 0.1, 0.08, 12); l.rotateX(Math.PI / 2); l.translate(x + dx, 0.85, z - 0.04); B.add(l, this.M.brass); }
    this.wall(x - 0.9, z - 0.1, x + 0.9, z + 3.7, false);
  }
  sceneSpot(id, s){ (this.scenes = this.scenes || {})[id] = s; }
  // where you leave a car going to the front or back (the middle of its end door)
  exit(id, dir){ const C = this.cars[id]; return { x: (C.door[0] + C.door[1]) / 2, z: dir === 'front' ? C.z0 + 0.4 : C.z1 - 0.4 }; }
  // the door handle at the end of a car (the one nearest the given z)
  doorAt(id, z){ const C = this.cars[id]; const front = Math.abs(z - C.z0) < Math.abs(z - C.z1); return { pos: V(C.door[1] - 0.12, 1.0, front ? C.z0 + 0.06 : C.z1 - 0.06), front }; }
  carAt(z){ for (const C of Object.values(this.cars)) if (z >= C.z0 - this.GAP / 2 && z <= C.z1 + this.GAP / 2) return C; return z > this.cars.observation.z1 ? { id: 'platform', name: titleCase(this.L.rooms.platform) } : null; }

  // ---------- collisions ----------
  // push a circle at p (x, z) out of the walls; tallOnly: only the tall ones (your real head in VR)
  collide(p, r = 0.22, tallOnly = false){
    for (let it = 0; it < 2; it++){
      for (const w of this.walls){
        if (tallOnly && !w.tall) continue;
        const cx = clamp(p.x, w.x0, w.x1), cz = clamp(p.z, w.z0, w.z1);
        const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        if (d2 > 1e-8){ const d = Math.sqrt(d2), k = (r - d) / d; p.x += dx * k; p.z += dz * k; }
        else {
          // inside the box: out the nearest side
          const o = [[p.x - w.x0 + r, -1, 0], [w.x1 - p.x + r, 1, 0], [p.z - w.z0 + r, 0, -1], [w.z1 - p.z + r, 0, 1]].sort((a, b) => a[0] - b[0])[0];
          p.x += o[1] * o[0]; p.z += o[2] * o[0];
        }
      }
    }
    // never outside the train
    p.x = clamp(p.x, -HW + r * 0.5, HW - r * 0.5); p.z = clamp(p.z, 0.2, this.length + PLATFORM - 0.2);
    return p;
  }

  // ---------- lights ----------
  buildLights(){
    this.hemi = new THREE.HemisphereLight(0xffe8c8, 0x302018, 0.55); this.scene.add(this.hemi);
    this.moon = new THREE.DirectionalLight(0x8aa0d0, 0.35); this.moon.position.set(-40, 60, 20); this.scene.add(this.moon);
    this.pool = [];
    for (let i = 0; i < 4; i++){ const l = new THREE.PointLight(0xffd8a0, 0, this.K.light || 9, 1.6); this.scene.add(l); this.pool.push(l); }
    this.power = 1; this.flash = 0;
  }
  // power: 1 = lights on, 0 = blackout; flicker handled by the caller
  setPower(v){
    this.power = v;
    this.M.lamp.emissiveIntensity = 1.6 * v;
    this.hemi.intensity = 0.06 + (this.look === 'manor' ? 0.85 : 0.5) * v;     // (the house's big rooms need more light)
  }
  updateLights(head, dt){
    // the four lamps nearest you get real lights
    const near = this.lamps.map((p) => [p, p.distanceToSquared(head)]).sort((a, b) => a[1] - b[1]).slice(0, 4);
    near.forEach(([p], i) => { this.pool[i].position.copy(p); this.pool[i].intensity = 3.2 * this.power; });
    // lightning
    this.flash = Math.max(0, this.flash - dt * 3);
    this.moon.intensity = 0.25 + this.flash * 4;
    if (this.sky) this.sky.material.uniforms.flash.value = this.flash;
  }

  // ---------- outside: the night rushing past ----------
  buildOutside(){
    const s = this.scene, out = this.outside = new THREE.Group(); s.add(out);
    const mid = this.length / 2;
    // sky
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 12), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { flash: { value: 0 } },
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }',
      fragmentShader: `uniform float flash; varying vec3 d;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        void main(){ vec3 v = normalize(d); float y = max(v.y, 0.0);
          vec3 c = mix(vec3(0.05, 0.06, 0.09), vec3(0.015, 0.02, 0.04), pow(y, 0.5));
          vec2 uv = v.xz / (v.y + 0.15) * 1.6; float k = n(uv) * 0.55 + n(uv * 2.7) * 0.3 + n(uv * 6.1) * 0.15;
          c = mix(c, vec3(0.09, 0.1, 0.13), smoothstep(0.35, 0.8, k));
          c += vec3(0.55, 0.6, 0.75) * flash * (0.4 + 0.6 * k);
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    this.sky.frustumCulled = false; this.sky.renderOrder = -1; this.sky.position.set(0, 0, mid); s.add(this.sky);
    const R = noiseRng(41);
    this.m4 = new THREE.Matrix4();
    // mountains far away (not at sea)
    if (this.L.outside !== 'sea'){
      const mt = mountainsTex(); mt.wrapS = THREE.RepeatWrapping; mt.repeat.set(3, 1);
      const mm = new THREE.Mesh(new THREE.CylinderGeometry(600, 600, 260, 48, 1, true), new THREE.MeshBasicMaterial({ map: mt, transparent: true, side: THREE.BackSide, fog: false, depthWrite: false }));
      mm.position.set(0, 60, mid); out.add(mm);
    }
    if (this.L.outside === 'rails'){
      // the ground, scrolling past
      const gt = groundTex(); gt.repeat.set(40, 40);
      this.ground = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), new THREE.MeshStandardMaterial({ map: gt, roughness: 1 }));
      this.ground.rotation.x = -Math.PI / 2; this.ground.position.set(0, -1.25, mid); out.add(this.ground);
      // the track: rails (still), sleepers (rushing past)
      for (const x of [-0.72, 0.72]){ const r = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.12, 1200), mat('rail', { color: 0x6a6a70, rough: 0.3, metal: 0.8 })); r.position.set(x, -1.0, mid); out.add(r); }
      const ballast = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.2, 1200), mat('ballast', { color: 0x3a3632, rough: 1 })); ballast.position.set(0, -1.18, mid); out.add(ballast);
      const SL = 260;
      this.sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(2.4, 0.1, 0.22), mat('sleeper', { color: 0x3a2a1a, rough: 1 }), SL);
      this.sleepers.frustumCulled = false; out.add(this.sleepers); this.sleeperGap = 0.65; this.sleeperN = SL;
      // trees and telegraph poles
      const tree = new THREE.ConeGeometry(2.2, 8, 7); tree.translate(0, 5, 0);
      this.trees = new THREE.InstancedMesh(tree, mat('pine', { color: 0x0e1a12, rough: 1 }), 320);
      this.trees.frustumCulled = false; out.add(this.trees);
      this.treeData = [];
      for (let i = 0; i < 320; i++){
        const side = R() < 0.5 ? -1 : 1, x = side * (9 + Math.pow(R(), 1.6) * 160), z = (R() - 0.5) * 800, sc = 0.6 + R() * 1.2;
        this.treeData.push({ x, z, sc, y: -1.25 });
      }
      this.poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.1, 0.12, 7, 6), mat('pole', { color: 0x2a2018, rough: 1 }), 24);
      this.poles.frustumCulled = false; out.add(this.poles);
    } else if (this.L.outside === 'garden'){
      // the lawn, hedges along the house, trees in the park, all still
      const lt = lawnTex(); lt.repeat.set(60, 60);
      this.ground = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1000), new THREE.MeshStandardMaterial({ map: lt, roughness: 1 }));
      this.ground.rotation.x = -Math.PI / 2; this.ground.position.set(0, -0.35, mid); out.add(this.ground);
      const hedge = mat('hedge', { color: 0x14301a, rough: 1 });
      for (const sx of [-1, 1]){ const h = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.3, this.length - 4), hedge); h.position.set(sx * (HW + 3.2), 0.3, mid); out.add(h); }
      const tree = new THREE.SphereGeometry(4, 10, 8); tree.scale(1, 1.3, 1); tree.translate(0, 6, 0);
      const trees = new THREE.InstancedMesh(tree, mat('oak', { color: 0x0e1c10, rough: 1 }), 140);
      const q = new THREE.Quaternion(), sc = V();
      for (let i = 0; i < 140; i++){ const side = R() < 0.5 ? -1 : 1, x = side * (16 + Math.pow(R(), 1.4) * 180), z = mid + (R() - 0.5) * 500; sc.setScalar(0.7 + R() * 0.9); this.m4.compose(V(x, -0.35, z), q, sc); trees.setMatrixAt(i, this.m4); }
      trees.frustumCulled = false; out.add(trees);
      // a gravel path along each side, and the floodwater glinting beyond the garden
      const water = new THREE.Mesh(new THREE.PlaneGeometry(1000, 300), mat('flood', { color: 0x1a2430, rough: 0.15, metal: 0.3 }));
      water.rotation.x = -Math.PI / 2; water.position.set(0, -0.33, mid - 260); out.add(water);
    } else {
      // the sea: waves rolling under the ship, far below the windows
      this.sea = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600, 160, 160), new THREE.ShaderMaterial({
        uniforms: { time: { value: 0 }, flash: { value: 0 }, fogColor: { value: new THREE.Color(0x0a0e16) }, fogNear: { value: 45 }, fogFar: { value: 320 } },
        vertexShader: `uniform float time; varying float vh; varying vec3 vw;
          void main(){ vec3 p = position; float h = sin(p.x * 0.05 + time * 0.9) * 1.2 + sin(p.y * 0.08 + time * 1.3) * 0.8 + sin((p.x + p.y) * 0.17 + time * 2.1) * 0.35;
            p.z += h; vh = h; vec4 w = modelMatrix * vec4(p, 1.0); vw = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: `uniform float flash; uniform vec3 fogColor; uniform float fogNear; uniform float fogFar; varying float vh; varying vec3 vw;
          void main(){ vec3 c = mix(vec3(0.02, 0.05, 0.07), vec3(0.08, 0.14, 0.16), smoothstep(-1.5, 2.0, vh));
            c += vec3(0.6, 0.65, 0.7) * smoothstep(1.7, 2.3, vh) * 0.5;
            c += vec3(0.4, 0.45, 0.55) * flash * 0.6;
            float d = length(vw - cameraPosition); c = mix(c, fogColor, smoothstep(fogNear, fogFar, d));
            gl_FragColor = vec4(c, 1.0);
            #include <colorspace_fragment>
          }`,
      }));
      this.sea.rotation.x = -Math.PI / 2; this.sea.position.set(0, -5, mid); this.sea.frustumCulled = false; out.add(this.sea);
      // the ship's white hull going down to the water, either side
      const hull = mat('hull', { color: 0xe8e4dc, rough: 0.6 });
      for (const sx of [-1, 1]){ const h = new THREE.Mesh(new THREE.BoxGeometry(0.2, 5.5, this.length + 6), hull); h.position.set(sx * (HW + T + 0.12), -2.8, mid); out.add(h); }
    }
    // rain: streaks falling (and blown back) round the train
    const N = 900, pos = new Float32Array(N * 6);
    this.rainData = new Float32Array(N * 3);
    for (let i = 0; i < N; i++){ this.rainData[i * 3] = (R() - 0.5) * 30; this.rainData[i * 3 + 1] = R() * 14 - 2; this.rainData[i * 3 + 2] = R() * 130 - 10; }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0x8a9ab8, transparent: true, opacity: 0.45 }));
    this.rain.frustumCulled = false; out.add(this.rain);
    this.scroll = 0; this.time = 0;
    this.updateOutside(0);
  }
  updateOutside(dt){
    this.time += dt;
    const mid = this.length / 2, M = this.m4, wrap = (z, span) => ((z % span) + span) % span - span / 2;
    if (this.L.outside === 'rails'){
      this.scroll += dt * SPEED;
      this.ground.material.map.offset.y = -(this.scroll / 1200) * 40;
      for (let i = 0; i < this.sleeperN; i++){ M.makeTranslation(0, -1.08, mid + wrap(i * this.sleeperGap + this.scroll, this.sleeperN * this.sleeperGap)); this.sleepers.setMatrixAt(i, M); }
      this.sleepers.instanceMatrix.needsUpdate = true;
      const q = new THREE.Quaternion(), sc = V();
      this.treeData.forEach((t, i) => { sc.setScalar(t.sc); M.compose(V(t.x, t.y, mid + wrap(t.z + this.scroll, 800)), q, sc); this.trees.setMatrixAt(i, M); });
      this.trees.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < 24; i++){ M.makeTranslation(-4.2, 2.3, mid + wrap(i * 45 + this.scroll, 24 * 45)); this.poles.setMatrixAt(i, M); }
      this.poles.instanceMatrix.needsUpdate = true;
    }
    if (this.sea){ this.sea.material.uniforms.time.value = this.time; this.sea.material.uniforms.flash.value = this.flash || 0; }
    const p = this.rain.geometry.attributes.position.array, D = this.rainData;
    for (let i = 0; i < D.length / 3; i++){
      D[i * 3 + 1] -= dt * 11; D[i * 3 + 2] += dt * (this.L.outside === 'rails' ? 9 : 3);
      if (D[i * 3 + 1] < -1.2){ D[i * 3 + 1] += 14; }
      if (D[i * 3 + 2] > 120) D[i * 3 + 2] -= 130;
      let x = D[i * 3]; if (Math.abs(x) < 1.6 && D[i * 3 + 2] < this.length) x = Math.sign(x || 1) * (1.6 + Math.abs(x));   // (not inside the train)
      p[i * 6] = x; p[i * 6 + 1] = D[i * 3 + 1]; p[i * 6 + 2] = D[i * 3 + 2];
      p[i * 6 + 3] = x; p[i * 6 + 4] = D[i * 3 + 1] + 0.45; p[i * 6 + 5] = D[i * 3 + 2] - 0.35;
    }
    this.rain.geometry.attributes.position.needsUpdate = true;
    // rain running down the windows
    this.M.glass.map.offset.y += dt * 0.08;
  }
}
// the Coke: a glass contour bottle, half drunk, with its red label
export function cokeBottle(pos){
  const G = new THREE.Group();
  const prof = [[0, 0], [0.028, 0], [0.03, 0.008], [0.029, 0.045], [0.025, 0.07], [0.029, 0.1], [0.03, 0.118], [0.026, 0.142], [0.016, 0.172], [0.0125, 0.188], [0.0142, 0.193], [0.0142, 0.2], [0, 0.2]].map(([r, y]) => new THREE.Vector2(r, y));
  const glass = new THREE.Mesh(new THREE.LatheGeometry(prof, 28), new THREE.MeshStandardMaterial({ color: 0xa8d0b8, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.4, depthWrite: false }));
  const lprof = prof.filter((v) => v.y <= 0.105).map((v) => new THREE.Vector2(v.x * 0.9, v.y + 0.002)); lprof.push(new THREE.Vector2(0, 0.105));
  const cola = new THREE.Mesh(new THREE.LatheGeometry(lprof, 24), new THREE.MeshStandardMaterial({ color: 0x2a0c04, roughness: 0.15 }));
  // the label: red, with the name in white
  const t = textCanvas(512, 128), g = t.ctx;
  g.fillStyle = '#d0141c'; g.fillRect(0, 0, 512, 128); g.fillStyle = '#ffffff'; g.font = 'italic bold 72px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const x of [128, 384]) g.fillText('Coca-Cola', x, 66);
  t.tex.needsUpdate = true;
  const label = new THREE.Mesh(new THREE.CylinderGeometry(0.0302, 0.0302, 0.032, 28, 1, true), new THREE.MeshStandardMaterial({ map: t.tex, roughness: 0.5 }));
  label.position.y = 0.083;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0155, 0.0155, 0.009, 16), mat('cokeCap', { color: 0xc81a1a, rough: 0.4, metal: 0.6 }));
  cap.position.y = 0.2045;
  cola.renderOrder = 1; glass.renderOrder = 2;
  // (made for each building: freed with it)
  for (const m of [glass.material, cola.material, label.material]) m.userData.own = true;
  G.add(cola, label, cap, glass);
  G.position.copy(pos); G.position.y += 0.001;
  return G;
}
// a small canvas label (used for the evidence tents)
export function labelTexture(text){
  const t = textCanvas(128, 128), g = t.ctx;
  g.fillStyle = '#f4c430'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#1a1a1a'; g.font = 'bold 84px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 64, 68);
  t.tex.needsUpdate = true; return t.tex;
}
