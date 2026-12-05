// What we know about each building: what it's for, when it was built, how it looks (colour, roof,
// storeys), whether you can go inside, and a few words for its sign and the Places list. Keyed by the
// OpenStreetMap name. Sources are in _plans/peddie.md; "unknown" stays unknown rather than guessed.
//
// style: wall texture; roof: 'gable' | 'hip' | 'flat' | 'mansard'; lv: storeys; tint: roof colour name.
// since: the year it was built (anything newer than the game's year is left out); y1982: what was
// different in the 1980s (name, words, look), laid over the rest when the game is set in 1982.

export const INFO = {
  'Ayer Memorial Chapel': { kind: 'chapel', title: 'Ayer Memorial Chapel', style: 'brick_colonial', roof: 'gable', lv: 1, storey: 9, enter: true, special: 'chapel',
    blurb: 'Dedicated in 1951 as a memorial to the Second World War, replacing the chapel inside Wilson Hall. Red brick with tall white-framed windows, a portico of tall white columns and a white steeple. The altar wall carries the symbols of many faiths.', since: 1951 },
  'Caspersen Campus Center': { kind: 'dining', title: 'Caspersen Campus Center (Dining Hall)', style: 'brick_windows', roof: 'flat', lv: 2, storey: 4.2, enter: true, special: 'dining',
    blurb: 'The dining hall today, with the Grille, the school store and the Masland Room. In 1989 Annenberg money paid for an addition to the dining hall; before 1978 meals were in Wilson Hall.', since: null,
    y1982: { title: 'Dining Hall', blurb: 'The dining hall in 1982, as the class of 1982 photographed it: big white globe lamps under a dark ceiling, green tile, a wall of windows onto the trees, white tables and orange chairs. Meals moved here from Wilson Hall, which came down in 1978.' } },
  'Annenberg Hall': { kind: 'academic', title: 'Annenberg Hall', style: 'brick_windows', roof: 'flat', lv: 4, special: 'temple',
    blurb: 'Built 1923–25 as Memorial Hall, renamed in 1992. A Roman-temple front of four Corinthian columns under a pediment. Offices, classrooms, admission, and the Annenberg Library behind.', since: 1925,
    y1982: { title: 'Memorial Hall', blurb: 'Built 1923–25 as a memorial to the First World War (it became Annenberg Hall in 1992). A Roman-temple front of four Corinthian columns under a pediment. Offices and classrooms.' } },
  'The Walter and Leonore Annenberg Science Center': { kind: 'academic', title: 'Annenberg Science Center', style: 'brick_tan', roof: 'flat', lv: 3,
    blurb: 'Brick, glass and zinc, finished in 2005 on the site of the Mills Memorial Gymnasium (1950–2004).', since: 2005,
    // in 1982 the gym stood here. Its real outline isn't known: this uses the science center's
    y1982: { title: 'Mills Memorial Gymnasium', style: 'brick_windows', roof: 'flat', lv: 1, storey: 8, since: 1950,
      blurb: 'The gymnasium from 1950 until 2004, when it made way for the Annenberg Science Center. (Its outline here is the science center\'s: the gym\'s own shape is not known yet.)' } },
  'Caspersen History House': { kind: 'academic', title: 'Caspersen History House', style: 'brick_windows', roof: 'hip', lv: 2,
    blurb: 'Built in 1964 as the Caspersen Science Center, with a planetarium. History classrooms since the new science center opened.', since: 1964,
    y1982: { title: 'Caspersen Science Center', blurb: 'The science center, built in 1964, with a planetarium. (Today it is the Caspersen History House.)' } },
  'Geiger Reeves Hall': { kind: 'academic', title: 'Geiger Reeves Hall', style: 'brick_windows', roof: 'gable', lv: 2,
    blurb: 'Built in 1904 as the first gymnasium, with a pool downstairs. A theatre once Mills Gym opened in 1950.', since: 1904 },
  'Swig Arts Center': { kind: 'academic', title: 'Swig Arts Center', style: 'brick_windows', roof: 'gable', lv: 2,
    blurb: 'The arts center, finished in 1989 and added to in 2022.', since: 1989 },
  'Longstreet Hall': { kind: 'academic', title: 'Longstreet Hall', style: 'brick_dark', roof: 'hip', lv: 2, special: 'dome',
    blurb: 'The oldest building on campus: built in 1889 as the library, with an observatory (the green dome) added in 1890. Later the student center.', since: 1889 },
  'Coates-Coleman Alumni House': { kind: 'academic', title: 'Coates-Coleman Alumni House', style: 'brick_windows', roof: 'hip', lv: 3,
    blurb: 'Built in the 1950s as the Annenberg Library: the library in the 1980s. The school archives are on the top floor.', since: 1952,
    y1982: { title: 'The Library (Coates-Coleman)', blurb: 'The school library in the 1980s, built in the 1950s. (Today it is the Coates-Coleman Alumni House.)' } },
  'Roberson Hall': { kind: 'academic', title: 'Roberson Hall', style: 'brick_windows', roof: 'hip', lv: 2,
    blurb: 'Built in 1918 as the Roberson Infirmary. Later the college counseling office.', since: 1918 },
  'Hensle Health Center': { kind: 'academic', title: 'Hensle Health Center', style: 'brick_windows', roof: 'gable', lv: 2, blurb: 'The health center: two exam rooms and eight beds.', since: null },
  "Ian H. Graham '50 Athletic Center": { kind: 'athletic', title: "Ian H. Graham '50 Athletic Center", style: 'gym_1971', roof: 'flat', lv: 1, storey: 10, bay: 8,
    blurb: 'The athletic center by the fields. An athletic center was first built here in 1971: low brick walls, deep dark windows and a big brown metal roof, as in the 1982 photos.', since: 1971 },
  // dorms
  'Coleman Dormitory': { kind: 'dorm', title: 'Coleman', style: 'brick_windows', roof: 'flat', lv: 3, enter: true, blurb: 'Dormitory, built in 1912.', since: 1912 },
  'Trask Dormitory': { kind: 'dorm', title: 'Trask', style: 'brick_windows', roof: 'flat', lv: 3, enter: true, blurb: 'Dormitory, built in 1914.', since: 1914 },
  'Avery Dormitory': { kind: 'dorm', title: 'Avery', style: 'brick_windows', roof: 'flat', lv: 3, enter: true, blurb: 'Dormitory, built in 1920.', since: 1920 },
  'Austen Colgate Hall': { kind: 'dorm', title: 'Austen Colgate', style: 'brick_windows', roof: 'flat', lv: 3, enter: true, blurb: 'Dormitory, built in 1928.', since: 1928 },
  'Masters House': { kind: 'dorm', title: 'Masters House', style: 'brick_windows', roof: 'hip', lv: 3, enter: true, special: 'cupola', blurb: 'The largest dormitory, built in 1967. Grey hip roof with a white cupola.', since: 1967 },
  'Potter Dormitory': { kind: 'dorm', title: 'Potter', style: 'brick_windows', roof: 'gable', lv: 3, enter: true, blurb: 'Dormitory.', since: null },
  'Potter North Dormitory': { kind: 'dorm', title: 'Potter North', style: 'brick_windows', roof: 'gable', lv: 3, enter: true, blurb: 'Dormitory: orange-red brick, steep grey gables.', since: null },
  'Potter South Dormitory': { kind: 'dorm', title: 'Potter South', style: 'brick_windows', roof: 'gable', lv: 3, enter: true, blurb: 'Dormitory: orange-red brick, steep grey gables.', since: null },
  'Mariboe Dormitory': { kind: 'dorm', title: 'Mariboe', style: 'brick_windows', roof: 'gable', lv: 3, enter: true, blurb: 'Dormitory: brick with gables.', since: null },
  'Freda Caspersen Dormitory': { kind: 'dorm', title: 'Freda Caspersen', style: 'brick_windows', roof: 'gable', lv: 3, enter: true, blurb: 'Dormitory.', since: null },
  // faculty houses on South Main Street
  'Octagon House': { kind: 'house', title: 'Octagon House', style: 'clapboard_white', roof: 'flat', lv: 2, special: 'octagon',
    blurb: 'Built in 1857 and bought by Peddie in 1896: one of the few eight-sided houses left in New Jersey, with a wraparound porch.', since: 1857 },
  'Kalomathia House': { kind: 'house', title: 'Kalomathia', style: 'clapboard_cream', roof: 'gable', lv: 2, blurb: 'Faculty house: once the Ward farmhouse.', since: null },
  'Swetland House': { kind: 'house', title: 'Swetland House', style: 'clapboard_cream', roof: 'gable', lv: 2, porch: true, blurb: 'Faculty house: a cream Victorian with a porch.', since: null },
  'Deats House': { kind: 'house', title: 'Deats House', style: 'clapboard_yellow', roof: 'gable', lv: 2, porch: true, blurb: 'Faculty house on South Main Street.', since: null },
  'Stults House': { kind: 'house', title: 'Stults House (337 South Main Street)', style: 'clapboard_white', roof: 'gable', lv: 2, special: 'queenanne', colour: 'lavender',
    blurb: '337 South Main Street, a Queen Anne house: a big front gable, a round bay in fish-scale shingles, a porch with turned posts and a white railing. Lavender today.', since: null,
    // number 337 (the user's photo shows a house on its right today, one of the two that weren't there in
    // the 1980s, so this is the next one north). Drawn from that photo. As remembered from the 1980s: a driveway on the right
    // side going back to a detached garage behind the house, with a parking bay off its left side,
    // halfway up, along the back of the house
    y1982: { drive: true, colour: 'yellow', blurb: '337 South Main Street, a Queen Anne house, pale yellow all over in the 1980s with red shingles at the peak of the big gable. A driveway runs up the right side to a garage at the back, with a parking bay off it behind the house. There were no houses between here and the corner house at Etra Road.' } },
  'Rivenburg House': { kind: 'house', title: 'Rivenburg House', style: 'clapboard_green', roof: 'gable', lv: 2, porch: true, blurb: 'Faculty house at the corner of South Main Street and Etra Road.', since: null },
  // town
  'Old Hights Brewing Company': { kind: 'town', style: 'shopfront', roof: 'flat', lv: 2, blurb: 'Brewery on West Ward Street.' },
  'Tavern on the Lake': { kind: 'town', style: 'shopfront', roof: 'flat', lv: 2, blurb: 'By the lake at the bottom of Main Street.' },
  'Wells Fargo': { kind: 'town', style: 'brick_dark', roof: 'flat', lv: 2 },
  '1st Constitution Bank': { kind: 'town', style: 'brick_dark', roof: 'flat', lv: 1 },
  'East Windsor/Hightstown Postal Office': { kind: 'town', style: 'brick_dark', roof: 'flat', lv: 1, title: 'Post Office' },
  'Hightstown Fire Department': { kind: 'town', style: 'brick_dark', roof: 'flat', lv: 2 },
  'Hightstown Police Department': { kind: 'town', style: 'brick_dark', roof: 'flat', lv: 2 },
  'Former Hightstown Borough Hall': { kind: 'town', style: 'brick_dark', roof: 'hip', lv: 2 },
  'Hightstown Memorial Branch': { kind: 'town', style: 'brick_dark', roof: 'hip', lv: 1, title: 'Hightstown Library' },
  'First United Methodist Church': { kind: 'church', style: 'stone_windows', roof: 'gable', lv: 1, storey: 8 },
  'Hightstown Seventh-Day Adventist Church': { kind: 'church', style: 'clapboard_white', roof: 'gable', lv: 1, storey: 5 },
  'Barlow & Zimmer Funeral Home': { kind: 'town', style: 'clapboard_white', roof: 'gable', lv: 2 },
};

