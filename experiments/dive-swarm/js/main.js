// Dive Swarm: a fixed-screen arcade shooter. A formation of 46 bugs sways above you; one by one they
// peel off, loop out of the line, dive at you dropping bombs, and fly round to the top to rejoin. The
// queens dive with escorts. You get one shot on screen at a time.
// The playfield is a 224 x 288 pixel screen (an old arcade monitor stood on end), scaled up.
// Everything runs in fixed 1/60 s steps of game time (window.__swarm.step(n) for tests).
import { SPRITES, drawText } from './sprites.js';
import * as S from './sound.js';

const VERSION = document.body.dataset.version || '?';
const W = 224, H = 288;
const PLAYER_Y = 262;
const SAVE_KEY = 'dive-swarm-v1';

const cv = document.getElementById('screen'), ctx = cv.getContext('2d');
cv.width = W; cv.height = H;
ctx.imageSmoothingEnabled = false;

// ---- the swarm's layout and points ----
// points in formation / diving (the queen's diving points depend on her escorts, see killAlien)
const KINDS = {
  drone: { form: 30, dive: 60 },
  mid: { form: 40, dive: 80 },
  escort: { form: 50, dive: 100 },
  flag: { form: 60, dive: 150 },
};
const ROWS = [
  { kind: 'flag', cols: [3, 6] },
  { kind: 'escort', cols: [2, 3, 4, 5, 6, 7] },
  { kind: 'mid', cols: [1, 2, 3, 4, 5, 6, 7, 8] },
  { kind: 'drone', cols: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] },
  { kind: 'drone', cols: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] },
  { kind: 'drone', cols: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] },
];
const COL_W = 16, ROW_H = 12, TOP_Y = 44;

// ---- saved: the high score and the sound setting ----
function load(){
  try { return upgrade(JSON.parse(localStorage.getItem(SAVE_KEY)) || {}); } catch (e) { return upgrade({}); }
}
function upgrade(s){
  if (typeof s.hi !== 'number') s.hi = 5000;
  if (typeof s.sound !== 'boolean') s.sound = true;
  if (!Array.isArray(s.best)) s.best = [];
  return s;
}
const save = load();
function persist(){ try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }
S.setSound(save.sound);

// ---- game state ----
const G = {
  mode: 'title',          // title | play | over
  paused: false,
  frame: 0,
  score: 0, hi: save.hi, lives: 3, level: 1, extraGiven: false,
  aliens: [], bombs: [], booms: [], pops: [],
  fx: 0, fdir: 1,         // formation sway offset and direction
  player: { x: W / 2, alive: true, deadT: 0, dir: 0 },
  missile: null,          // { x, y } when flying; null when loaded on the ship
  diveT: 0, launches: 0,
  waveT: 0,               // frames until the next wave (after a clear)
  banner: null,           // { text, sub, t }
  overT: 0,
  noRender: false, timeScale: 1,
};
const input = { left: false, right: false, fire: false };

const rnd = () => Math.random();
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const diff = () => Math.min(G.level - 1, 9);
const slotX = (a) => W / 2 + (a.col - 4.5) * COL_W + G.fx;
const slotY = (a) => TOP_Y + a.row * ROW_H;

function newWave(){
  G.aliens.length = 0;
  ROWS.forEach((r, row) => r.cols.forEach((col) => G.aliens.push({
    kind: r.kind, row, col, state: 'form', x: 0, y: 0, ang: 0, t: 0, vx: 0, vy: 0, dir: 1,
    leader: null, ox: 0, oy: 0, shots: 0, shotT: 0, group: null,
  })));
  G.fx = 0; G.fdir = 1;
  G.aliens.forEach((a) => { a.x = slotX(a); a.y = slotY(a); });
  G.bombs.length = 0;
  G.diveT = 180; G.launches = 0;
}

function startGame(){
  S.unlock();
  G.mode = 'play'; G.paused = false;
  G.score = 0; G.lives = 3; G.level = 1; G.extraGiven = false;
  G.player.x = W / 2; G.player.alive = true; G.player.deadT = 0;
  G.missile = null; G.booms.length = 0; G.pops.length = 0; G.waveT = 0; G.overT = 0;
  newWave();
  G.banner = { text: 'PLAYER ONE', sub: 'GET READY', t: 150 };
  document.body.classList.add('playing');
  hideTitle();
  S.startTune(); S.humOn();
  input.left = input.right = input.fire = false;
}

