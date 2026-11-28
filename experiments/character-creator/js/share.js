// Moving a character to another device without typing: a QR code of a link to the designer with the
// character's code in it (#c=CC2-…). Point any phone's camera at it and the link opens the designer
// with that person; or scan it from inside the designer (📷 Scan). Also the system share sheet.
import qrcode from '../lib/qrcode.js';

export function linkFor(code){ return location.origin + '/experiments/character-creator/#c=' + code; }

// the code (or seed number) inside some scanned or pasted text, or null
export function codeIn(text){
  const t = String(text || '').trim();
  const m = t.match(/CC2-[A-Za-z0-9_-]+/);
  if (m) return m[0];
  const n = t.match(/#c=(\d{1,6})\b/) || t.match(/^#?(\d{1,6})$/);
  return n ? n[1] : null;
}

// a QR code as a canvas: black squares on white with the quiet margin round it scanners need
export function qrCanvas(text, size = 320){
  const q = qrcode(0, 'M');
  q.addData(text, 'Byte');
  q.make();
  const n = q.getModuleCount(), quiet = 4, cell = Math.max(2, Math.floor(size / (n + quiet * 2)));
  const c = document.createElement('canvas'); c.width = c.height = cell * (n + quiet * 2);
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#000';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) g.fillRect((x + quiet) * cell, (y + quiet) * cell, cell, cell);
  return c;
}

// ---------- scanning with the camera ----------
// A full-screen camera view with a frame to aim at; resolves with the scanned text, or null if
// cancelled (or there's no camera).
let jsQR = null;
async function decoder(){
  if ('BarcodeDetector' in window){
    try {
      const formats = await window.BarcodeDetector.getSupportedFormats();
      if (formats.includes('qr_code')){ const d = new window.BarcodeDetector({ formats: ['qr_code'] }); return async (video) => { const r = await d.detect(video); return r.length ? r[0].rawValue : null; }; }
    } catch (e) { /* fall back to jsQR */ }
  }
  if (!jsQR){ await import('../lib/jsQR.js'); jsQR = self.jsQR; }
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
  return async (video) => {
    const w = video.videoWidth, h = video.videoHeight; if (!w || !h) return null;
    const s = Math.min(1, 720 / Math.max(w, h)); c.width = Math.round(w * s); c.height = Math.round(h * s);
    g.drawImage(video, 0, 0, c.width, c.height);
    const r = jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'dontInvert' });
    return r ? r.data : null;
  };
}
export const canScan = () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
export function scan(){
  return new Promise(async (resolve) => {
    const ov = document.createElement('div');
    ov.id = 'scan';
    ov.innerHTML = '<video playsinline muted></video><div class="scan-frame"></div><div class="scan-text">Point the camera at a character\'s QR code</div><button class="scan-x" type="button">Cancel</button>';
    document.body.appendChild(ov);
    const video = ov.querySelector('video');
    let stream = null, done = false;
    const finish = (v) => {
      if (done) return; done = true;
      if (stream) for (const t of stream.getTracks()) t.stop();
      ov.remove(); resolve(v);
    };
    ov.querySelector('.scan-x').onclick = () => finish(null);
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      video.srcObject = stream; await video.play();
      const detect = await decoder();
      const loop = async () => {
        if (done) return;
        try { const t = await detect(video); if (t && codeIn(t)) return finish(t); } catch (e) { /* try the next frame */ }
        setTimeout(loop, 150);
      };
      loop();
    } catch (e) {
      ov.querySelector('.scan-text').textContent = 'No camera here (or it was not allowed). You can also point your phone\'s own camera app at the code.';
    }
  });
}
