/* Service worker for Sherlock: the game works offline (on an iPad from the home screen, in a headset
   with no Wi-Fi) once it has been opened online. Copied from My Animal Farm's.

   - It is registered as sw.js?v=<version> at the very top of the page (not after it has loaded: closing
     a slow first start early used to leave nothing saved). A new version means a new worker, which
     saves that version's files in its own cache.
   - On install it saves the page and every file of this version, under exactly the addresses the page
     asks for (scripts and models carry ?v=<version>), plus a marker the title screen checks.
   - Scripts, three.js, the Character Creator's people, icons: from the saved copy first (instant, and a bad connection
     can't hang the start), the network only if missing. They can't be stale: the address has the version.
   - The page: from the network first so an update arrives, falling back to the saved copy when
     offline or after 3 seconds. */
var V = new URL(self.location.href).searchParams.get('v') || '0';
var CACHE = 'sherlock-' + V;
var BASE = '/experiments/sherlock/';
var READY = BASE + '__offline-ready__';
var VERSIONED = ['lib/three.core.min.js', 'lib/three.module.min.js', 'lib/addons/BufferGeometryUtils.js',
  'js/audio.js', 'js/case.js', 'js/cast.js', 'js/evidence.js', 'js/game.js', 'js/locations.js', 'js/main.js', 'js/mystery.js', 'js/people.js', 'js/train.js', 'js/ui.js', 'js/util.js', 'js/wardrobe.js'];
// The people are made by the Character Creator: its code and the data the cast wears (at the creator's
// own version, CC_V: keep it the same as _experiments/character-creator.html and the page's import map).
// CC_DATA is written by _tools/sherlock/creator-files.py from the wardrobe (js/wardrobe.js). Anything
// else of the creator's that a mystery asks for (your own creator characters' clothes) is saved the
// first time it's fetched.
var CC_V = '1.8';
var CC_BASE = '/experiments/character-creator/';
var CC_JS = ['js/character.js', 'js/embed.js', 'js/mh.js', 'js/looks.js', 'js/spec.js', 'js/util.js', 'js/prochair.js', 'js/share.js', 'lib/qrcode.js', 'lib/jsQR.js'];
var CC_DATA = [
  'base.bin', 'manifest.json', 'parts/bottom-cortu_cargo_pants.bin', 'parts/bottom-toigo_wool_pants.bin',
  'parts/brows-eyebrow001.bin', 'parts/brows-eyebrow002.bin', 'parts/brows-eyebrow003.bin', 'parts/brows-eyebrow004.bin',
  'parts/brows-eyebrow005.bin', 'parts/brows-eyebrow006.bin', 'parts/brows-eyebrow007.bin', 'parts/brows-eyebrow008.bin',
  'parts/brows-eyebrow009.bin', 'parts/brows-eyebrow010.bin', 'parts/brows-eyebrow011.bin', 'parts/brows-eyebrow012.bin',
  'parts/eyes-eyes.bin', 'parts/hair-afro01.bin', 'parts/hair-bob01.bin', 'parts/hair-bob02.bin',
  'parts/hair-braid01.bin', 'parts/hair-long01.bin', 'parts/hair-ponytail01.bin', 'parts/hair-short01.bin',
  'parts/hair-short02.bin', 'parts/hair-short03.bin', 'parts/hair-short04.bin', 'parts/lashes-eyelashes01.bin',
  'parts/lashes-eyelashes02.bin', 'parts/lashes-eyelashes03.bin', 'parts/lashes-eyelashes04.bin', 'parts/outfit-male_elegantsuit01.bin',
  'parts/shoes-cortu_t-bar.bin', 'parts/shoes-culturalibre_heroine_boots_1.bin', 'parts/shoes-culturalibre_male_boots.bin', 'parts/shoes-shoes01.bin',
  'parts/shoes-shoes02.bin', 'parts/shoes-shoes03.bin', 'parts/shoes-shoes04.bin', 'parts/shoes-shoes05.bin',
  'parts/shoes-shoes06.bin', 'parts/shoes-toigo_ankle_boots_male.bin', 'parts/shoes-toigo_ballet_flats.bin', 'parts/teeth-teeth.bin',
  'parts/tongue-tongue.bin', 'parts/top-namuhekam_male_polo_shirt.bin', 'parts/top-toigo_basic_tucked_t-shirt.bin', 'targets.bin',
  'tex/bottom-cortu_cargo_pants-map.webp', 'tex/bottom-toigo_wool_pants-map.webp', 'tex/brows-eyebrow001-map.webp', 'tex/brows-eyebrow002-map.webp',
  'tex/brows-eyebrow003-map.webp', 'tex/brows-eyebrow004-map.webp', 'tex/brows-eyebrow005-map.webp', 'tex/brows-eyebrow006-map.webp',
  'tex/brows-eyebrow007-map.webp', 'tex/brows-eyebrow008-map.webp', 'tex/brows-eyebrow009-map.webp', 'tex/brows-eyebrow010-map.webp',
  'tex/brows-eyebrow011-map.webp', 'tex/brows-eyebrow012-map.webp', 'tex/eye-blue.webp', 'tex/eye-bluegreen.webp',
  'tex/eye-brown.webp', 'tex/eye-brownlight.webp', 'tex/eye-deepblue.webp', 'tex/eye-green.webp',
  'tex/eye-grey.webp', 'tex/eye-ice.webp', 'tex/eye-lightblue.webp', 'tex/eyes-eyes-map.webp',
  'tex/hair-afro01-map.webp', 'tex/hair-bob01-map.webp', 'tex/hair-bob02-map.webp', 'tex/hair-braid01-map.webp',
  'tex/hair-long01-map.webp', 'tex/hair-ponytail01-map.webp', 'tex/hair-short01-map.webp', 'tex/hair-short02-map.webp',
  'tex/hair-short03-map.webp', 'tex/hair-short04-map.webp', 'tex/lashes-eyelashes01-map.webp', 'tex/lashes-eyelashes02-map.webp',
  'tex/lashes-eyelashes03-map.webp', 'tex/lashes-eyelashes04-map.webp', 'tex/outfit-male_elegantsuit01-map.webp', 'tex/shoes-cortu_t-bar-map.webp',
  'tex/shoes-culturalibre_heroine_boots_1-map.webp', 'tex/shoes-culturalibre_male_boots-map.webp', 'tex/shoes-shoes01-map.webp', 'tex/shoes-shoes02-map.webp',
  'tex/shoes-shoes03-map.webp', 'tex/shoes-shoes04-map.webp', 'tex/shoes-shoes05-map.webp', 'tex/shoes-shoes06-map.webp',
  'tex/shoes-toigo_ankle_boots_male-map.webp', 'tex/shoes-toigo_ballet_flats-map.webp', 'tex/skin-middleage_african_female.webp', 'tex/skin-middleage_african_male.webp',
  'tex/skin-middleage_asian_female.webp', 'tex/skin-middleage_asian_male.webp', 'tex/skin-middleage_caucasian_female.webp', 'tex/skin-middleage_caucasian_male.webp',
  'tex/skin-old_african_female.webp', 'tex/skin-old_african_male.webp', 'tex/skin-old_asian_female.webp', 'tex/skin-old_asian_male.webp',
  'tex/skin-old_caucasian_female.webp', 'tex/skin-old_caucasian_male.webp', 'tex/skin-young_african_female.webp', 'tex/skin-young_african_male.webp',
  'tex/skin-young_asian_female.webp', 'tex/skin-young_asian_male.webp', 'tex/skin-young_caucasian_female.webp', 'tex/skin-young_caucasian_female2.webp',
  'tex/skin-young_caucasian_male.webp', 'tex/skin-young_caucasian_male2.webp', 'tex/teeth-teeth-map.webp', 'tex/tongue-tongue-map.webp',
  'tex/top-namuhekam_male_polo_shirt-map.webp', 'tex/top-toigo_basic_tucked_t-shirt-map.webp'];