// ---- diving ----
function inForm(){ return G.aliens.filter((a) => a.state === 'form'); }
function attackers(){ return G.aliens.filter((a) => a.state !== 'form'); }

function peel(a, dir){
  a.state = 'peel'; a.t = 0; a.dir = dir; a.sx = a.x; a.sy = a.y;
  a.shots = 1 + Math.min(3, Math.floor(G.level / 2) + (rnd() < 0.5 ? 1 : 0));
  a.shotT = 10 + Math.floor(rnd() * 30);
  a.vx = 0; a.vy = 0; a.leader = null; a.group = null;
}

function launch(){
  const form = inForm();
  if (!form.length) return false;
  G.launches++;
  const side = rnd() < 0.5 ? -1 : 1;
  // every few attacks, a queen comes down with up to two escorts from the row beneath her
  const queens = form.filter((a) => a.kind === 'flag');
  if (queens.length && G.launches % 4 === 0){
    const q = side < 0 ? queens[0] : queens[queens.length - 1];
    const dir = q.col < 5 ? -1 : 1;
    peel(q, dir);
    const esc = form.filter((a) => a.kind === 'escort' && Math.abs(a.col - q.col) <= 1).slice(0, 2);
    q.group = { escorts: esc.length, shot: 0 };
    esc.forEach((e) => { peel(e, dir); e.leader = q; });
    S.dive();
    return true;
  }
  // otherwise one bug from the outside of the swarm: the end of a row, bottom rows more often
  const outer = [];
  for (let row = 1; row < ROWS.length; row++){
    const inRow = form.filter((a) => a.row === row);
    if (!inRow.length) continue;
    inRow.sort((p, q) => p.col - q.col);
    outer.push(side < 0 ? inRow[0] : inRow[inRow.length - 1]);
  }
  if (!outer.length) outer.push(form[Math.floor(rnd() * form.length)]);
  const a = outer[Math.floor(Math.pow(rnd(), 0.7) * outer.length)];
  peel(a, a.col < 5 ? -1 : 1);
  S.dive();
  return true;
}

function updateLaunching(){
  if (!G.player.alive || G.banner && G.banner.t > 60) return;
  const left = G.aliens.length;
  if (!left) return;
  const d = diff();
  const groups = attackers().filter((a) => !a.leader).length;
  // when only a few are left, they never stop coming
  const frenzy = left <= Math.min(6, 2 + Math.floor(d / 2));
  const maxGroups = frenzy ? 99 : Math.min(2 + Math.floor(d / 2), 6);
  if (--G.diveT > 0 || groups >= maxGroups) return;
  launch();
  const base = Math.max(45, 150 - 12 * d);
  G.diveT = frenzy ? 25 : Math.floor(base * (0.6 + 0.4 * left / 46) * (0.7 + rnd() * 0.6));
}

function fireBomb(a){
  const p = G.player, speed = 2 + 0.12 * diff();
  const dy = Math.max(40, PLAYER_Y - a.y);
  let vx = (p.x - a.x) / dy * speed + (rnd() - 0.5) * 0.4;
  G.bombs.push({ x: a.x, y: a.y + 6, vx: clamp(vx, -1.1, 1.1), vy: speed });
}

