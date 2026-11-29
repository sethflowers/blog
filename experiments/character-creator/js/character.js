// The character, for the designer and for any other game.
//
//   import { createCharacter, savedCharacters } from './character.js';
//   const people = savedCharacters();                  // [{ id, name, spec, code, thumb }] made in the designer
//   const c = await createCharacter(people[0].spec);   // or a code: await createCharacter('CC2-...') or a seed: 1234
//   scene.add(c.root);  ...  c.update(dt);              // breathing, blinking, glancing
//   c.bones.head, c.bones['upperarm01.L'] ...           // a THREE.Bone for each of MakeHuman's 163 bones
//   await c.set(otherSpec);                              // reshape / re-dress (only what changed is rebuilt)
//   c.gesture('agree') / c.gesture('headShake');        // a nod or a shake of the head (played by update)
//   c.dispose();
//
//   createCharacter(spec, { quality: 'game' })           // lighter, for several people at once (looks.js)
//   const { spec: tall } = await fitHeight(spec, 1.85);  // the same person, exactly 1.85 m tall
//
// It needs three.js as 'three' in the page's import map; everything else is in this folder and
// ../data (copy both folders into another game, and add their files to its service worker).
import * as THREE from 'three';
import { loadHumanData, Human, bodyHeight } from './mh.js';
import { Looks } from './looks.js';
import { initControls, upgrade, shapeOf, partsOf, fromCode, clone, defaults, CONTROL, unquant, STEPS } from './spec.js';

export const SAVE_KEY = 'character-creator-v1';
let ready = null;
export function loadCharacterData(progress){
  if (!ready) ready = loadHumanData(progress).then((data) => { initControls(data.manifest, data.parts); return data; });
  return ready;
}
// the characters saved in the designer (on this device: every game on this site can read them)
export function savedCharacters(){
  try { const s = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}'); return Array.isArray(s.characters) ? s.characters : []; } catch (e) { return []; }
}

