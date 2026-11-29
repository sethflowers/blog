// Where a mystery happens. Every location has the same six places in a row (so the mystery generator and
// the building share one plan), each dressed and named its own way:
//
//   slot         train              manor               ship
//   baggage      baggage car        motor garage        engine room
//   kitchen      kitchen car        kitchen             galley
//   dining       dining car         dining room         dining saloon
//   lounge       lounge car         drawing room        lounge
//   sleeper      sleeping car       bedroom corridor    cabin corridor
//   observation  observation car    conservatory        promenade deck
//   platform     back platform      terrace             aft deck
//
// Pure data and words (no three.js): used by mystery.js, case.js, game.js and the building (train.js).

export const LOCATIONS = {
  train: {
    id: 'train', name: 'The Midnight Express', short: 'Night train', icon: '🚂',
    blurb: 'A steam train racing through the mountains on a stormy night.',
    rooms: { baggage: 'baggage car', kitchen: 'kitchen car', dining: 'dining car', lounge: 'lounge car', sleeper: 'sleeping car', observation: 'observation car', platform: 'back platform' },
    between: 'Between the cars',
    sounds: 'the storm and the rattle of the wheels',
    bedroom: 'cabin',
    dir: { front: 'the front of the train', back: 'the back of the train' },
    dirShort: { front: 'front', back: 'back' },
    staff: { id: 'conductor', name: 'the conductor', title: 'The conductor', icon: '🎩', hat: 'conductor', who: 'in charge of the train and its passengers' },
    intro: (v) => `A wild, stormy night in the mountains. You are a famous detective, on your way home on the Midnight Express.\n\nDinner is over, and the other passengers have gone off around the train. You're in the dining car with the conductor, and an ice-cold Coke.\n\nSix other passengers are on board tonight, and one more: ${v}, who talked about money all through dinner.`,
    wait: 'Nobody can get off until we reach Kingsbridge in the morning.',
    taken: (m) => `The conductor takes ${m} to the baggage car to wait for the police at Kingsbridge.`,
    escape: (m) => `${m} quietly slips off the back of the train as it slows for a bend...`,
    staffDark: (heard, bed) => (heard ? `When the lights went out I took my torch and walked through the sleeping car. I heard ${heard}, so I know they were in there the whole time.` : 'When the lights went out I stayed here in the dining car with you, Detective. I couldn\'t see a thing!'),
    medium: { lounge: 'spilt lemonade', observation: 'rainwater from the back door', baggage: 'spilt engine oil', kitchen: 'spilt flour', sleeper: 'spilt cocoa' },
    pairDoing: { lounge: 'playing cards with {o} in the lounge car', observation: 'watching the storm with {o} in the observation car', kitchen: 'making hot chocolate with {o} in the kitchen car', baggage: 'helping {o} find a lost suitcase in the baggage car', platform: 'getting some fresh air with {o} under the roof of the back platform' },
    aloneDoing: { lounge: 'playing the piano in the lounge car, on my own', observation: 'looking out at the storm in the observation car, on my own', kitchen: 'getting a midnight snack in the kitchen car. Nobody else was there', baggage: 'fetching something from my trunk in the baggage car, on my own', platform: 'out on the back platform getting some air, on my own' },
    weapons: [
      { id: 'candlestick', name: 'a brass candlestick', home: 'lounge', from: 'the piano in the lounge car' },
      { id: 'book', name: 'a very heavy book', home: 'lounge', from: 'the bookcase in the lounge car' },
      { id: 'bookend', name: 'a stone bookend shaped like a lion', home: 'lounge', from: 'the bookcase in the lounge car' },
      { id: 'stick', name: 'a silver-topped walking stick', home: 'observation', from: 'the umbrella stand in the observation car' },
      { id: 'wrench', name: 'a big iron spanner', home: 'baggage', from: 'the workbench in the baggage car' },
      { id: 'rollingpin', name: 'a wooden rolling pin', home: 'kitchen', from: 'the kitchen shelf' },
      { id: 'pan', name: 'a heavy frying pan', home: 'kitchen', from: 'the hooks over the kitchen stove' },
      { id: 'extinguisher', name: 'a fire extinguisher', home: 'sleeper', from: 'its bracket in the sleeping car' },
    ],
    items: {
      front: ['The door to the engine', 'Locked. Only the driver and the fireman are allowed in the engine. They\'ve been shovelling coal all evening and haven\'t left it.'],
      workbench: ['The workbench', 'A workbench with spanners and screwdrivers hanging over it. One hook is empty: the big iron spanner is missing.', 'A workbench with spanners and screwdrivers hanging over it, all in their places.'],
      bracket: ['An empty bracket', 'A bracket on the wall for a fire extinguisher. The fire extinguisher isn\'t in it!', 'A fire extinguisher on its bracket.'],
      special: null,
      observ: ['umbrella-stand', 'The umbrella stand', 'Two umbrellas. The passengers\' walking sticks are kept here too, but the silver-topped one is gone.', 'Two umbrellas and a few walking sticks, one with a silver top.', 'stick'],
    },
    outside: 'rails', look: 'train',
  },

  manor: {
    id: 'manor', name: 'Blackwood Manor', short: 'Country house', icon: '🏰',
    blurb: 'An old country house, cut off by a flood in a thunderstorm.',
    sounds: 'the storm and the old clock ticking in the hall',
    rooms: { baggage: 'motor garage', kitchen: 'kitchen', dining: 'dining room', lounge: 'drawing room', sleeper: 'bedroom corridor', observation: 'conservatory', platform: 'terrace' },
    between: 'In a doorway',
    bedroom: 'bedroom',
    dir: { front: 'the west end of the house, by the garage', back: 'the east end of the house, by the conservatory' },
    dirShort: { front: 'west (garage end)', back: 'east (conservatory end)' },
    staff: { id: 'butler', name: 'the butler', title: 'The butler', icon: '🤵', hat: null, who: 'who has looked after Blackwood Manor for forty years' },
    intro: (v) => `A wild, stormy night. You are a famous detective, staying the weekend at Blackwood Manor, an old house in the hills. The river has flooded the only road: nobody can come or go until morning.\n\nDinner is over, and the other guests have wandered off around the house. You're in the dining room with the butler, and an ice-cold Coke.\n\nSix other guests are staying tonight, and one more: ${v}, who talked about money all through dinner.`,
    wait: 'The flood has cut off the road, so nobody can leave until the police get here in the morning.',
    taken: (m) => `The butler locks ${m} in the wine cellar until the police arrive in the morning.`,
    escape: (m) => `${m} slips out of the conservatory door into the storm, and is never seen again...`,
    staffDark: (heard) => (heard ? `When the lights went out I lit a candle and went along the bedroom corridor to see that everyone was all right. I heard ${heard}, so I know they were in there the whole time.` : 'When the lights went out I stayed here in the dining room with you. I couldn\'t see my own hand!'),
    medium: { lounge: 'spilt lemonade', observation: 'water from a knocked-over watering can', baggage: 'spilt engine oil', kitchen: 'spilt flour', sleeper: 'spilt cocoa' },
    pairDoing: { lounge: 'playing cards with {o} in the drawing room', observation: 'watching the lightning with {o} in the conservatory', kitchen: 'making hot chocolate with {o} in the kitchen', baggage: 'looking at the old cars in the garage with {o}', platform: 'sheltering under the awning on the terrace with {o}, watching the flood' },
    aloneDoing: { lounge: 'playing the piano in the drawing room, on my own', observation: 'looking at the orchids in the conservatory, on my own', kitchen: 'getting a midnight snack in the kitchen. Nobody else was there', baggage: 'fetching my bag from the car in the garage, on my own', platform: 'out on the terrace getting some air, on my own' },
    weapons: [
      { id: 'candlestick', name: 'a brass candlestick', home: 'lounge', from: 'the piano in the drawing room' },
      { id: 'poker', name: 'an iron fire poker', home: 'lounge', from: 'the fireplace in the drawing room' },
      { id: 'book', name: 'a very heavy book', home: 'lounge', from: 'the bookcase in the drawing room' },
      { id: 'stick', name: 'a silver-topped walking stick', home: 'observation', from: 'the umbrella stand in the conservatory' },
      { id: 'wrench', name: 'a big iron spanner', home: 'baggage', from: 'the workbench in the garage' },
      { id: 'rollingpin', name: 'a wooden rolling pin', home: 'kitchen', from: 'the kitchen shelf' },
      { id: 'pan', name: 'a heavy frying pan', home: 'kitchen', from: 'the hooks over the kitchen stove' },
      { id: 'doorstop', name: 'a heavy brass doorstop shaped like a cat', home: 'sleeper', from: 'the bedroom corridor, where it holds the linen cupboard open' },
    ],
    items: {
      front: ['The garage doors', 'Locked and bolted against the storm. The yard outside is under water.'],
      workbench: ['The workbench', 'A workbench with spanners and tools for the old motor cars. One hook is empty: the big iron spanner is missing.', 'A workbench with spanners and tools for the old motor cars, all in their places.'],
      bracket: ['The linen cupboard', 'The linen cupboard door has swung shut: the brass cat doorstop that holds it open is gone!', 'A linen cupboard, held open by a brass doorstop shaped like a cat.'],
      observ: ['umbrella-stand', 'The umbrella stand', 'Two umbrellas. The guests\' walking sticks are kept here too, but the silver-topped one is gone.', 'Two umbrellas and a few walking sticks, one with a silver top.', 'stick'],
      special: ['fireplace', 'The fireplace', 'A big stone fireplace, the fire burning low. The fire irons hang beside it, but the poker is missing!', 'A big stone fireplace, the fire burning low. The poker and tongs hang beside it.', 'poker'],
    },
    outside: 'garden', look: 'manor',
  },

  ship: {
    id: 'ship', name: 'The SS Aurora', short: 'Ocean liner', icon: '🚢',
    blurb: 'A grand old ocean liner, crossing the sea in a storm.',
    sounds: 'the storm and the ship creaking in the waves',
    rooms: { baggage: 'engine room', kitchen: 'galley', dining: 'dining saloon', lounge: 'lounge', sleeper: 'cabin corridor', observation: 'promenade deck', platform: 'aft deck' },
    between: 'In a doorway',
    bedroom: 'cabin',
    dir: { front: 'the bow (the front of the ship)', back: 'the stern (the back of the ship)' },
    dirShort: { front: 'bow (front)', back: 'stern (back)' },
    staff: { id: 'captain', name: 'the captain', title: 'The captain', icon: '⚓', hat: 'captain', who: 'in charge of the SS Aurora and everyone on board' },
    intro: (v) => `A wild, stormy night at sea. You are a famous detective, sailing home on the SS Aurora, a grand old ocean liner.\n\nDinner is over, and the other passengers have gone off around the ship. You're in the dining saloon with the captain, and an ice-cold Coke.\n\nSix other passengers are on board tonight, and one more: ${v}, who talked about money all through dinner.`,
    wait: 'We won\'t reach port until the morning, so nobody can leave the ship.',
    taken: (m) => `The captain locks ${m} in the ship's brig until the Aurora reaches port.`,
    escape: (m) => `${m} climbs into a lifeboat and rows away into the dark...`,
    staffDark: (heard) => (heard ? `When the lights went out I took my lantern and walked along the cabin corridor. I heard ${heard}, so I know they were in there the whole time.` : 'When the lights went out I stayed here in the saloon with you, Detective. Black as the bottom of the sea, it was!'),
    medium: { lounge: 'spilt lemonade', observation: 'seawater blown in through the deck door', baggage: 'spilt engine oil', kitchen: 'spilt flour', sleeper: 'spilt cocoa' },
    pairDoing: { lounge: 'playing cards with {o} in the lounge', observation: 'watching the waves with {o} on the promenade deck', kitchen: 'making hot chocolate with {o} in the galley', baggage: 'being shown the engines by {o} in the engine room', platform: 'getting some sea air with {o} under the shelter on the aft deck' },
    aloneDoing: { lounge: 'playing the piano in the lounge, on my own', observation: 'watching the waves on the promenade deck, on my own', kitchen: 'getting a midnight snack in the galley. Nobody else was there', baggage: 'looking at the engines in the engine room, on my own', platform: 'out on the aft deck getting some air, on my own' },
    weapons: [
      { id: 'candlestick', name: 'a brass candlestick', home: 'lounge', from: 'the piano in the lounge' },
      { id: 'telescope', name: 'a heavy brass telescope', home: 'lounge', from: 'its stand by the lounge windows' },
      { id: 'book', name: 'a very heavy book', home: 'lounge', from: 'the bookcase in the lounge' },
      { id: 'lantern', name: 'a ship\'s lantern', home: 'observation', from: 'its hook on the promenade deck' },
      { id: 'wrench', name: 'a big iron spanner', home: 'baggage', from: 'the workbench in the engine room' },
      { id: 'rollingpin', name: 'a wooden rolling pin', home: 'kitchen', from: 'the galley shelf' },
      { id: 'pan', name: 'a heavy frying pan', home: 'kitchen', from: 'the hooks over the galley stove' },
      { id: 'extinguisher', name: 'a fire extinguisher', home: 'sleeper', from: 'its bracket in the cabin corridor' },
    ],
    items: {
      front: ['The boiler room hatch', 'Shut tight. The stokers are down there feeding the boilers, and they haven\'t come up all night.'],
      workbench: ['The workbench', 'A workbench with spanners for the engines. One hook is empty: the big iron spanner is missing.', 'A workbench with spanners for the engines, all in their places.'],
      bracket: ['An empty bracket', 'A bracket on the wall for a fire extinguisher. The fire extinguisher isn\'t in it!', 'A fire extinguisher on its bracket.'],
      observ: ['lantern-hook', 'The lantern hook', 'A brass hook by the deck door for a ship\'s lantern. The lantern is gone!', 'A ship\'s lantern hanging on its hook by the deck door.', 'lantern'],
      special: ['telescope-stand', 'The telescope stand', 'A wooden stand by the windows for the ship\'s brass telescope. The telescope is gone!', 'A brass telescope on a wooden stand, for looking at passing ships.', 'telescope'],
    },
    outside: 'sea', look: 'ship',
  },
};
export const LOCATION_IDS = Object.keys(LOCATIONS);
export const loc = (id) => LOCATIONS[id] || LOCATIONS.train;
// a room's name for a sign: "DINING SALOON"
export const signName = (s) => s.toUpperCase();