function updateAlien(a){
  const d = diff(), p = G.player;
  if (a.state === 'form'){
    a.x = slotX(a); a.y = slotY(a); a.ang = 0;
    return;
  }
  const ox = a.x, oy = a.y;
  if (a.state === 'peel'){
    // loop up and out of the line, ending heading down
    const R = 11, T = 42;
    a.t++;
    const th = Math.PI * Math.min(1, a.t / T);
    a.x = a.sx + a.dir * R * (1 - Math.cos(th));
    a.y = a.sy - R * Math.sin(th);
    if (a.t >= T){
      if (a.leader && G.aliens.includes(a.leader) && (a.leader.state === 'dive' || a.leader.state === 'peel')){ a.state = 'follow'; a.ox = a.x - a.leader.x; a.oy = a.y - a.leader.y; }
      else { a.state = 'dive'; a.vx = a.dir * 0.3; a.vy = 1.25 + 0.08 * d + (a.kind === 'flag' ? 0.1 : 0); }
    }
  } else if (a.state === 'follow'){
    const L = a.leader;
    if (!L || !G.aliens.includes(L) || L.state !== 'dive'){
      a.state = 'dive'; a.leader = null;
      a.vx = L ? L.vx : 0; a.vy = 1.25 + 0.08 * d;
    } else { a.x = L.x + a.ox; a.y = L.y + a.oy; a.vx = L.vx; a.vy = L.vy; }
  } else if (a.state === 'dive'){
    // steer towards the ship until close to the bottom, then sweep on through
    if (a.y < 205){
      const tx = p.alive ? p.x : W / 2;
      a.vx += Math.sign(tx - a.x) * (0.035 + 0.004 * d);
    }
    const vmax = 1.2 + 0.1 * d;
    a.vx = clamp(a.vx, -vmax, vmax);
    a.x += a.vx; a.y += a.vy;
    if (a.x < 6){ a.x = 6; a.vx = Math.abs(a.vx); }
    if (a.x > W - 6){ a.x = W - 6; a.vx = -Math.abs(a.vx); }
  } else if (a.state === 'return'){
    // back in from the top of the screen to its place in the line
    const tx = slotX(a), ty = slotY(a), dx = tx - a.x, dy = ty - a.y, dist = Math.hypot(dx, dy), sp = 1.3 + 0.05 * d;
    if (dist <= sp){ a.state = 'form'; a.x = tx; a.y = ty; a.ang = 0; return; }
    a.x += dx / dist * sp; a.y += dy / dist * sp;
    a.ang *= 0.9;
    return;
  }
  // bombs on the way down
  if ((a.state === 'dive' || a.state === 'follow') && a.shots > 0 && a.y > 80 && a.y < 200 && p.alive && --a.shotT <= 0){
    fireBomb(a); a.shots--; a.shotT = 16 + Math.floor(rnd() * 24);
  }
  if (a.state !== 'peel' || a.t > 1) a.ang = Math.atan2(a.y - oy, a.x - ox) - Math.PI / 2;
  if (a.y > H + 10){
    // off the bottom: wrap round to the top and fly back in (in the frenzy, keep diving)
    a.state = 'return'; a.leader = null; a.group = null;
    a.y = -12; a.x = clamp(a.x, 10, W - 10); a.ang = 0;
  }
}

function updateFormation(){
  // sway side to side, turning at the screen edges (as the swarm thins, it swings wider)
  let lo = 99, hi = -99;
  for (const a of G.aliens){ if (a.col < lo) lo = a.col; if (a.col > hi) hi = a.col; }
  if (lo > hi) return;
  G.fx += G.fdir * 0.25;
  const left = W / 2 + (lo - 4.5) * COL_W + G.fx, right = W / 2 + (hi - 4.5) * COL_W + G.fx;
  if (left < 10) G.fdir = 1;
  if (right > W - 10) G.fdir = -1;
}

// ---- points and kills ----
function addScore(n){
  G.score += n;
  if (!G.extraGiven && G.score >= 7000){ G.extraGiven = true; G.lives++; S.extraLife(); G.pops.push({ x: W / 2, y: 150, text: 'EXTRA SHIP!', t: 120, col: '#3aa0ff' }); }
  if (G.score > G.hi) G.hi = G.score;
}

