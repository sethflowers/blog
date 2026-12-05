// Peddie: walk around the Peddie School campus and South Main Street, Hightstown, NJ. Built from
// OpenStreetMap outlines. Works three ways from the same page:
//  - VR (WebXR, e.g. a Quest's browser): left stick walks (click it to run), right stick turns; point at a
//    building and pull the trigger to read about it; X opens Places, Y the map; B or Y closes a panel.
//  - iPad: a thumb stick on the left, drag anywhere else to look, tap a building to read about it.
//  - Computer: WASD (Shift runs), drag to look, click a building; P places, M map.
import * as THREE from 'three';
import { V, clamp, damp } from './util.js';
import { setAnisotropy } from './textures.js';
import { Sky } from './sky.js';
import { buildWorld, walkable, cellAt, INDOOR, LIMITS, named, places, groundY } from './world.js';
import { inPoly, distToPoly } from './build.js';
import { TOUR } from './places.js';
import { ScreenUI, VRPanel, WristPanel } from './ui.js';
import { drawMap, MAP } from './map.js';

if (window.__loading) await window.__loading();

const $ = (id) => document.getElementById(id);
const VERSION = document.body.dataset.version || '';
const EYE = 1.6, WALK = 1.8, RUN = 5.5;
const SAVE_KEY = 'peddie-save-v1', SETTINGS_KEY = 'peddie-settings';

// ---------- renderer, scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local-floor'); renderer.xr.setFoveation(0.5);
document.body.prepend(renderer.domElement);
setAnisotropy(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 1500);
const rig = new THREE.Group(); rig.add(camera); scene.add(rig);
const sky = new Sky(scene, renderer);
sky.setShadowQuality(2048, 45);
// the year comes from the settings, read early: the world is built for it
const settings = { snap: true, time: 'afternoon', year: 1982 };
try { Object.assign(settings, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')); } catch (e) {}
const world = buildWorld(scene, { year: settings.year });
const indoorLight = new THREE.AmbientLight(0xfff4e4, 0); scene.add(indoorLight);
{ const t = document.getElementById('t-sub'); if (t) t.textContent = settings.year < 2000 ? 'Walk around the campus and South Main Street in 1982.' : 'Walk around the campus and South Main Street today.'; }
const screenUI = new ScreenUI();
const vrPanel = new VRPanel(scene);
const wrist = new WristPanel();

// ---------- state ----------
let mode = 'title';
const START = { x: -226, z: 4, yaw: -Math.PI / 2 };        // on South Main Street, looking into campus
const player = { pos: V(START.x, 0, START.z), yaw: START.yaw, pitch: -0.05, run: false };
const saveSettings = () => { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) {} };
let save = { visited: {} };
try { save = Object.assign(save, JSON.parse(localStorage.getItem(SAVE_KEY) || '{}')); } catch (e) {}
const writeSave = () => { save.pos = [+player.pos.x.toFixed(1), +player.pos.z.toFixed(1), +player.yaw.toFixed(2)]; try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} };
const TIMES = { morning: 9 * 60, afternoon: 15 * 60 + 30, evening: 18 * 60 + 5 };
const headPos = V(), headQuat = new THREE.Quaternion();
let here = null, hereT = 0, gameTime = 0, saveT = 0;
const msgs = [];
function say(text, kind = ''){ msgs.push({ text, kind, t: 4.5 }); while (msgs.length > 3) msgs.shift(); drawMsgs(); drawWrist(); }

// ---------- which building is here ----------
function buildingAt(x, z, pad = 0){
  let best = null, bd = 1e9;
  for (const b of named){
    if (inPoly(x, z, b.poly)) return b;
    if (pad > 0){ const d = distToPoly(x, z, b.poly); if (d < pad && d < bd){ bd = d; best = b; } }
  }
  return best;
}
function placeInfo(b){
  if (!b) return;
  const p = places.find((q) => q.name === b.name) || b;
  const lines = [];
  if (p.info && p.info.blurb) lines.push({ text: p.info.blurb });
  if (p.interior) lines.push({ text: 'You can go inside: walk in through the door.' });
  showPanel({ title: p.title || p.name, sections: [...lines,
    { buttons: [...(p.x !== undefined && !inside(p) ? [{ label: 'Go to the door', kind: 'primary', go: () => { closePanel(); goTo(p); } }] : []), { label: 'Close', go: closePanel }] }] });
}
const inside = (p) => p.poly && inPoly(player.pos.x, player.pos.z, p.poly);

