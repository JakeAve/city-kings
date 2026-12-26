/** The map, in tiles. */
export const WIDTH = 120;
export const HEIGHT = 100;

/** Difficulty, in the order easy, medium, hard. Other tables that differ by it use the same order. */
export const START_FUNDS = [20_000, 10_000, 5_000] as const;

/** What each tool costs a tile, or for a whole building. A zone is 1/9 of the original's 3x3 zone, a tile at a time. */
export const PRICES = {
  bulldoze: 1,
  road: 10,
  rail: 20,
  wire: 5,
  homes: 11,
  shops: 11,
  works: 11,
  park: 10,
  police: 500,
  fire: 500,
  coal: 3_000,
  nuclear: 5_000,
  stadium: 5_000,
  seaport: 3_000,
  airport: 10_000,
} as const;
/** The same over water: a bridge, a rail bridge, and a wire carried across. */
export const WATER_PRICES = { road: 50, rail: 100, wire: 25 } as const;

/** How many tiles wide and high each building is. */
export const SIDES = {
  park: 1,
  police: 3,
  fire: 3,
  hospital: 3,
  church: 3,
  coal: 4,
  nuclear: 4,
  stadium: 4,
  seaport: 4,
  airport: 6,
} as const;

/** Added for each tree, rubble, wire or empty lot that is cleared to build something else. */
export const CLEARING_PRICE = 1;