function killAlien(a, byShip){
  const i = G.aliens.indexOf(a);
  if (i < 0) return;
  G.aliens.splice(i, 1);
  const diving = a.state !== 'form';
  let pts = diving ? KINDS[a.kind].dive : KINDS[a.kind].form;
  if (a.kind === 'flag' && diving){
    // a diving queen: 150 alone, 200 with one escort, 300 with two, 800 if you shot both escorts first
    const live = G.aliens.filter((e) => e.leader === a).length;
    if (live >= 2) pts = 300;
    else if (live === 1) pts = 200;
    else if (a.group && a.group.escorts === 2 && a.group.shot === 2) pts = 800;
    else pts = 150;
    G.pops.push({ x: a.x, y: a.y, text: String(pts), t: 90, col: '#ffd23a' });
  }
  if (a.leader && a.leader.group && byShip) a.leader.group.shot++;
  G.aliens.forEach((e) => { if (e.leader === a){ e.leader = null; if (e.state === 'follow'){ e.state = 'dive'; } } });
  if (byShip) addScore(pts);
  G.booms.push({ x: a.x, y: a.y, t: 0, big: false });
  S.hit(a.kind === 'flag');
  if (!G.aliens.length){ G.waveT = 140; G.bombs.length = 0; S.waveClear(); }
}

function killPlayer(){
  const p = G.player;
  if (!p.alive) return;
  p.alive = false; p.deadT = 0;
  G.booms.push({ x: p.x, y: PLAYER_Y, t: 0, big: true });
  G.missile = null;
  G.lives--;
  S.shipBoom();
}

// ---- one step of game time ----
function step(){
  G.frame++;
  updateStars();
  if (G.mode === 'title'){ updateFormation(); G.aliens.forEach(updateAlien); return; }
  if (G.mode === 'over'){
    G.overT++;
    updateFormation(); G.aliens.forEach(updateAlien); updateEffects();
    if (G.overT === 200) showTitle(true);
    return;
  }
  if (G.paused) return;
  if (G.banner && --G.banner.t <= 0) G.banner = null;
  const p = G.player;

  // the ship
  if (p.alive){
    p.dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    p.x = clamp(p.x + p.dir * 1.5, 9, W - 9);
    if (input.fire && !G.missile && !G.banner){ G.missile = { x: p.x, y: PLAYER_Y - 10 }; S.shoot(); }
  } else {
    p.deadT++;
    // the next ship comes once the attack has finished (or the game is over)
    if (p.deadT > 120){
      if (G.lives <= 0){ gameOver(); return; }
      if (!attackers().some((a) => a.state !== 'return') && !G.bombs.length){
        p.alive = true; p.x = W / 2; G.diveT = Math.max(G.diveT, 90);
      }
    }
  }

  // the shot: one at a time, checked along its whole path so it can't skip through a bug
  if (G.missile){
    const m = G.missile, y0 = m.y;
    m.y -= 5;
    for (const a of G.aliens){
      if (Math.abs(a.x - m.x) < 6.5 && a.y + 4 >= m.y && a.y - 4 <= y0 + 3){ killAlien(a, true); G.missile = null; break; }
    }
    if (G.missile && G.missile.y < 16) G.missile = null;
  }

  updateFormation();
  for (let i = G.aliens.length - 1; i >= 0; i--) updateAlien(G.aliens[i]);
  updateLaunching();

  // bombs
  for (let i = G.bombs.length - 1; i >= 0; i--){
    const b = G.bombs[i];
    b.x += b.vx; b.y += b.vy;
    if (p.alive && Math.abs(b.x - p.x) < 5.5 && b.y > PLAYER_Y - 6 && b.y < PLAYER_Y + 6){ G.bombs.splice(i, 1); killPlayer(); continue; }
    if (b.y > H) G.bombs.splice(i, 1);
  }
  // bugs that crash into the ship
  if (p.alive){
    for (const a of G.aliens){
      if (a.state !== 'form' && Math.abs(a.x - p.x) < 10 && Math.abs(a.y - PLAYER_Y) < 9){ killAlien(a, true); killPlayer(); break; }
    }
  }
  updateEffects();

  // next wave
  if (G.waveT > 0 && --G.waveT === 0){
    G.level++; newWave();
    G.banner = { text: 'WAVE ' + G.level, sub: '', t: 110 };
    if (!p.alive && G.lives > 0){ p.alive = true; p.x = W / 2; }
  }
  S.humRate(1 - G.aliens.length / 46);
}

function updateEffects(){
  for (let i = G.booms.length - 1; i >= 0; i--) if (++G.booms[i].t > (G.booms[i].big ? 60 : 24)) G.booms.splice(i, 1);
  for (let i = G.pops.length - 1; i >= 0; i--) if (--G.pops[i].t <= 0) G.pops.splice(i, 1);
}