// ---------- panels: one description, drawn as HTML or in VR ----------
function showPanel(spec){
  if (mode === 'vr') vrPanel.show(spec, headPos, headQuat);
  else screenUI.show(spec);
}
function closePanel(){ if (mode === 'vr') vrPanel.close(); else screenUI.close(); }
const panelOpen = () => (mode === 'vr' ? vrPanel.open : !!screenUI.open);
function goTo(p){
  const x = p.x, z = p.z;
  let gx = x, gz = z;
  // find a free spot near the door
  outer: for (let r = 0; r < 12; r += 0.5) for (let a = 0; a < 6.28; a += 0.5){ const tx = x + Math.cos(a) * r, tz = z + Math.sin(a) * r; if (walkable(tx, tz, 0.3)){ gx = tx; gz = tz; break outer; } }
  setPos(gx, gz, p.yaw ?? player.yaw);
  say(`📍 ${p.title || p.name}`);
}
function setPos(x, z, yaw){
  player.pos.set(x, 0, z); player.yaw = yaw; player.pitch = -0.05; player.y = undefined;
  if (mode === 'vr'){
    // put the play space so that your head lands on the spot, facing yaw
    const e = new THREE.Euler().setFromQuaternion(headQuat, 'YXZ');
    const turn = yaw - e.y; rig.rotation.y += turn; rig.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    const hp = new THREE.Vector3(); renderer.xr.getCamera().getWorldPosition(hp);
    const local = hp.sub(rig.position).applyAxisAngle(V(0, 1, 0), turn);
    rig.position.set(x - local.x, 0, z - local.z);
    void local;
  }
}
function placesPanel(tab = 'tour'){
  const groups = {
    tour: { label: 'Tour', list: TOUR.map((n) => places.find((p) => p.name === n)).filter(Boolean) },
    dorms: { label: 'Dorms', list: places.filter((p) => p.kind === 'dorm') },
    campus: { label: 'Campus', list: places.filter((p) => ['chapel', 'dining', 'academic', 'athletic', 'landmark'].includes(p.kind)) },
    street: { label: 'S. Main St', list: places.filter((p) => p.kind === 'house' || p.kind === 'street') },
    town: { label: 'Town', list: places.filter((p) => p.kind === 'town' || p.kind === 'church') },
  };
  const g = groups[tab];
  const done = TOUR.filter((n) => save.visited[n]).length;
  showPanel({ title: 'Places', tabs: Object.entries(groups).map(([k, v]) => ({ label: v.label, active: k === tab, go: () => placesPanel(k) })), sections: [
    ...(tab === 'tour' ? [{ text: `Visited ${done} of ${TOUR.length}. Walk up to a place (or go inside) to tick it off.` }] : []),
    { rows: g.list.map((p) => ({ title: (save.visited[p.name] ? '✓ ' : '') + (p.title || p.name), sub: (p.info && p.info.blurb || '').slice(0, 90), button: { label: 'Go', go: () => { closePanel(); goTo(p); } } })) },
  ] });
}
function mapPanel(){
  showPanel({ title: 'Map', sections: [
    { map: { draw: (g, w, h) => drawMap(g, w, h, player.pos, player.yaw, mode === 'vr' ? headYaw() : player.yaw), go: (u, v) => { const x = MAP.x0 + u * (MAP.x1 - MAP.x0), z = MAP.z0 + v * (MAP.z1 - MAP.z0); closePanel(); goTo({ x, z, yaw: player.yaw, title: (buildingAt(x, z, 8) || {}).title || 'Here' }); } } },
    { text: 'Tap the map to go there.' },
  ] });
}
// changing the year rebuilds the campus: save where you are and start again
function setYear(y){
  if (settings.year === y){ menuPanel(); return; }
  settings.year = y; saveSettings(); writeSave();
  closePanel(); say('Loading ' + (y < 2000 ? '1982' : 'today') + '…');
  const go = () => location.reload();
  if (mode === 'vr' && renderer.xr.getSession()) renderer.xr.getSession().end().then(go, go); else setTimeout(go, 50);
}
function menuPanel(){
  showPanel({ title: 'Menu', sections: [
    { heading: 'Year', text: settings.year < 2000 ? 'The campus in 1982: Memorial Hall, Mills Gym, the old dining hall, no arts or science center yet.' : 'The campus today, from the current map.',
      buttons: [[1982, '1982'], [2026, 'Today']].map(([y, label]) => ({ label, kind: settings.year === y ? 'primary' : '', go: () => setYear(y) })) },
    { heading: 'Time of day', buttons: Object.keys(TIMES).map((k) => ({ label: k[0].toUpperCase() + k.slice(1), kind: settings.time === k ? 'primary' : '', go: () => { settings.time = k; saveSettings(); menuPanel(); } })) },
    ...(mode === 'vr' ? [{ heading: 'Turning', buttons: [{ label: 'Snap turn', kind: settings.snap ? 'primary' : '', go: () => { settings.snap = true; saveSettings(); menuPanel(); } }, { label: 'Smooth turn', kind: settings.snap ? '' : 'primary', go: () => { settings.snap = false; saveSettings(); menuPanel(); } }] }] : []),
    { heading: 'About', text: `Peddie v${VERSION}. The layout is from OpenStreetMap (© OpenStreetMap contributors). Buildings are modelled by hand from descriptions; houses marked "placeholder" stand in where the map has none.` },
    { buttons: [{ label: 'Back to the front gate', go: () => { closePanel(); goTo({ ...START, title: 'South Main Street' }); } }, { label: 'Title screen', go: () => { closePanel(); toTitle(); } }, { label: 'Close', go: closePanel }] },
  ] });
}

