// Odds with "a step" are rolled once a step (a quarter of a month). Tables by difficulty go easy, medium, hard.

export const DISASTER_ODDS = [1 / 481, 1 / 301, 1 / 151] as const;
/** They leave a city alone until it has had time to grow to this many people. */
export const DISASTER_PEOPLE = 10_000;
/** How often each comes up, against the others. A meltdown has its own odds, for each nuclear plant. */
export const DISASTER_SHARES = {
  fire: 2,
  flood: 2,
  tornado: 1,
  earthquake: 1,
  monster: 2,
  crash: 1,
  meltdown: 0,
} as const;
export const MELTDOWN_ODDS = [1 / 30_001, 1 / 20_001, 1 / 10_001] as const;
/** The monster only comes by itself to a city with more average pollution than this. */
export const MONSTER_POLLUTION = 60;

/** Every step one tile of the map is picked. A building there catches fire this often if no fire station covers it. */
export const NEGLECT_FIRES = 1 / 12;
/** Fire cover that counts as none. */
export const NEGLECT_COVER = 10;

/** The odds that a burning tile does anything this step. Then each neighbor may catch, and it may burn out. */
export const FIRE_ACTS = 1 / 4;
export const FIRE_CATCHES = 1 / 11;
/** Woods are damp, so a fire at the edge of a city doesn't take the whole forest. */
export const TREES_CATCH = 1 / 16;
/** The odds of burning out, for fire cover up to each amount. */
export const FIRE_ENDS = [
  { cover: 0, odds: 1 / 8 },
  { cover: 20, odds: 1 / 4 },
  { cover: 100, odds: 1 / 3 },
  { cover: 255, odds: 1 / 2 },
] as const;

/** A flood spreads for this many steps, then dries. */
export const FLOOD_STEPS = 30;
export const FLOOD_SPREADS = 1 / 9;
export const FLOOD_DRIES = 1 / 16;
/** A flood starts within this many tiles of a building, if any shore is that close. */
export const FLOOD_REACH = 4;

export const RADIATION_CLEARS = 1 / 1536;
export const MELTDOWN_SPOTS = 200;
/** How far from the plant radiation can land, across and down. */
export const MELTDOWN_SPREAD = [20, 15] as const;

export const QUAKE_TRIES = [300, 1000] as const;
/** The part of what an earthquake breaks that burns. The rest is rubble. */
export const QUAKE_BURNS = 1 / 4;

// What moves. Speeds are in tiles a tick, turns in radians a tick, heights in tiles.

export const EXPLOSION_TICKS = 40;
/** The odds that a building next to a blast burns too. */
export const BLAST_BURNS = 1 / 2;
/** A vehicle this close to a tornado or the monster is lost. */
export const HIT_RANGE = 1.2;
/** Anything higher is out of the monster's reach. */
export const MONSTER_HEIGHT = 2;

/** The monster or a tornado has reached a place when it is this close. */
export const ARRIVED = 1.5;

export const TORNADO = {
  speed: 0.08,
  radius: 0.9,
  /** How far from its first target it touches down. */
  start: 10,
  /** How sharply it may turn, and how fast that changes. */
  turn: 0.04,
  drift: 0.012,
  /** Ticks it always lasts, then the odds each tick that it ends. */
  ticks: 200,
  ends: 1 / 250,
} as const;

export const MONSTER = {
  speed: 0.07,
  radius: 1.3,
  turn: 0.07,
  /** How far it sways from side to side, in radians, and how fast. */
  sway: 0.35,
  swing: 0.05,
  /** It walks straight once it is this close. */
  aim: 4,
  /** It comes out of the water about this far from where it is going. */
  walk: 22,
  burns: 1 / 6,
} as const;

/** New vehicles are thought about every so many ticks. */
export const VEHICLE_CHECK = 64;
/** `length` is the least rail for a train, and `each` is the rail for one more. */
export const TRAIN = { speed: 0.1, most: 6, length: 20, each: 120, straight: 0.7 } as const;
export const SHIP = {
  speed: 0.05,
  turn: 0.03,
  most: 4,
  odds: 1 / 3,
  /** Shorter trips than this aren't worth sailing. */
  trip: 8,
  /** How far from the middle of the port the water can be. */
  reach: 5,
  /** Ticks at the port, or at the far end of closed water. */
  wait: 240,
  smooth: 3,
} as const;
export const PLANE = {
  /** The runway in the airport's plot: along x, this far down. */
  runway: { y: 5.1, from: 0.5, to: 5.5 },
  speed: 0.2,
  turn: 0.15,
  most: 4,
  odds: 1 / 3,
  height: 4,
  /** Height for each tile flown. */
  climb: 0.35,
  /** Tiles it flies straight on after the runway. */
  straight: 6,
  /** How far it then turns away at most. */
  veer: 1.2,
  smooth: 6,
  /** How far away a falling plane is first seen, and how high. */
  fall: 18,
} as const;
export const HELICOPTER = {
  /** Where it lands in the airport's plot. */
  pad: [4.4, 3],
  speed: 0.12,
  turn: 0.08,
  odds: 1 / 12,
  height: 3,
  climb: 0.04,
  hover: 160,
  smooth: 3,
  /** It flies to traffic over `busy`, and reports it over `jammed`. */
  busy: 64,
  jammed: 192,
} as const;