function gameOver(){
  G.mode = 'over'; G.overT = 0;
  G.banner = null;
  S.humOff();
  save.best.push(G.score); save.best.sort((a, b) => b - a); save.best.length = Math.min(save.best.length, 5);
  if (G.score > save.hi) save.hi = G.score;
  G.hi = save.hi;
  persist();
  document.body.classList.remove('playing');
}

// ---- stars: drifting down and twinkling ----
const STAR_COLS = ['#ff4040', '#40ff40', '#4080ff', '#ffff40', '#ff40ff', '#40ffff', '#ffffff', '#ff9040'];
const stars = [];
for (let i = 0; i < 80; i++) stars.push({ x: Math.floor(rnd() * W), y: rnd() * H, c: STAR_COLS[i % STAR_COLS.length], ph: Math.floor(rnd() * 4), sp: 0.4 + (i % 3) * 0.12 });
function updateStars(){ if (G.player.alive || G.mode !== 'play') for (const s of stars){ s.y += s.sp; if (s.y >= H) s.y -= H; } }

// ---- drawing ----
function draw(){
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  const f = G.frame;
  for (const s of stars){
    if (((f >> 4) + s.ph) % 4 === 0) continue;
    ctx.fillStyle = s.c; ctx.fillRect(s.x, Math.floor(s.y), 1, 1);
  }
  // the swarm: everyone flaps in step
  const flap = (f >> 4) & 1;
  for (const a of G.aliens){
    const img = SPRITES.alien[a.kind][a.state === 'form' ? flap : (f >> 3) & 1];
    const x = Math.round(a.x), y = Math.round(a.y);
    if (Math.abs(a.ang) < 0.05) ctx.drawImage(img, x - (img.width >> 1), y - (img.height >> 1));
    else {
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.round(a.ang / (Math.PI / 8)) * (Math.PI / 8));
      ctx.drawImage(img, -(img.width >> 1), -(img.height >> 1)); ctx.restore();
    }
  }
  // bombs
  ctx.fillStyle = '#ffffff';
  for (const b of G.bombs){ ctx.fillRect(Math.round(b.x), Math.round(b.y) - 2, 1, 4); }
  // the ship, with its shot loaded on the nose
  const p = G.player;
  if (G.mode === 'play' && p.alive){
    ctx.drawImage(SPRITES.ship, Math.round(p.x) - 7, PLAYER_Y - 6);
    if (!G.missile){ ctx.fillStyle = '#ffd23a'; ctx.fillRect(Math.round(p.x), PLAYER_Y - 10, 1, 4); }
  }
  if (G.missile){ ctx.fillStyle = '#ffd23a'; ctx.fillRect(Math.round(G.missile.x), Math.round(G.missile.y), 1, 4); }
  for (const b of G.booms){
    const frames = b.big ? SPRITES.shipBoom : SPRITES.boom, img = frames[Math.min(frames.length - 1, Math.floor(b.t / (b.big ? 10 : 6)))];
    ctx.drawImage(img, Math.round(b.x) - (img.width >> 1), Math.round(b.y) - (img.height >> 1));
  }
  for (const s of G.pops) drawText(ctx, s.text, Math.round(s.x), Math.round(s.y) - 3, s.col, 'center');

  // scores along the top
  if ((f >> 5) & 1 || G.mode !== 'play') drawText(ctx, '1UP', 20, 2, '#ff4040');
  drawText(ctx, G.score ? String(G.score) : '00', 48, 11, '#ffffff', 'right');
  drawText(ctx, 'HIGH SCORE', W / 2 + 10, 2, '#ff4040', 'center');
  drawText(ctx, String(G.hi), W / 2 + 10, 11, '#ffffff', 'center');
  drawText(ctx, 'V' + VERSION, W / 2, H - 8, '#444444', 'center');

  // ships in reserve (bottom left) and wave flags (bottom right)
  if (G.mode === 'play'){
    const reserve = Math.max(0, G.lives - (p.alive ? 1 : 0));
    for (let i = 0; i < Math.min(reserve, 6); i++) ctx.drawImage(SPRITES.miniShip, 4 + i * 9, H - 9);
    let x = W - 4, lv = G.level;
    const big = Math.floor(lv / 10), small = lv % 10;
    for (let i = 0; i < big; i++){ x -= 8; ctx.drawImage(SPRITES.bigFlag, x, H - 9); }
    for (let i = 0; i < small; i++){ x -= 6; ctx.drawImage(SPRITES.flag, x, H - 8); }
  }
  if (G.banner){
    drawText(ctx, G.banner.text, W / 2, 150, '#ff4040', 'center');
    if (G.banner.sub) drawText(ctx, G.banner.sub, W / 2, 164, '#ffd23a', 'center');
  }
  if (G.mode === 'over') drawText(ctx, 'GAME OVER', W / 2, 150, '#ff4040', 'center');
  if (G.paused) drawText(ctx, 'PAUSED', W / 2, 150, '#ffffff', 'center');
}