// ---------- screen input ----------
const touch = { stick: null, stickId: null, look: new Map(), keys: {} };
const stickEl = $('stick'), knobEl = $('knob');
const stickZone = (x, y) => x < innerWidth * 0.42 && y > innerHeight * 0.42;
renderer.domElement.addEventListener('pointerdown', (e) => {
  if (mode !== 'screen' || panelOpen()) return;
  try { renderer.domElement.setPointerCapture(e.pointerId); } catch (err) {}
  if (e.pointerType !== 'mouse' && stickZone(e.clientX, e.clientY)){
    // a new touch in the stick zone always takes the stick over
    touch.stickId = e.pointerId; touch.stick = { x0: e.clientX, y0: e.clientY, x: 0, y: 0 };
    stickEl.style.left = (e.clientX - 60) + 'px'; stickEl.style.top = (e.clientY - 60) + 'px'; stickEl.classList.add('on');
    return;
  }
  touch.look.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 });
});
renderer.domElement.addEventListener('pointermove', (e) => {
  if (mode !== 'screen') return;
  if (e.pointerId === touch.stickId && touch.stick){
    const dx = e.clientX - touch.stick.x0, dy = e.clientY - touch.stick.y0, d = Math.hypot(dx, dy), m = Math.min(d, 55) / (d || 1);
    touch.stick.x = dx * m / 55; touch.stick.y = dy * m / 55;
    knobEl.style.transform = `translate(${dx * m}px, ${dy * m}px)`;
    return;
  }
  const L = touch.look.get(e.pointerId); if (!L) return;
  const dx = e.clientX - L.x, dy = e.clientY - L.y; L.x = e.clientX; L.y = e.clientY; L.moved += Math.hypot(dx, dy);
  player.yaw -= dx * 0.005; player.pitch = clamp(player.pitch - dy * 0.005, -1.3, 1.2);
});
function releaseStick(){ touch.stickId = null; touch.stick = null; stickEl.classList.remove('on'); knobEl.style.transform = ''; }
renderer.domElement.addEventListener('pointerup', (e) => {
  if (e.pointerId === touch.stickId){ releaseStick(); return; }
  const L = touch.look.get(e.pointerId); if (!L) return;
  touch.look.delete(e.pointerId);
  if (L.moved < 12 && performance.now() - L.t < 500) tap(e.clientX, e.clientY);
});
const cancelPointer = (e) => { touch.look.delete(e.pointerId); if (e.pointerId === touch.stickId) releaseStick(); };
renderer.domElement.addEventListener('pointercancel', cancelPointer);
renderer.domElement.addEventListener('lostpointercapture', (e) => { if (e.pointerId === touch.stickId) releaseStick(); });
addEventListener('pointerup', cancelPointer);
addEventListener('pointercancel', cancelPointer);
const resetInput = () => { releaseStick(); touch.look.clear(); touch.keys = {}; };
addEventListener('blur', resetInput);
document.addEventListener('visibilitychange', () => { if (document.hidden){ resetInput(); writeSave(); } });
addEventListener('keydown', (e) => {
  touch.keys[e.code] = true;
  if (mode !== 'screen') return;
  if (e.code === 'Escape' && panelOpen()) closePanel();
  else if (e.code === 'KeyP') placesPanel();
  else if (e.code === 'KeyM') mapPanel();
  else if (e.code === 'KeyR') toggleRun();
});
addEventListener('keyup', (e) => { touch.keys[e.code] = false; });
$('b-places').onclick = () => placesPanel();
$('b-map').onclick = () => mapPanel();
$('b-menu').onclick = () => menuPanel();
$('b-run').onclick = () => toggleRun();
$('b-info').onclick = () => placeInfo(here || buildingAt(player.pos.x, player.pos.z, 12));
function toggleRun(){ player.run = !player.run; $('b-run').classList.toggle('on', player.run); $('b-run').textContent = player.run ? '🏃 Running' : '🚶 Walking'; }