export class Character {
  constructor(data, opts = {}){
    this.data = data;
    this.human = new Human(data);
    this.looks = new Looks(opts.quality);
    this.root = this.human.root;
    this.root.visible = false;   // (until the first build: its skeleton isn't attached before then)
    this.bones = this.human.boneByName;
    this.spec = null;
    this.t = Math.random() * 100;
    this.look = new THREE.Vector2();
    this.lookTarget = null;    // a world point to look at (the camera, say), or null
  }
  async set(specIn){
    const spec = upgrade(specIn);
    const prev = this.spec;
    const shape = shapeOf(spec), parts = partsOf(spec);
    const shapeKey = JSON.stringify(shape), partsKey = parts.join(',');
    let changed = false;
    if (!prev || partsKey !== this.partsKey){ await this.human.setParts(parts); this.partsKey = partsKey; changed = true; }
    if (!prev || shapeKey !== this.shapeKey){ this.human.setShape(shape); this.shapeKey = shapeKey; changed = true; }
    this.human.headScale = shape.headScale;
    this.spec = spec;
    const lookKey = JSON.stringify([spec.style, spec.skin, spec.eyes, spec.brows.color, spec.hair.color, spec.beard && spec.beard.color, spec.outfit, partsKey, spec.macro.gender, spec.macro.age, spec.macro.african, spec.macro.asian, spec.macro.caucasian]);
    if (changed || lookKey !== this.lookKey){ await this.looks.apply(this.human, spec, this.data.manifest); this.lookKey = lookKey; }
    this.human.relax();
    this.root.visible = true;
    return this;
  }
  // how tall they stand (metres, to the top of the head)
  height(){
    const p = this.human.pos, rv = this.data.base.bodyRV; let top = -Infinity;
    for (let i = 0; i < rv.length; i++){ const y = p[rv[i] * 3 + 1]; if (y > top) top = y; }
    return (top - this.human.footY) * (1 + (this.human.headScale - 1) * 0.12);
  }
  headPosition(target = new THREE.Vector3()){ return this.bones.head.getWorldPosition(target); }
  update(dt){
    if (!this.spec) return;   // (still being made)
    this.t += dt;
    // glance: towards the look target, with little saccades
    let lx = 0, ly = 0;
    if (this.lookTarget){
      const head = this.headPosition(new THREE.Vector3());
      const d = this.lookTarget.clone().sub(head);
      const inv = new THREE.Quaternion(); this.root.getWorldQuaternion(inv); inv.invert(); d.applyQuaternion(inv);
      lx = Math.atan2(d.x, d.z); ly = Math.atan2(d.y, Math.hypot(d.x, d.z));
      lx = Math.max(-0.9, Math.min(0.9, lx)); ly = Math.max(-0.5, Math.min(0.5, ly));
    }
    this.sacT = (this.sacT || 0) - dt;
    if (this.sacT <= 0){ this.sacT = 0.6 + Math.random() * 2.5; this.sac = [(Math.random() - 0.5) * 0.14, (Math.random() - 0.5) * 0.08]; }
    const k = 1 - Math.exp(-dt * 12);
    this.look.x += (lx + (this.sac ? this.sac[0] : 0) - this.look.x) * k;
    this.look.y += (ly + (this.sac ? this.sac[1] : 0) - this.look.y) * k;
    this.human.idle(this.t, dt, this.look);
    this.playGesture(dt);
  }
  // a nod ('agree') or a shake of the head ('headShake'): laid on top of the idle pose (which update
  // sets afresh from the rest pose every frame), on the neck and the head
  gesture(name){ if (name === 'agree' || name === 'headShake') this.gest = { name, t: 0 }; }
  playGesture(dt){
    const g = this.gest; if (!g) return;
    g.t += dt;
    const dur = g.name === 'agree' ? 1.1 : 1.3;
    if (g.t >= dur){ this.gest = null; return; }
    const env = Math.sin(Math.PI * g.t / dur);              // in and out smoothly
    const B = this.bones, e = new THREE.Euler(), q = new THREE.Quaternion();
    const turn = (b, x, y) => { if (b){ q.setFromEuler(e.set(x, y, 0)); b.quaternion.multiply(q); } };
    if (g.name === 'agree'){ const a = Math.sin(g.t * Math.PI * 2 / 0.55) * 0.22 * env; turn(B.neck01, a * 0.35, 0); turn(B.head, a, 0); }
    else { const a = Math.sin(g.t * Math.PI * 2 / 0.45) * 0.38 * env; turn(B.neck01, 0, a * 0.35); turn(B.head, 0, a); }
  }
  dispose(){ this.human.dispose(); this.looks.dispose(); }
}

// spec: a spec object, a character code ('CC2-...'), a seed number, or nothing (the default person)
export async function createCharacter(spec, opts = {}){
  const data = await loadCharacterData(opts.progress);
  const c = new Character(data, opts);
  let s = spec;
  if (typeof s === 'string' || typeof s === 'number') s = fromCode(String(s));
  await c.set(s ? clone(s) : defaults());
  return c;
}

// The same person, made exactly so tall (metres, to the top of the head): their height slider is set to
// the step that comes closest (the slider has 200 steps, a few millimetres each). Nothing is built.
// Returns { spec, height }.
export async function fitHeight(specIn, metres){
  const data = await loadCharacterData();
  const spec = upgrade(specIn), c = CONTROL['macro.height'];
  const at = (q) => { spec.macro.height = unquant(c, q); return bodyHeight(data, shapeOf(spec)); };
  let lo = 0, hi = STEPS;
  while (hi - lo > 1){ const mid = (lo + hi) >> 1; if (at(mid) < metres) lo = mid; else hi = mid; }
  const hl = at(lo), hh = at(hi), q = Math.abs(hl - metres) <= Math.abs(hh - metres) ? lo : hi;
  const height = at(q);
  return { spec: upgrade(spec), height };
}
// how tall a spec's person stands (metres), without building them
export async function specHeight(specIn){
  const data = await loadCharacterData();
  return bodyHeight(data, shapeOf(upgrade(specIn)));
}