// ---- fitting the tall screen into the window, controls beside it (landscape) or below (portrait) ----
const stage = document.getElementById('stage');
function fit(){
  const vw = innerWidth, vh = innerHeight;
  const touch = document.body.classList.contains('touch');
  const portrait = vh > vw;
  document.body.classList.toggle('portrait', portrait);
  const reserveH = touch && portrait ? Math.min(190, vh * 0.24) : 0;
  const s = Math.min(vw / W, (vh - reserveH) / H);
  stage.style.width = Math.floor(W * s) + 'px';
  stage.style.height = Math.floor(H * s) + 'px';
  stage.style.top = (portrait && touch ? Math.max(0, (vh - reserveH - H * s) / 2) : (vh - H * s) / 2) + 'px';
}
addEventListener('resize', fit);
addEventListener('orientationchange', () => setTimeout(fit, 200));

// ---- keyboard ----
const KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'fire', KeyZ: 'fire', ArrowUp: 'fire', KeyW: 'fire', ControlLeft: 'fire' };
addEventListener('keydown', (e) => {
  S.unlock();
  const k = KEYS[e.code];
  if (k){ input[k] = true; e.preventDefault(); }
  if (e.code === 'KeyP' || e.code === 'Escape'){ if (G.mode === 'play') setPaused(!G.paused); }
  if ((e.code === 'Enter' || e.code === 'Space') && G.mode !== 'play' && !document.getElementById('title').classList.contains('hidden')) startGame();
});
addEventListener('keyup', (e) => { const k = KEYS[e.code]; if (k) input[k] = false; });

// ---- touch buttons: pointer events, every finger tracked on its own, nothing can stick ----
const held = new Map();   // pointerId -> action
function refreshHeld(){
  input.left = input.right = input.fire = false;
  for (const a of held.values()) input[a] = true;
}
document.querySelectorAll('[data-act]').forEach((el) => {
  const act = el.dataset.act;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault(); S.unlock();
    document.body.classList.add('touch'); fit();
    // a new touch on a direction button takes over the other direction too (an old finger may never have lifted)
    if (act === 'left' || act === 'right') for (const [id, a] of held) if (a === 'left' || a === 'right') held.delete(id);
    held.set(e.pointerId, act); refreshHeld();
    try { el.setPointerCapture(e.pointerId); } catch (x) {}
  });
  const up = (e) => { if (held.delete(e.pointerId)) refreshHeld(); };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
});
addEventListener('pointerup', (e) => { if (held.delete(e.pointerId)) refreshHeld(); });
addEventListener('pointercancel', (e) => { if (held.delete(e.pointerId)) refreshHeld(); });
function forgetAll(){ held.clear(); input.left = input.right = input.fire = false; }
addEventListener('blur', () => { forgetAll(); if (G.mode === 'play') setPaused(true); });
document.addEventListener('visibilitychange', () => { forgetAll(); if (document.hidden && G.mode === 'play') setPaused(true); });
if (matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0) document.body.classList.add('touch');