// tap: what's there? (a ray into the town)
const raycaster = new THREE.Raycaster();
const hitList = () => world.meshes;
function castRay(origin, dir, far = 120){
  raycaster.set(origin, dir); raycaster.far = far;
  const hit = raycaster.intersectObjects(hitList(), false)[0];
  return hit || null;
}
function tap(x, y){
  camera.updateMatrixWorld(true);
  raycaster.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), camera);
  const hit = castRay(raycaster.ray.origin.clone(), raycaster.ray.direction.clone());
  if (!hit) return;
  const b = buildingAt(hit.point.x, hit.point.z, 2.5);
  if (b) placeInfo(b);
}

// ---------- moving on foot ----------
function moveOnFoot(dt, mx, my, yaw, run){
  const sp = run ? RUN : WALK, l = Math.hypot(mx, my);
  if (l < 0.05) return;
  if (l > 1){ mx /= l; my /= l; }
  const s = Math.sin(yaw), c = Math.cos(yaw);
  const dx = (mx * c + my * s) * sp * dt, dz = (-mx * s + my * c) * sp * dt;
  const p = player.pos;
  // try the whole step, then slide along whatever is in the way
  if (walkable(p.x + dx, p.z + dz)){ p.x += dx; p.z += dz; }
  else if (walkable(p.x + dx, p.z)) p.x += dx;
  else if (walkable(p.x, p.z + dz)) p.z += dz;
  p.x = clamp(p.x, LIMITS.x0, LIMITS.x1); p.z = clamp(p.z, LIMITS.z0, LIMITS.z1);
}

