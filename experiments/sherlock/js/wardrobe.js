// Sherlock's people, made with the Character Creator (/experiments/character-creator/).
//
//  - specFor(p, kind): a made-up person's character spec. It starts from the creator's random person
//    for their seed number (a new face and body every mystery), then takes on what the clues say: man
//    or woman, age, hair colour, the colour of their clothes, shoes to suit their soles. fitHeight() then
//    sets their height slider so they stand exactly as tall as their height clue says.
//  - traitsOf(spec, height): the other way, for a character you made in the creator: what the clues
//    can see (gender, hair colour, clothes colour, height band) read from their spec.
//  - recolour(character, p): the top's colour set exactly (the creator's own tint leaves a floor of
//    grey, so black came out mid-grey): the clothes colour is a clue, it has to read right.
//
// The wardrobe is a short, fixed list (so the offline copy is bounded, and everything is suitable for
// children): plain tops that take any colour, trousers, ordinary shoes.
import { fromSeed, upgrade, clone } from '/experiments/character-creator/js/spec.js';
import { HEIGHTS } from './mystery.js';

// hair colours as the creator draws them
export const HAIR_SPEC = { blonde: '#d6b46a', brown: '#5c3a1f', black: '#141010', red: '#a8452a', grey: '#b6b3ae' };
// clothes colours (sRGB): what the top should look like
export const COAT_SPEC = { pink: '#f2a0b8', purple: '#7a48a8', brown: '#6e4426', green: '#2f7a3a', grey: '#8c8f94', black: '#18181a', white: '#f2f0ec',
  beige: '#cdb68e', red: '#c02a26', blue: '#3466c0', yellow: '#f0c83a', orange: '#ec6a24' };
// the wardrobe
// (looked at every top with every bottom: the "crude" T-shirts and the long skirt let the trousers or
// the waistband show through at the hem, and one left a gap at the waist; these two tops and two kinds of
// trousers are clean on everyone)
const TOPS = { male: ['namuhekam_male_polo_shirt', 'toigo_basic_tucked_t-shirt'], female: ['toigo_basic_tucked_t-shirt', 'namuhekam_male_polo_shirt'] };
const BOTTOMS = { male: ['toigo_wool_pants', 'cortu_cargo_pants'], female: ['toigo_wool_pants', 'cortu_cargo_pants'] };
const HAIR_STYLES = { male: ['short01', 'short02', 'short03', 'short04', 'afro01'], female: ['long01', 'bob01', 'bob02', 'ponytail01', 'braid01', 'afro01'] };
const SHOES = { workboot: ['shoes03', 'culturalibre_male_boots'], welly: ['culturalibre_heroine_boots_1'], trainer: ['shoes05', 'shoes06'],
  smooth: ['shoes04', 'shoes01'], heel: ['cortu_t-bar', 'toigo_ballet_flats'], clog: ['shoes02'] };
// (men never wear women's shoes: a man's small heel is an ankle boot, his wellies plain boots)
const SHOES_MEN = { heel: ['toigo_ankle_boots_male'], welly: ['culturalibre_male_boots'] };
// the staff: a conductor's or captain's navy uniform, a butler's suit
const STAFF = {
  conductor: { coatHex: '#1c2848', mode: 'mix', top: 'namuhekam_male_polo_shirt', topTint: '#24365c', bottom: 'toigo_wool_pants', bottomTint: '#24365c', shoes: 'shoes04' },
  captain: { coatHex: '#f2f0ec', mode: 'mix', top: 'namuhekam_male_polo_shirt', topTint: '#f4f2ee', bottom: 'toigo_wool_pants', bottomTint: '#24365c', shoes: 'shoes04' },
  butler: { mode: 'whole', outfit: 'male_elegantsuit01', tint: 'none', shoes: 'shoes04' },
};
// every part a made-up person (or the staff) can wear: the service worker saves these for offline
export const WARDROBE = [...new Set([...TOPS.male, ...TOPS.female, ...BOTTOMS.male, ...BOTTOMS.female, ...HAIR_STYLES.male, ...HAIR_STYLES.female,
  ...Object.values(SHOES).flat(), ...Object.values(SHOES_MEN).flat(), 'male_elegantsuit01'])];

