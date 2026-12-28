/** The land of a new city. Lengths are in tiles, shares are parts of the whole map, turns are in radians. */
/** The map of a new city in tiles, if nobody says another size. Both sides are between `least` and `most`. */
export const MAP = { width: 120, height: 100, least: 40, most: 1024 };
/** Sizes to choose from on the page. */
export const MAPS = [
  { name: "Small", width: MAP.width, height: MAP.height },
  { name: "Medium", width: 256, height: 256 },
  { name: "Large", width: 384, height: 384 },
  { name: "Huge", width: 512, height: 512 },
  { name: "Giant", width: MAP.most, height: MAP.most },
];

export const LAND = {
  /** Distance between the big rises and dips that lakes and bays come from. */
  hills: 28,
  /** Lakes and bays, from none to this much of the map. */
  lakes: 0.3,
  /** Ponds and islands smaller than this are removed. */
  smallest: 20,
  /** The river starts this close to the middle: 0.3 means between 30% and 70% of the way across. */
  start: 0.3,
  /** Half the river's width, the branch's, and how much both swell and narrow along the way. */
  river: 3.4,
  branch: 1.9,
  swell: 0.35,
  branchChance: 0.5,
  /** How far the branch leaves the river's heading. */
  branchTurn: [0.9, 1.7],
  /** Bends: how far they swing from the river's main heading, and how long they are. */
  swing: 2.6,
  bend: 17,
  /** How strongly the river turns toward low ground, and how far ahead it looks. */
  pull: 1.6,
  ahead: 7,
  /** A map is drawn again if its biggest piece of land is smaller, or its river's ends are closer (in map heights). */
  leastPiece: 0.35,
  endsApart: 0.8,
  tries: 50,
} as const;