// ---------- VR ----------
function makeVRHand(i){ return { i, side: i ? 'right' : 'left', tracked: false, pos: V(), quat: new THREE.Quaternion(), rayPos: V(), rayQuat: new THREE.Quaternion(), trigger: 0, stick: { x: 0, y: 0 }, last: {}, gamepad: null }; }
const vr = [makeVRHand(0), makeVRHand(1)];
const grips = [renderer.xr.getControllerGrip(0), renderer.xr.getControllerGrip(1)], rays = [renderer.xr.getController(0), renderer.xr.getController(1)];
const sources = [null, null];
for (let i = 0; i < 2; i++){ rig.add(grips[i], rays[i]); grips[i].addEventListener('connected', (e) => { sources[i] = e.data; }); grips[i].addEventListener('disconnected', () => { sources[i] = null; }); }
// simple controllers: a handle and a ring, so you can see your hands
const handMeshes = [0, 1].map((i) => {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0x2a2a30, roughness: 0.5 });
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.12, 10), m); handle.rotation.x = Math.PI / 2; handle.position.z = 0.02; g.add(handle);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.007, 6, 18), new THREE.MeshStandardMaterial({ color: i ? 0x8a2a2a : 0x2a4a8a, roughness: 0.5 })); ring.position.set(0, 0.02, -0.05); ring.rotation.x = 0.6; g.add(ring);
  scene.add(g); g.visible = false; return g;
});
handMeshes[0].add(wrist.mesh); wrist.mesh.position.set(0, 0.045, 0.06); wrist.mesh.rotation.x = -1.0;
const laser = new THREE.Mesh(new THREE.CylinderGeometry(0.002, 0.002, 1, 6), new THREE.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0.6 }));
laser.geometry.translate(0, 0.5, 0); laser.geometry.rotateX(-Math.PI / 2); laser.visible = false; scene.add(laser);
const v1 = V();
function readVR(){
  for (const h of vr){
    const idx = sources.findIndex((s) => s && s.handedness === h.side);
    const src = idx >= 0 ? sources[idx] : null, g = src && src.gamepad;
    h.gamepad = g || null; h.tracked = !!(src && grips[idx].visible);
    if (h.tracked){
      grips[idx].updateMatrixWorld(true); grips[idx].matrixWorld.decompose(h.pos, h.quat, v1);
      rays[idx].updateMatrixWorld(true); rays[idx].matrixWorld.decompose(h.rayPos, h.rayQuat, v1);
    }
    const B = (k) => (g && g.buttons[k]) || { value: 0, pressed: false };
    h.trigger = B(0).value; h.stickPress = B(3).pressed; h.a = B(4).pressed; h.b = B(5).pressed;
    const ax = g ? g.axes : [];
    h.stick.x = ax.length >= 4 ? ax[2] : (ax[0] || 0); h.stick.y = ax.length >= 4 ? ax[3] : (ax[1] || 0);
    const L = h.last;
    h.triggerDown = h.trigger > 0.7 && !L.t; h.aDown = h.a && !L.a; h.bDown = h.b && !L.b; h.stickDown = h.stickPress && !L.sp;
    L.t = h.trigger > 0.7 ? true : h.trigger < 0.4 ? false : L.t; L.a = h.a; L.b = h.b; L.sp = h.stickPress;
  }
}
const headYaw = () => { const f = V(0, 0, -1).applyQuaternion(headQuat); return Math.atan2(-f.x, -f.z); };
let panelPlaced = false;
function vrFrame(dt){
  const L = vr[0], R = vr[1];
  for (const h of vr){ const m = handMeshes[h.i]; m.visible = h.tracked; if (h.tracked){ m.position.copy(h.pos); m.quaternion.copy(h.quat); } }
  // a panel opened before the headset reported where you are gets placed on the first real pose,
  // and comes back in front of you if you turn away from it
  if (vrPanel.open){
    const toPanel = V().subVectors(vrPanel.mesh.position, headPos); toPanel.y = 0;
    const fwd = V(0, 0, -1).applyQuaternion(headQuat); fwd.y = 0;
    if (!panelPlaced || toPanel.length() > 2.5 || (toPanel.lengthSq() > 0 && fwd.lengthSq() > 0 && toPanel.normalize().dot(fwd.normalize()) < 0.2)){ vrPanel.place(headPos, headQuat); panelPlaced = true; }
    if (L.bDown || R.bDown) closePanel();
    if (Math.abs(R.stick.y) > 0.3) vrPanel.scrollBy(R.stick.y * dt * 900);
  }
  // pointing: the right hand (or the left if the right isn't there); trigger chooses
  laser.visible = false;
  for (const h of [R, L]){
    if (!h.tracked) continue;
    const dir = V(0, 0, -1).applyQuaternion(h.rayQuat);
    if (vrPanel.open){
      const r = vrPanel.ray(h.rayPos, dir, h.triggerDown);
      laser.visible = true; laser.position.copy(h.rayPos); laser.quaternion.setFromUnitVectors(V(0, 0, 1), dir); laser.scale.set(1, 1, r ? h.rayPos.distanceTo(r.point) : 1.5);
    } else if (h.trigger > 0.1){
      laser.visible = true; laser.position.copy(h.rayPos); laser.quaternion.setFromUnitVectors(V(0, 0, 1), dir); laser.scale.set(1, 1, 30);
      if (h.triggerDown){
        const hit = castRay(h.rayPos.clone(), dir, 150);
        const b = hit && buildingAt(hit.point.x, hit.point.z, 2.5);
        if (b) placeInfo(b);
      }
    }
    break;
  }
  if (vrPanel.open) return;
  // turning
  const sx = R.stick.x;
  let turn = 0;
  if (settings.snap){ if (Math.abs(sx) > 0.7 && player.snapReady){ turn = -Math.sign(sx) * Math.PI / 6; player.snapReady = false; } if (Math.abs(sx) < 0.35) player.snapReady = true; }
  else if (Math.abs(sx) > 0.2) turn = -Math.sign(sx) * (Math.abs(sx) - 0.2) * 2.2 * dt;
  if (turn){ v1.copy(headPos); rig.position.sub(v1).applyAxisAngle(V(0, 1, 0), turn).add(v1); rig.rotation.y += turn; rig.updateMatrixWorld(true); }
  // walking where you look; click the stick to run
  if (L.stickDown) toggleRun();
  let mx = L.stick.x, my = L.stick.y; if (Math.hypot(mx, my) < 0.15){ mx = 0; my = 0; }
  // real steps first: if your head walked into a wall, push the play space back
  const before = V(headPos.x, 0, headPos.z);
  if (!walkable(before.x, before.z, 0.15) && player.lastHead){ rig.position.x += player.lastHead.x - before.x; rig.position.z += player.lastHead.z - before.z; before.copy(player.lastHead); }
  player.pos.copy(before);
  moveOnFoot(dt, mx, my, headYaw(), player.run);
  rig.position.x += player.pos.x - before.x; rig.position.z += player.pos.z - before.z;
  rig.position.y = feet(dt);           // up and down the slopes (the play space's floor is the ground under you)
  player.lastHead = player.pos.clone();
  if (L.aDown) placesPanel();     // X
  if (L.bDown) mapPanel();        // Y
}