// Buildings that aren't in the map data, placed by hand (x east, z south, metres). Positions marked
// "approx" come from the address and descriptions, not a survey.
export const EXTRA = [
  // 238 South Main Street, across from campus (NRHP 1974): Carpenter Italianate, cross-shaped, flat
  // roof with a square cupola, a verandah on three sides. Exact spot on the street: approx.
  { n: 'Samuel Sloan House', x: -246, z: -96, w: 13, d: 15, rot: 0.2, special: 'sloan', kind: 'house', style: 'clapboard_cream', roof: 'flat', lv: 2,
    blurb: '238 South Main Street, built 1856–59 (on the National Register since 1974). Carpenter Italianate: flat roof with a square cupola, a verandah on three sides. Owned by Peddie. (Its exact spot on the street is approximate.)', since: 1857 },
];

// Buildings on today's map that weren't there in the 1980s, by a point inside each (no name in the map
// data). The user remembers no houses on South Main Street between the corner house at Etra Road
// (Rivenburg House) and number 337; these two stand between Rivenburg and Stults House today.
export const NOT_IN_1982 = [[-225, 109], [-220, 87]];

// The tour: places to visit (their names), in the Places list and on the jobs card
export const TOUR = ['Ayer Memorial Chapel', 'Caspersen Campus Center', 'Masters House', 'Coleman Dormitory', 'Trask Dormitory', 'Avery Dormitory',
  'Austen Colgate Hall', 'Potter North Dormitory', 'Potter South Dormitory', 'Mariboe Dormitory', 'Freda Caspersen Dormitory', 'Annenberg Hall',
  'Longstreet Hall', 'Octagon House', 'Samuel Sloan House', 'Rivenburg House', 'Peddie Lake'];
