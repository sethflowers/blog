// Dive Swarm's sounds, all synthesised with WebAudio (no files): the shot, hits, the diving whistle,
// the ship blowing up, the low hum of the swarm, and a little start tune.
let ac = null, master = null, on = true, hum = null;
export function setSound(v){ on = v; if (master) master.gain.value = v ? 0.6 : 0; }
export function unlock(){
  try {
    if (!ac){
      ac = new (window.AudioContext || window.webkitAudioContext)();
      master = ac.createGain(); master.gain.value = on ? 0.6 : 0; master.connect(ac.destination);
    }
    if (ac.state === 'suspended') ac.resume();
  } catch (e) {}
}
const ok = () => ac && master && ac.state !== 'closed';
let noiseBuf = null;
function noise(){
  if (!noiseBuf){
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ac.createBufferSource(); s.buffer = noiseBuf; return s;
}
function tone(type, f0, f1, dur, vol, when = 0){
  const t = ac.currentTime + when, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function crash(dur, vol, f0, f1){
  const t = ac.currentTime, n = noise(), f = ac.createBiquadFilter(), g = ac.createGain();
  f.type = 'lowpass'; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(f).connect(g).connect(master); n.start(t, Math.random()); n.stop(t + dur + 0.02);
}

export function shoot(){ if (!ok()) return; try { tone('square', 1700, 380, 0.16, 0.09); tone('sawtooth', 900, 200, 0.12, 0.04); } catch (e) {} }
export function hit(big){ if (!ok()) return; try { crash(big ? 0.55 : 0.3, 0.5, 5000, 300); tone('square', big ? 600 : 420, 60, big ? 0.4 : 0.22, 0.12); } catch (e) {} }
export function shipBoom(){ if (!ok()) return; try { crash(1.6, 0.7, 3000, 80); tone('sawtooth', 300, 30, 1.2, 0.16); } catch (e) {} }
// the falling whistle a bug makes when it peels off to dive
export function dive(){
  if (!ok()) return;
  try {
    const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(1500, t); o.frequency.exponentialRampToValueAtTime(260, t + 1.6);
    lfo.frequency.value = 14; lg.gain.value = 40; lfo.connect(lg).connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.06, t + 0.08); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    o.connect(g).connect(master); o.start(t); lfo.start(t); o.stop(t + 1.65); lfo.stop(t + 1.65);
  } catch (e) {}
}
export function extraLife(){ if (!ok()) return; try { [880, 1175, 1568, 1175, 1568].forEach((f, i) => tone('square', f, f, 0.09, 0.07, i * 0.09)); } catch (e) {} }
export function startTune(){
  if (!ok()) return;
  try {
    const notes = [523, 659, 784, 659, 880, 784, 659, 523, 587, 698, 880, 1047];
    notes.forEach((f, i) => { tone('square', f, f * 0.99, 0.13, 0.06, i * 0.14); tone('triangle', f / 2, f / 2, 0.13, 0.08, i * 0.14); });
  } catch (e) {}
}
export function waveClear(){ if (!ok()) return; try { [784, 988, 1175, 1568].forEach((f, i) => tone('triangle', f, f, 0.16, 0.1, i * 0.12)); } catch (e) {} }
// the swarm's low warble, on while you play; it speeds up as the swarm thins out
export function humOn(){
  if (!ok() || hum) return;
  try {
    const o = ac.createOscillator(), o2 = ac.createOscillator(), lfo = ac.createOscillator(), lg = ac.createGain(), g = ac.createGain();
    o.type = 'triangle'; o.frequency.value = 98; o2.type = 'triangle'; o2.frequency.value = 147;
    lfo.type = 'sine'; lfo.frequency.value = 2.2; lg.gain.value = 0.018;
    g.gain.value = 0.022; lfo.connect(lg).connect(g.gain);
    o.connect(g); o2.connect(g); g.connect(master); o.start(); o2.start(); lfo.start();
    hum = { o, o2, lfo, g };
  } catch (e) {}
}
export function humRate(f){ if (hum) try { hum.lfo.frequency.value = 2 + f * 6; } catch (e) {} }
export function humOff(){
  if (!hum) return;
  try { hum.o.stop(); hum.o2.stop(); hum.lfo.stop(); hum.g.disconnect(); } catch (e) {}
  hum = null;
}