// the height of the ground (or floor) under you, eased a little so a doorstep isn't a jolt
function feet(dt){
  const g = groundY(player.pos.x, player.pos.z);
  if (player.y === undefined || Math.abs(g - player.y) > 3) player.y = g;
  player.y += (g - player.y) * Math.min(1, dt * 10);
  return player.y;
}

// ---------- the frame ----------
const clock = new THREE.Clock();
let frameErrors = 0, flagT = 0;
function frame(t, xrFrame){
  try { step(); }
  catch (e){ if (frameErrors++ < 5) console.error(e); }
}
function step(){
  const dt = Math.min(clock.getDelta(), 1 / 20);
  const T = window.__peddie;
  const steps = T && T.timeScale > 1 ? Math.round(T.timeScale) : 1;
  if (T && T.xrScale && renderer.xr.isPresenting && !T._xrScaled){ T._xrScaled = true; }
  for (let k = 0; k < steps; k++){ gameTime += dt; simulate(dt, k === 0); }
  if (T && T.noRender) return;
  renderer.render(scene, camera);
}
function simulate(dt, first){
  if (mode === 'vr'){
    rig.updateMatrixWorld(true);
    renderer.xr.getCamera().matrixWorld.decompose(headPos, headQuat, v1);
    readVR();
    vrFrame(dt);
  } else if (mode === 'screen'){
    let mx = 0, my = 0;
    if (touch.stick){ mx = touch.stick.x; my = touch.stick.y; }
    const K = touch.keys;
    if (!panelOpen()){
      mx += (K.KeyD ? 1 : 0) - (K.KeyA ? 1 : 0); my += (K.KeyS ? 1 : 0) - (K.KeyW ? 1 : 0);
      if (K.ArrowUp) my -= 1; if (K.ArrowDown) my += 1;
      if (K.ArrowLeft) player.yaw += dt * 1.8; if (K.ArrowRight) player.yaw -= dt * 1.8;
      const TI = window.__peddie && window.__peddie.input; if (TI){ mx += TI.x || 0; my += TI.y || 0; }
      moveOnFoot(dt, mx, my, player.yaw, player.run || K.ShiftLeft || K.ShiftRight);
    }
    rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0);
    camera.position.set(player.pos.x, EYE + feet(dt), player.pos.z);
    camera.quaternion.setFromEuler(new THREE.Euler(player.pitch, player.yaw, 0, 'YXZ'));
    headPos.copy(camera.position); headQuat.copy(camera.quaternion);
  } else titleCam(dt);
  // the light
  sky.update(TIMES[settings.time] || TIMES.afternoon, mode === 'title' ? V(-100, 0, 60) : player.pos, dt);
  const indoors = mode !== 'title' && (cellAt(player.pos.x, player.pos.z) & INDOOR);
  renderer.toneMappingExposure = damp(renderer.toneMappingExposure, indoors ? 1.35 : 1.0, 3, dt);
  indoorLight.intensity = damp(indoorLight.intensity, indoors ? 1.6 : 0, 3, dt);
  flagT += dt; if (world.root.userData.flag && first) world.root.userData.flag.userData.wave(flagT);
  if (!first || mode === 'title') return;
  // where you are, the tour
  hereT -= dt;
  if (hereT <= 0){
    hereT = 0.3;
    const b = buildingAt(player.pos.x, player.pos.z, 9);
    if (b !== here){
      here = b;
      if (b && !b.filler && places.find((p) => p.name === b.name)) say(inside(b) ? `Inside ${b.title}` : b.title, 'place');
      drawHere();
    }
    for (const n of TOUR){
      if (save.visited[n]) continue;
      const p = places.find((q) => q.name === n); if (!p) continue;
      const near = p.poly ? distToPoly(player.pos.x, player.pos.z, p.poly) < 8 || inPoly(player.pos.x, player.pos.z, p.poly) : Math.hypot(p.x - player.pos.x, p.z - player.pos.z) < 25;
      if (near){ save.visited[n] = 1; writeSave(); const d = TOUR.filter((q) => save.visited[q]).length; say(`✓ Visited ${p.title}  (${d} of ${TOUR.length})`, 'good'); drawTour(); }
    }
  }
  for (const m of msgs) m.t -= dt;
  if (msgs.length && msgs[0].t <= 0){ msgs.shift(); drawMsgs(); drawWrist(); }
  saveT += dt; if (saveT > 10){ saveT = 0; writeSave(); }
}

