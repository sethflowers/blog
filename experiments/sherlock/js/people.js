// The people: made by the Character Creator (/experiments/character-creator/, its "game" quality:
// lighter skins and materials, for eight people at once on a headset). wardrobe.js says what each one
// looks like; this puts them on the train (or in the house, or on the ship).
//
// Each Person holds a creator Character: holder (where they stand and which way they face) > tilt (lying
// down) > the character's root (which the creator keeps with its feet on the floor: never moved here).
// They breathe, blink and look at you (the creator's update), nod and shake their heads (its gestures),
// wear their profession's hat (on the head bone), and can have a photo head (cast.js) instead of their
// own: the creator's head is shrunk to nothing on the head bone and the photo head rides there instead.
// The victim lies on the floor, face up, still (no more updates).
import * as THREE from 'three';
import { createCharacter, loadCharacterData } from '/experiments/character-creator/js/character.js';
import { V, angleDiff, mat } from './util.js';
import { recolour } from './wardrobe.js';

// the creator's data (shapes, skeleton, the list of parts): loaded once
export const loadPeopleData = (progress) => loadCharacterData(progress);

// ---------- hats ----------
const hatGeo = new Map();
function hatShape(kind){
  if (hatGeo.has(kind)) return hatGeo.get(kind);
  const parts = [];
  const lathe = (pts, col, seg = 20) => { const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg); parts.push([g, col]); };
  const W = 0xf6f4ee;
  switch (kind){
    case 'toque': lathe([[0, 0], [0.105, 0], [0.11, 0.04], [0.1, 0.08], [0.13, 0.16], [0.14, 0.22], [0.11, 0.26], [0, 0.27]], W); break;
    case 'baker': lathe([[0, 0], [0.105, 0], [0.11, 0.05], [0.12, 0.08], [0.1, 0.1], [0, 0.1]], W); break;
    case 'cap': lathe([[0, 0], [0.105, 0], [0.11, 0.03], [0.1, 0.07], [0, 0.09]], 0x2a3a5a); { const b = new THREE.CylinderGeometry(0.09, 0.09, 0.012, 16, 1, false, -Math.PI / 2, Math.PI); b.scale(1, 1, 0.8); b.translate(0, 0.005, 0.06); parts.push([b, 0x2a3a5a]); } break;
    case 'conductor': lathe([[0, 0], [0.105, 0], [0.105, 0.035], [0.12, 0.08], [0.1, 0.09], [0, 0.09]], 0x1a2440); { const b = new THREE.CylinderGeometry(0.09, 0.09, 0.012, 16, 1, false, -Math.PI / 2, Math.PI); b.scale(1, 1, 0.8); b.translate(0, 0.005, 0.07); parts.push([b, 0x101010]); const band = new THREE.CylinderGeometry(0.107, 0.107, 0.02, 20, 1, true); band.translate(0, 0.025, 0); parts.push([band, 0xc8a050]); } break;
    case 'captain': lathe([[0, 0], [0.105, 0], [0.105, 0.035], [0.125, 0.085], [0.1, 0.095], [0, 0.095]], 0xf4f2ee); { const b = new THREE.CylinderGeometry(0.09, 0.09, 0.012, 16, 1, false, -Math.PI / 2, Math.PI); b.scale(1, 1, 0.8); b.translate(0, 0.005, 0.07); parts.push([b, 0x101010]); const band = new THREE.CylinderGeometry(0.107, 0.107, 0.025, 20, 1, true); band.translate(0, 0.025, 0); parts.push([band, 0x1a2440]); } break;
    case 'straw': lathe([[0, 0.12], [0.1, 0.12], [0.11, 0.02], [0.24, 0.0], [0.24, -0.01], [0.105, 0.0], [0, 0.0]], 0xd8c080); break;
    case 'bucket': lathe([[0, 0.11], [0.1, 0.11], [0.11, 0.01], [0.17, -0.04], [0.165, -0.05], [0.105, 0.0], [0, 0.0]], 0xe0b020); break;
    case 'beret': { const g = new THREE.SphereGeometry(0.13, 18, 10); g.scale(1, 0.32, 1); g.translate(0.02, 0.03, -0.01); parts.push([g, 0x8a1a1a]); } break;
    case 'veil': lathe([[0, 0.1], [0.1, 0.1], [0.11, 0.0], [0.2, -0.01], [0.105, 0.005], [0, 0.0]], 0xf0f0e8); { const v = new THREE.CylinderGeometry(0.19, 0.19, 0.18, 18, 1, true); v.translate(0, -0.1, 0); parts.push([v, 0x202020, true]); } break;
    default: return null;
  }
  const out = parts.map(([g, col, see]) => { g.userData.keep = true; return new THREE.Mesh(g, see ? mat('veilNet', { color: col, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }) : mat('hat' + col.toString(16), { color: col, rough: 0.8 })); });
  hatGeo.set(kind, out); return out;
}