var STATIC = ['manifest.json', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];
var ASSETS = [BASE].concat(VERSIONED.map(function (f) { return BASE + f + '?v=' + V; }), STATIC.map(function (f) { return BASE + f; }),
  CC_JS.map(function (f) { return CC_BASE + f + '?v=' + CC_V; }), CC_DATA.map(function (f) { return CC_BASE + 'data/' + f + '?v=' + CC_V; }));

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      // every file, past the browser's HTTP cache; the marker only goes in if all of them made it
      return Promise.all(ASSETS.map(function (a) {
        return fetch(a, { cache: 'reload' }).then(function (res) { if (!res.ok) throw new Error(a); return c.put(a, res); });
      })).then(function () { return c.put(READY, new Response(V)); });
    }).catch(function () { /* partly saved: the fetch handler fills in the rest as the page loads */ })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k.indexOf('sherlock-') === 0 && k !== CACHE; })
                             .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function fromNetwork(c, req, key){
  return fetch(req, { cache: 'no-store' }).then(function (res) {
    if (res && res.ok) c.put(key, res.clone());
    return res;
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin || (url.pathname.indexOf(BASE) !== 0 && url.pathname.indexOf(CC_BASE) !== 0)) return;
  var page = url.pathname.indexOf(BASE) === 0 && (req.mode === 'navigate' || url.pathname === BASE || url.pathname === BASE + 'index.html');
  e.respondWith(caches.open(CACHE).then(function (c) {
    if (page){
      // network first (3 seconds at most), then the saved page
      var net = fromNetwork(c, BASE, BASE);
      var slow = new Promise(function (resolve) { setTimeout(resolve, 3000); });
      return Promise.race([net.catch(function () {}), slow]).then(function (res) {
        if (res && res.ok) return res;
        return c.match(BASE).then(function (hit) { return hit || net; });
      });
    }
    // everything else: the saved copy of exactly this address first, then the network
    var key = url.pathname + url.search;
    return c.match(key).then(function (hit) {
      return hit || fromNetwork(c, req, key).catch(function () { return c.match(url.pathname); });
    });
  }));
});