// ---------- the HUD (only redrawn when something changes) ----------
function drawHere(){
  const el = $('h-here');
  const p = here && places.find((q) => q.name === here.name);
  el.textContent = here ? (inside(here) ? 'Inside ' : '') + (here.title || here.name) : 'Hightstown, NJ';
  $('b-info').style.display = p ? 'block' : 'none';
  drawWrist();
}
function drawTour(){ $('h-tour').textContent = `Tour: ${TOUR.filter((n) => save.visited[n]).length} of ${TOUR.length} places`; }
let lastMsgs = '';
function drawMsgs(){
  const key = msgs.map((m) => m.text).join('|'); if (key === lastMsgs) return; lastMsgs = key;
  const el = $('h-msg'); el.innerHTML = '';
  for (const m of msgs){ const d = document.createElement('div'); d.className = 'msg ' + m.kind; d.textContent = m.text; el.appendChild(d); }
}
function drawWrist(){
  if (mode !== 'vr') return;
  const m = msgs[msgs.length - 1];
  wrist.draw([`Peddie v${VERSION}`, here ? (here.title || here.name).slice(0, 26) : 'Hightstown, NJ', m ? m.text.slice(0, 26) : `Tour ${TOUR.filter((n) => save.visited[n]).length}/${TOUR.length}`, 'X places · Y map']);
}