// ---------- a person ----------
const SHRINK = 0.01;      // a photo person's own head, shrunk to nothing on its bone
export class Person {
  // o: { spec (a creator spec), p (the mystery's person, for recolouring), hat, photoHead (() => a unit head) }
  static async create(o){
    const c = await createCharacter(o.spec, { quality: 'game' });
    return new Person(c, o);
  }
  constructor(c, o){
    this.c = c; this.o = o;
    this.holder = new THREE.Group();          // position and turn (yaw)
    this.tilt = new THREE.Group(); this.holder.add(this.tilt);
    this.tilt.add(c.root);
    if (o.p && (o.p.coat || o.p.coatHex) && !o.keepColours) recolour(c, o.p);
    c.root.traverse((m) => { if (m.isMesh){ m.castShadow = false; m.frustumCulled = false; } });
    this.headBone = c.bones.head;
    this.height = c.height();
    this.yaw = 0; this.wantYaw = null; this.lying = false;
    c.update(0); this.holder.updateMatrixWorld(true);
    // an anchor on the head bone for the hat and the photo head (it undoes the photo person's shrink)
    this.anchor = new THREE.Group(); this.headBone.add(this.anchor);
    if (o.photoHead) this.setPhotoHead(o.photoHead);
    if (o.hat) this.addHat(o.hat);
  }
  // the top of the head and the middle of it, in the person's own space (standing, unturned)
  headTop(){ const h = this.c.headPosition(V()); this.holder.worldToLocal(h); return { x: h.x, y: this.height, z: h.z, base: h.y }; }
  // put something on the head, given where it goes (the person's own space), keeping it there as the head moves
  onHead(obj, x, y, z){
    this.holder.updateMatrixWorld(true);
    obj.position.set(x, y, z); this.holder.add(obj); obj.updateMatrixWorld(true);
    this.anchor.attach(obj);
  }
  addHat(kind){
    const shape = hatShape(kind); if (!shape) return;
    const g = new THREE.Group(); for (const m of shape) g.add(m.clone());
    const t = this.headTop(), top = this.photo ? this.photo.crown : t.y;
    // (sits down over the hair: a bit lower for the tall white ones)
    this.onHead(g, t.x, top - (kind === 'beret' ? 0.035 : kind === 'toque' || kind === 'baker' ? 0.075 : 0.06), t.z + 0.005);
    this.hat = g;
  }
  // your own person's face: the creator's head shrunk away, the photo head in its place
  setPhotoHead(make){
    const t = this.headTop(), crown = this.height - 0.005, height = 0.245, cy = crown - height / 2;
    const head = make();                       // a unit head: chin y = -1, crown y = +1
    head.scale.set(0.083, height / 2, 0.105);
    const g = new THREE.Group(); g.add(head);
    this.photo = { group: g, head, crown };
    this.onHead(g, t.x, cy, t.z + 0.01);
    this.shrinkHead();
  }
  shrinkHead(){
    if (!this.photo) return;
    this.headBone.scale.setScalar(SHRINK);
    this.anchor.scale.setScalar(1 / SHRINK);
  }
  // stand somewhere, facing yaw (0 = +z)
  place(x, z, yaw){ this.holder.position.set(x, 0, z); this.yaw = yaw; this.homeYaw = yaw; this.holder.rotation.y = yaw; this.lying = false; this.tilt.rotation.set(0, 0, 0); this.tilt.position.set(0, 0, 0); }
  // lie on the floor, face up, head towards yaw (and stop moving: no more updates)
  lie(x, z, yaw){
    this.place(x, z, yaw);
    this.lying = true;
    this.c.lookTarget = null; this.c.gest = null; this.c.update(0); this.shrinkHead();
    this.tilt.rotation.x = -Math.PI / 2;
    this.tilt.position.set(0, 0.13, this.height * 0.5);
  }
  gesture(name){ if (!this.lying && name) this.c.gesture(name); }
  // turn to look at a point (or back to how they were standing: null); their eyes follow it too
  lookAt(p){
    this.wantYaw = p ? Math.atan2(p.x - this.holder.position.x, p.z - this.holder.position.z) : null;
    if (p){ this.look = this.look || V(); this.look.set(p.x, 1.6, p.z); if (this.holder.parent) this.holder.parent.localToWorld(this.look); this.c.lookTarget = this.look; }
    else this.c.lookTarget = null;
  }
  update(dt){
    if (this.lying) return;
    const want = this.wantYaw ?? this.homeYaw ?? this.yaw;
    this.yaw += angleDiff(this.yaw, want) * (1 - Math.exp(-4 * dt));
    this.holder.rotation.y = this.yaw;
    this.c.update(dt);
    this.shrinkHead();      // (the creator's update sets the head's size back every frame)
  }
  headPos(target = V()){ return this.c.headPosition(target); }
  dispose(){
    this.holder.removeFromParent();
    if (this.photo) this.photo.head.traverse((m) => { if (m.geometry && !m.geometry.userData.keep) m.geometry.dispose(); if (m.material && m.material.userData.own){ if (m.material.map) m.material.map.dispose(); m.material.dispose(); } });
    this.c.dispose();
  }
}
void mat;