const hash = (n) => { let x = n >>> 0; x = Math.imul(x ^ (x >>> 16), 0x45d9f3b); x = Math.imul(x ^ (x >>> 16), 0x45d9f3b); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
const pickBy = (list, n) => list[Math.floor(hash(n) * list.length) % list.length];

// how tall the clue says someone is (metres)
export const BAND_K = { short: 0.94, medium: 1, tall: 1.07 };
export const heightFor = (female, band) => (female ? 1.66 : 1.78) * (BAND_K[band] || 1);
// and the band someone of a given height falls in (half way between the figures)
export function bandOf(female, h){
  const s = heightFor(female, 'short'), m = heightFor(female, 'medium'), t = heightFor(female, 'tall');
  return h < (s + m) / 2 ? 'short' : h > (m + t) / 2 ? 'tall' : 'medium';
}

// a made-up person's spec (kind: 'person' or the staff's role)
export function specFor(p, kind = 'person'){
  const s = clone(fromSeed(p.seed));
  const female = !!p.female, sex = female ? 'female' : 'male', n = p.seed;
  // man or woman (keeping the seed's own leaning, just on the right side), age
  const g = s.macro.gender;
  s.macro.gender = female ? 0 : 1; void g;     // (1.5: a man or a woman, nothing in between)
  s.macro.age = p.age || 35;
  s.macro.cup = female ? Math.min(s.macro.cup, 0.55) : 0.5;
  // hair: one of the plain styles, in the clue's colour (never bald: a hair is a clue)
  s.hair.style = pickBy(HAIR_STYLES[sex], n * 7 + 1);
  s.hair.color = HAIR_SPEC[p.hair] || HAIR_SPEC.brown;
  s.brows.color = p.hair === 'grey' ? '#7d7a76' : p.hair === 'blonde' ? '#a87b4b' : s.hair.color;
  s.beard.style = 'none'; s.outfit.hat = 'none'; s.outfit.glasses = 'none';
  // clothes: a plain top in their colour (set exactly by recolour), dark trousers
  if (STAFF[kind]){ const { coatHex, ...o } = STAFF[kind]; Object.assign(s.outfit, o); if (kind === 'butler' && female) s.outfit.outfit = 'male_elegantsuit01'; }
  else {
    s.outfit.mode = 'mix';
    s.outfit.top = pickBy(TOPS[sex], n * 7 + 2);
    s.outfit.topTint = 'none';
    s.outfit.bottom = pickBy(BOTTOMS[sex], n * 7 + 3);
    s.outfit.bottomTint = p.coat === 'black' || p.coat === 'blue' ? '#6b6e74' : '#1c1c1e';
    s.outfit.shoes = pickBy((!female && SHOES_MEN[p.sole]) || SHOES[p.sole] || SHOES.smooth, n * 7 + 4);
  }
  s.outfit.shoeTint = 'none';
  s.style.render = 'real'; s.style.cartoon = 0;
  s.name = p.name || s.name;
  return upgrade(s);
}

// ---------- reading a creator character's clue traits ----------
const HAIR_REF = { '#0e0b09': 'black', '#24170f': 'black', '#141010': 'black', '#3d2616': 'brown', '#5c3a1f': 'brown', '#7f532d': 'brown', '#a87b4b': 'blonde', '#cfa86c': 'blonde', '#e6cf9c': 'blonde',
  '#d6b46a': 'blonde', '#8e3420': 'red', '#b9572a': 'red', '#a8452a': 'red', '#7d7a76': 'grey', '#d9d6d0': 'grey', '#b6b3ae': 'grey' };
// what an untinted creator outfit looks like
const OUTFIT_COAT = {
  male_casualsuit01: 'blue', male_casualsuit02: 'blue', male_casualsuit03: 'black', male_casualsuit04: 'blue', male_casualsuit05: 'black', male_casualsuit06: 'white',
  male_elegantsuit01: 'black', male_worksuit01: 'blue', female_casualsuit01: 'white', female_casualsuit02: 'white', female_elegantsuit01: 'black', female_sportsuit01: 'white',
  aethelraed_flapper_dress: 'green', mindfront_kimono: 'orange', toigo_camisole_dress_with_full_skirt: 'purple', toigo_dress_with_tiered_skirt: 'beige',
  toigo_halter_dress_knee_length: 'red', toigo_halter_dress_with_fluted_skirt: 'brown', toigo_keyhole_neck_dress: 'grey', toigo_shift_dress: 'black',
  'toigo_female_double-breasted_suit': 'grey', toigo_female_suit: 'brown', toigo_female_suit_2: 'pink', 'toigo_male_double-breasted_suit': 'blue', toigo_male_suit_3: 'blue',
  toigo_male_suit_tie_and_jacket: 'grey', toigo_suit_with_dinner_jacket: 'black', toigo_suit_with_jacket_and_bowtie: 'grey',
  'elvs_crude_t-shirt_male': 'white', 'joepal_crude_t-shirt_female': 'white', namuhekam_male_polo_shirt: 'grey', 'toigo_basic_tucked_t-shirt': 'grey', toigo_fisherman_sweater: 'red',
};
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function nearest(hex, table){
  let best = null, bd = Infinity; const a = rgb(hex);
  for (const [k, v] of Object.entries(table)){ const b = rgb(k.startsWith('#') ? k : v); const d = (a[0] - b[0]) ** 2 * 0.3 + (a[1] - b[1]) ** 2 * 0.59 + (a[2] - b[2]) ** 2 * 0.11; if (d < bd){ bd = d; best = k.startsWith('#') ? v : k; } }
  return best;
}
export function traitsOf(specIn, height){
  const s = upgrade(specIn), female = s.macro.gender < 0.5;
  const hair = !s.hair.style || s.hair.style === 'none' ? 'none' : HAIR_REF[s.hair.color] || nearest(s.hair.color, HAIR_REF);
  const top = s.outfit.mode === 'mix' ? s.outfit.top : s.outfit.outfit, tint = s.outfit.mode === 'mix' ? s.outfit.topTint : s.outfit.tint;
  const coat = tint && tint !== 'none' ? nearest(tint, COAT_SPEC) : OUTFIT_COAT[top] || 'grey';
  return { female, age: Math.round(s.macro.age), hair, coat, height: bandOf(female, height), heightM: height };
}
export const heightWord = (b) => HEIGHTS[b];

// ---------- exact clothes colours ----------
// each top's own colour underneath (sRGB average of its texture): the colour asked for is divided by it
const TOP_BASE = { 'elvs_crude_t-shirt_male': '#a5a5a5', 'joepal_crude_t-shirt_female': '#a0a0a0', namuhekam_male_polo_shirt: '#919191', 'toigo_basic_tucked_t-shirt': '#9a9a9a' };
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
export function recolour(character, p){
  const top = character.spec && character.spec.outfit.mode === 'mix' ? character.spec.outfit.top : null;
  const hex = p.coatHex || COAT_SPEC[p.coat];
  if (!top || !TOP_BASE[top] || !hex) return;
  const want = rgb(hex).map(lin), base = rgb(TOP_BASE[top]).map(lin);
  character.root.traverse((m) => {
    if (m.isMesh && m.name === 'top:' + top && m.material && m.material.color) m.material.color.setRGB(...want.map((v, i) => Math.min(4, v / base[i])));
  });
}
export const staffColour = (kind) => (STAFF[kind] && STAFF[kind].coatHex) || null;