// ---------- title ----------
let spin = 0;
function titleCam(dt){
  spin += dt * 0.03;
  rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0);
  const c = V(-110, 0, 90);
  camera.position.set(c.x + Math.sin(spin) * 150, 70, c.z + Math.cos(spin) * 150);
  camera.lookAt(c.x, 0, c.z);
}
function startPlay(fresh){
  if (fresh){ save = { visited: {} }; writeSave(); }
  mode = 'screen'; $('title').classList.add('hidden'); document.body.classList.add('playing');
  const p = !fresh && save.pos;
  if (p) setPos(p[0], p[1], p[2]); else setPos(START.x, START.z, START.yaw);
  clock.getDelta(); here = null; hereT = 0; drawHere(); drawTour();
  if (!save.welcomed){ save.welcomed = 1; writeSave(); welcome(); }
}
async function startVR(fresh){
  if (fresh){ save = { visited: {} }; writeSave(); }
  try {
    const session = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'], optionalFeatures: ['bounded-floor', 'hand-tracking'] });
    session.addEventListener('end', () => { if (mode === 'vr'){ writeSave(); mode = 'title'; $('title').classList.remove('hidden'); document.body.classList.remove('playing'); vrPanel.close(); for (const m of handMeshes) m.visible = false; laser.visible = false; camera.position.set(0, 0, 0); camera.quaternion.identity(); } });
    sky.setShadowQuality(1024, 35);
    await renderer.xr.setSession(session);
    try { if (session.supportedFrameRates && session.updateTargetFrameRate && [...session.supportedFrameRates].includes(72)) await session.updateTargetFrameRate(72); } catch (e) {}
    mode = 'vr'; $('title').classList.add('hidden');
    const p = !fresh && save.pos ? { x: save.pos[0], z: save.pos[1], yaw: save.pos[2] } : START;
    rig.position.set(p.x, 0, p.z); rig.rotation.set(0, p.yaw, 0);
    player.pos.set(p.x, 0, p.z); player.lastHead = null; panelPlaced = false;
    clock.getDelta(); here = null; hereT = 0; drawWrist();
    if (!save.welcomed){ save.welcomed = 1; writeSave(); welcome(); }
  } catch (e){ $('status').textContent = 'Could not start VR: ' + (e && e.message ? e.message : e); }
}
function toTitle(){
  writeSave();
  if (renderer.xr.isPresenting){ renderer.xr.getSession().end(); return; }
  mode = 'title'; $('title').classList.remove('hidden'); document.body.classList.remove('playing');
}
function welcome(){
  showPanel({ title: 'Welcome to Peddie', sections: [
    { text: 'You\'re on South Main Street in Hightstown, at the edge of the Peddie School campus' + (settings.year < 2000 ? ', in 1982' : ', today') + '. The layout comes from map data; the buildings are modelled from photos and descriptions. Change the year in the Menu.' },
    { list: [
      'Walk into Ayer Memorial Chapel, the dining hall and any of the dorms.',
      mode === 'vr' ? 'Point at a building and pull the trigger to read about it.' : 'Tap a building to read about it.',
      'Places (' + (mode === 'vr' ? 'X' : '📍') + ') takes you anywhere; the map (' + (mode === 'vr' ? 'Y' : '🗺') + ') shows where you are.',
      'The quad is where Wilson Hall stood until 1978.',
    ] },
    { buttons: [{ label: 'Let\'s walk', kind: 'primary', go: closePanel }] },
  ] });
}
$('b-play').onclick = () => startPlay(false);
$('b-vr').onclick = () => startVR(false);
$('b-new').onclick = () => startPlay(true);
if (save.pos) $('b-play').textContent = 'Carry on walking';
// "Play in VR" only when there's a headset
if (navigator.xr && navigator.xr.isSessionSupported){
  navigator.xr.isSessionSupported('immersive-vr').then((ok) => { $('b-vr').disabled = !ok; $('status').textContent = ok ? 'Headset found: press Play in VR.' : 'Play on this screen, or open this page in a VR headset\'s browser.'; }).catch(() => { $('b-vr').disabled = true; });
} else { $('b-vr').disabled = true; $('status').textContent = 'Play on this screen, or open this page in a VR headset\'s browser.'; }
// once everything is saved on this device (the service worker's marker), say so
(async function offlineReady(){
  if (!('caches' in window) || !navigator.serviceWorker) return;
  const name = 'peddie-' + VERSION;
  for (let i = 0; i < 120; i++){
    try { if (await caches.has(name) && await (await caches.open(name)).match('/experiments/peddie/__offline-ready__')){ $('offline').textContent = '✓ Saved on this device: plays offline'; return; } } catch (e) { return; }
    await new Promise((r) => setTimeout(r, 1500));
  }
})();
addEventListener('resize', () => { if (renderer.xr.isPresenting) return; camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
addEventListener('pagehide', writeSave);
renderer.setAnimationLoop(frame);

// ---------- for the headless test ----------
window.__peddie = {
  get mode(){ return mode; }, world, player, places, named, renderer, camera, scene, rig, vr, vrPanel, screenUI, settings, save,
  timeScale: 1, noRender: false, input: null,
  startPlay, startVR, goTo, placesPanel, mapPanel, menuPanel, placeInfo, closePanel, tap, buildingAt, walkable, cellAt, groundY,
  get here(){ return here; }, get head(){ return headPos.toArray(); },
  look(yaw, pitch){ player.yaw = yaw; player.pitch = pitch; },
  renderNow(){ renderer.render(scene, camera); },
  // run the game forward by `sec` seconds of game time without drawing (stops early when done() is true)
  advance(sec, done){ const dt = 1 / 30; for (let t = 0; t < sec; t += dt){ gameTime += dt; simulate(dt, true); if (done && done()) return true; } return done ? !!done() : true; },
  get time(){ return gameTime; },
  get panelTitle(){ return mode === 'vr' ? (vrPanel.spec && vrPanel.spec.title) : (screenUI.open && screenUI.open.title); },
};
if (window.__loaded) window.__loaded();
