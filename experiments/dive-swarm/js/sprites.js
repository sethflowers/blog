// Dive Swarm's pixel art and arcade font, drawn once into little canvases and reused every frame.
// Everything is original: each sprite is a grid of letters, each letter a colour from its palette.

function grid(rows, pal){
  const h = rows.length, w = Math.max(...rows.map((r) => r.length));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  rows.forEach((r, j) => { for (let i = 0; i < r.length; i++){ const col = pal[r[i]]; if (col){ x.fillStyle = col; x.fillRect(i, j, 1, 1); } } });
  return c;
}

// ---- the swarm: two wing frames each, drawn nose down (towards the player) ----
const ART = {
  drone: {   // green beetle with yellow wings
    pal: { a: '#ffd23a', b: '#22c55e', c: '#ff3b3b' },
    f: [[
      'a..........a',
      'aa...bb...aa',
      '.aa.bbbb.aa.',
      '..abbccbba..',
      '..abbbbbba..',
      '...abbbba...',
      '....a..a....',
      '...a....a...',
    ], [
      '............',
      '.....bb.....',
      '....bbbb....',
      '.aaabccbaaa.',
      'aa.abbbba.aa',
      'a...abba...a',
      '....a..a....',
      '.....aa.....',
    ]],
  },
  mid: {     // magenta mite with feelers
    pal: { a: '#9be7ff', b: '#e0399a', c: '#ffffff' },
    f: [[
      '..a......a..',
      '...a....a...',
      '..bbbbbbbb..',
      '.bbcbbbbcbb.',
      'abbbbbbbbbba',
      'a.bb.bb.bb.a',
      'a..b....b..a',
    ], [
      '...a....a...',
      '...a....a...',
      '..bbbbbbbb..',
      '.bbcbbbbcbb.',
      '.bbbbbbbbbb.',
      '..bb.bb.bb..',
      '.b..b..b..b.',
    ]],
  },
  escort: {  // orange crab with white pincers
    pal: { a: '#ffffff', b: '#ff7a1a', c: '#2a3aff' },
    f: [[
      'aa........aa',
      'a.a......a.a',
      '...abbbba...',
      '..bbcbbcbb..',
      '.abbbbbbbba.',
      'a..bb..bb..a',
      '..b......b..',
    ], [
      '............',
      'aa........aa',
      'a.aabbbbaa.a',
      '..bbcbbcbb..',
      '.abbbbbbbba.',
      '..abb..bba..',
      '.a........a.',
    ]],
  },
  flag: {    // the queen: white with a gold crown
    pal: { a: '#ff2a2a', b: '#f2f2f2', c: '#ffd23a' },
    f: [[
      '...c..c..c...',
      '...cc.c.cc...',
      '....ccccc....',
      '..bbbbbbbbb..',
      '.bbabbbbbabb.',
      'bbbbbbbbbbbbb',
      'b..bb.b.bb..b',
      'b...b...b...b',
    ], [
      '...c..c..c...',
      '...cc.c.cc...',
      '....ccccc....',
      '..bbbbbbbbb..',
      '.bbabbbbbabb.',
      '.bbbbbbbbbbb.',
      '..bb..b..bb..',
      '..b...b...b..',
    ]],
  },
};

const SHIP = grid([
  '.......w.......',
  '......www......',
  '......wbw......',
  '.....wwbww.....',
  '.....wwwww.....',
  '..r..wwwww..r..',
  '..r.wwwwwww.r..',
  '.rrwwwwwwwwwrr.',
  '.rwwwrwwwrwwwr.',
  'rrww.rrwrr.wwrr',
  'rr...r.w.r...rr',
  '.....r...r.....',
], { w: '#e8e8f0', b: '#3aa0ff', r: '#ff3030' });

const MINI_SHIP = grid([
  '...w...',
  '..wbw..',
  '.rwwwr.',
  'rwwwwwr',
  'r.r.r.r',
], { w: '#e8e8f0', b: '#3aa0ff', r: '#ff3030' });

const FLAG = grid([
  'rrrrw',
  'rrrrw..',
  'rrw....',
  'w......',
  'w......',
  'w......',
].map((r) => r.padEnd(7, '.')), { r: '#ff3030', w: '#ffd23a' });
const BIG_FLAG = grid([
  'bbbbbbw',
  'bbbbbbw',
  'bbbbw..',
  'bbw....',
  'w......',
  'w......',
  'w......',
], { b: '#3aa0ff', w: '#ffd23a' });

