export const MAX_TAX = 20;
/** Tax: taxable units * average land value / TAX_VALUE * rate. */
export const TAX_VALUE = 70;
/** One unit of Shops or Works pays tax like this many of Homes. */
export const HOMES_PER_TAXABLE = 8;

/** Yearly upkeep. A road costs a dollar times this, by difficulty. The rest cost nothing to keep. */
export const ROAD_UPKEEP = [0.7, 0.8, 0.9] as const;
export const ROAD_UNITS = { road: 1, busy: 2, bridge: 5, rail: 2 } as const;
export const STATION_UPKEEP = 100;

/** Roads break when they get less than this share of what they need: up to DECAY_CHANCE a step for each tile. */
export const DECAY_BELOW = 0.9375;
export const DECAY_CHANCE = 1 / 200;

/** What the city's buildings are worth, for the report. */
export const WORTH = {
  road: 5_000,
  rail: 10_000,
  police: 1_000_000,
  fire: 1_000_000,
  hospital: 400_000,
  stadium: 3_000_000,
  coal: 3_000_000,
  seaport: 5_000_000,
  nuclear: 6_000_000,
  airport: 10_000_000,
} as const;

/**
 * When a city has lost the power in more than this share of its lots, or everyone who lived there, and has little money, the state tops up its funds to
 * `AID_FUNDS`, enough for a coal plant and some wires. It does so again only after `AID_GAP` months. Without it, one bad day
 * could end a well-run city.
 */
export const AID_DARK = 0.4;
export const AID_FUNDS = 4_000;
export const AID_GAP = 120;