// ---- title screen, pause ----
const title = document.getElementById('title');
function hideTitle(){ title.classList.add('hidden'); }
function showTitle(again){
  G.mode = 'title'; G.paused = false;
  S.humOff();
  document.body.classList.remove('playing', 'paused');
  title.classList.remove('hidden');
  document.getElementById('t-play').firstChild.textContent = again ? 'Play again ' : 'Play ';
  drawTitleInfo();
  // a fresh swarm sways behind the title
  newWave();
}
function drawTitleInfo(){
  const b = document.getElementById('t-hi');
  b.textContent = 'High score ' + save.hi + (G.score ? '  ·  Last game ' + G.score : '');
}
function setPaused(v){
  G.paused = v;
  document.body.classList.toggle('paused', v);
  if (v){ S.humOff(); forgetAll(); } else S.humOn();
}
document.getElementById('t-play').addEventListener('click', () => startGame());
document.getElementById('b-pause').addEventListener('click', () => setPaused(!G.paused));
document.getElementById('p-resume').addEventListener('click', () => setPaused(false));
document.getElementById('p-quit').addEventListener('click', () => { gameOver(); showTitle(true); });
function soundLabel(){ document.querySelectorAll('.b-sound').forEach((b) => { b.textContent = save.sound ? '🔊 Sound on' : '🔇 Sound off'; }); }
document.querySelectorAll('.b-sound').forEach((b) => b.addEventListener('click', () => { save.sound = !save.sound; S.setSound(save.sound); persist(); soundLabel(); S.unlock(); }));
soundLabel();

// the points table on the title screen, drawn with the game's own sprites
document.querySelectorAll('canvas[data-spr]').forEach((c) => {
  const img = SPRITES.alien[c.dataset.spr][0];
  c.width = img.width; c.height = img.height;
  const x = c.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(img, 0, 0);
});

// "saved on this device"
(async function offlineNote(){
  const el = document.getElementById('offline');
  for (let i = 0; i < 40; i++){
    try {
      if ('caches' in window && await caches.match('/experiments/dive-swarm/__offline-ready__')){ el.textContent = '✓ Saved on this device: plays offline'; return; }
    } catch (e) { return; }
    await new Promise((r) => setTimeout(r, 1500));
  }
})();

// ---- the loop: fixed 60 Hz steps of game time, drawn once per animation frame ----
let last = performance.now(), acc = 0;
function frame(now){
  try {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    acc += dt * 60 * G.timeScale;
    let n = 0;
    while (acc >= 1 && n < 240){ step(); acc -= 1; n++; }
    if (acc > 1) acc = 0;
    if (!G.noRender) draw();
  } catch (e) { console.error(e); }
  requestAnimationFrame(frame);
}

// for tests and the icon renderer
window.__swarm = {
  G, input, save, step: (n = 1) => { for (let i = 0; i < n; i++) step(); }, draw, start: startGame, launch, killAlien,
  slotX, slotY, setPaused, showTitle,
  get noRender(){ return G.noRender; }, set noRender(v){ G.noRender = v; },
  icon(size){
    const c = document.createElement('canvas'); c.width = c.height = size;
    const x = c.getContext('2d'); x.imageSmoothingEnabled = false;
    x.fillStyle = '#000'; x.fillRect(0, 0, size, size);
    const u = size / 32;
    for (let i = 0; i < 40; i++){ x.fillStyle = STAR_COLS[i % STAR_COLS.length]; x.fillRect(Math.floor(((i * 37) % 32) * u), Math.floor(((i * 61) % 32) * u), Math.ceil(u / 2), Math.ceil(u / 2)); }
    const put = (img, cx, y, k) => x.drawImage(img, Math.round(cx * u - img.width * k * u / 2), Math.round(y * u), Math.round(img.width * k * u), Math.round(img.height * k * u));
    put(SPRITES.alien.flag[0], 16, 3, 1.5);
    put(SPRITES.alien.escort[0], 6.5, 15.5, 0.9);
    put(SPRITES.alien.escort[0], 25.5, 15.5, 0.9);
    put(SPRITES.ship, 16, 21.5, 0.8);
    return c.toDataURL('image/png');
  },
};

await window.__loading();
newWave();
fit();
requestAnimationFrame(frame);
window.__loaded();