// explosions: rings of sparks that grow and fade (made by code, four frames each)
function burst(size, cols, frames, seed){
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const out = [];
  const pts = [];
  for (let i = 0; i < 26; i++) pts.push({ a: rnd() * Math.PI * 2, r: 0.35 + rnd() * 0.65, c: Math.floor(rnd() * cols.length) });
  for (let f = 0; f < frames; f++){
    const c = document.createElement('canvas'); c.width = c.height = size;
    const x = c.getContext('2d'), m = size / 2, R = (size / 2 - 1) * (f + 1) / frames;
    if (f === 0){ x.fillStyle = cols[0]; x.fillRect(m - 2, m - 2, 4, 4); }
    pts.forEach((p, i) => {
      if (f === frames - 1 && i % 2) return;
      const px = Math.round(m + Math.cos(p.a) * R * p.r), py = Math.round(m + Math.sin(p.a) * R * p.r);
      x.fillStyle = cols[(p.c + f) % cols.length]; x.fillRect(px, py, f < 2 ? 2 : 1, f < 2 ? 2 : 1);
    });
    out.push(c);
  }
  return out;
}

export const SPRITES = {
  alien: Object.fromEntries(Object.entries(ART).map(([k, v]) => [k, v.f.map((rows) => grid(rows, v.pal))])),
  ship: SHIP, miniShip: MINI_SHIP, flag: FLAG, bigFlag: BIG_FLAG,
  boom: burst(16, ['#ffffff', '#ffd23a', '#ff7a1a', '#ff3030'], 4, 7),
  shipBoom: burst(28, ['#ffffff', '#ff3030', '#ffd23a', '#3aa0ff'], 5, 11),
};

// ---- 5x7 arcade font: each row is 5 bits, 16 = leftmost pixel ----
const FONT = {
  '0': [14, 17, 19, 21, 25, 17, 14], '1': [4, 12, 4, 4, 4, 4, 14], '2': [14, 17, 1, 2, 4, 8, 31], '3': [31, 2, 4, 2, 1, 17, 14],
  '4': [2, 6, 10, 18, 31, 2, 2], '5': [31, 16, 30, 1, 1, 17, 14], '6': [6, 8, 16, 30, 17, 17, 14], '7': [31, 1, 2, 4, 8, 8, 8],
  '8': [14, 17, 17, 14, 17, 17, 14], '9': [14, 17, 17, 15, 1, 2, 12],
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [28, 18, 17, 17, 17, 18, 28],
  E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17], N: [17, 17, 25, 21, 19, 17, 17], O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 21, 10], X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 17, 10, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
  '-': [0, 0, 0, 31, 0, 0, 0], '.': [0, 0, 0, 0, 0, 12, 12], '!': [4, 4, 4, 4, 4, 0, 4], ':': [0, 12, 12, 0, 12, 12, 0],
  '=': [0, 0, 31, 0, 31, 0, 0], '?': [14, 17, 1, 2, 4, 0, 4], "'": [4, 4, 8, 0, 0, 0, 0],
};
export const CHAR_W = 7;   // advance: 5 pixels and 2 of space, so 32 characters across the 224-pixel screen
const glyphs = new Map();
function glyph(ch, col){
  const key = ch + col;
  let c = glyphs.get(key);
  if (!c){
    c = document.createElement('canvas'); c.width = 5; c.height = 7;
    const x = c.getContext('2d'); x.fillStyle = col;
    (FONT[ch] || []).forEach((bits, j) => { for (let i = 0; i < 5; i++) if (bits & (16 >> i)) x.fillRect(i, j, 1, 1); });
    glyphs.set(key, c);
  }
  return c;
}
export function textWidth(s){ return s.length * CHAR_W - 2; }
// align: 'left' (x is the left edge), 'center', 'right' (x is the right edge)
export function drawText(ctx, s, x, y, col = '#ffffff', align = 'left'){
  s = String(s).toUpperCase();
  if (align === 'center') x -= Math.floor(textWidth(s) / 2);
  else if (align === 'right') x -= textWidth(s);
  for (let i = 0; i < s.length; i++) if (s[i] !== ' ') ctx.drawImage(glyph(s[i], col), x + i * CHAR_W, y);
}
