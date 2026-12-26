// How a city lives, in the original's proportions. Its zones were 3x3 tiles; here each tile of a zone is a lot, 1/9 of one.
// "Units" are the original's own way to count people and jobs: a full 3x3 patch of Homes holds 40, Shops 5, Works 4.
// Chances are for one step, a quarter of a month, unless they say otherwise.

/** How many lots make one of the original's zones. */
export const LOTS_IN_ZONE = 9;
/** Units on one lot, by its level. */
export const LOT_UNITS = {
  homes: [0, 8 / 9, 16 / 9, 28 / 9, 40 / 9],
  shops: [0, 1 / 9, 2 / 9, 3.5 / 9, 5 / 9],
  works: [0, 1 / 9, 2 / 9, 3 / 9, 4 / 9],
} as const;
export const TOP_LEVEL = 4;
/** A bigger building holds this many times what its lots would, by its side. */
export const PLOT_BONUS = [0, 1, 1.25, 1.5] as const;
/** One unit of Shops or Works weighs as much as this many of Homes. */
export const JOB_WEIGHT = 8;
/** People shown for each unit of Homes. */
export const PEOPLE_IN_UNIT = 20;

// Growing and shrinking
/** Chance that a lot is looked at, by its level. First houses come and go quickly. */
export const LOOK_CHANCE = [1 / 4, 1 / 7, 1 / 8, 1 / 8, 1 / 8] as const;
/**
 * Added to a lot's score for each step up: to levels 1, 2, 3 and 4, then into a 2x2 and a 3x3. The first is easy and the last
 * is hard, so that a poor place fills with small buildings, and only a good one gets big ones.
 */
export const STEP_SCORES = {
  homes: [1_800, 600, -300, -1_000, -1_400, -1_800],
  shops: [700, 300, 0, -300, -500, -700],
  works: [900, 400, 0, -400, -600, -800],
} as const;
/** A lot steps up with chance (score + REACH) / OUT_OF, and shrinks with chance (REACH - score) / OUT_OF. */
export const SCORE_REACH = 6_388;
export const SCORE_OUT_OF = 65_536;
/** Above this a lot only grows. Below minus this it only shrinks. */
export const SCORE_SURE = 350;
export const SCORE_UNPOWERED = -500;
/** Homes: land value less pollution, times SLOPE up to TOP, less MIDDLE. */
export const HOMES_VALUE_SLOPE = 32;
export const HOMES_VALUE_TOP = 6_000;
export const HOMES_VALUE_MIDDLE = 3_000;
/** Shops: CENTER at the middle of the city, less SLOPE for each cell away from it. */
export const SHOPS_CENTER = 64;
export const SHOPS_CENTER_SLOPE = 4;
/** Homes don't grow where pollution is above this. */
export const HOMES_MAX_POLLUTION = 128;
/** Homes and Shops don't grow past their first level where crime is above this. */
export const MAX_CRIME = 130;
/** Homes need this much density around them to go past houses. */
export const FLATS_DENSITY = 20;
/** Land value that Shops need to grow out of each level. */
export const SHOPS_VALUE = [0, 32, 64, 96] as const;
/** When a full lot is looked at and wanted, it joins a 3x3 of full lots if there is one, or else a 2x2 this often. */
export const MERGE_SMALL_CHANCE = 1 / 8;
/** One hospital and one church for this many units of Homes. */
export const HOMES_PER_CIVIC = 256;
/** How often an empty lot that could grow looks for room for one, and how often a spare one closes (each month). */
export const CIVIC_CHANCE = 1 / 4;
export const CIVIC_CLOSE_CHANCE = 1 / 5;
export const CIVIC_SIDE = 3;

// Demand, in the original's scale. The city keeps it as a share of the range.
export const DEMAND_RANGE = { homes: 2_000, shops: 1_500, works: 1_500 } as const;
export const DEMAND_STEPS = 2;
/** The tick of such a step when it happens. */
export const DEMAND_PHASE = 9;
export const DEMAND_SPEED = 600;
export const BIRTHS = 0.02;
export const MAX_LABOR = 1.3;
export const MARKET_SHARE = 3.7;
/** What the rest of the world buys from Works, by difficulty. */
export const OUTSIDE_MARKET = [1.16, 1.12, 1.03] as const;
export const MIN_WORKS_TARGET = 5;
export const MAX_RATIO = 2;
export const EMPTY_HOMES_RATIO = 1.3;
/** Added to all demand, by tax rate. 7% neither draws people nor keeps them away. */
export const TAX_EFFECT = [
  200, 150, 120, 100, 80, 50, 30, 0, -10, -40, -100, -150, -200, -250, -300, -350, -400, -450, -500,
  -550, -600,
] as const;
/** Units a zone can reach before the city needs a stadium, an airport or a seaport. */
export const CAPS = { homes: 500, shops: 100, works: 70 } as const;

// Trips
/** How far a lot or station can be from its road or rail, in tiles. */
export const ROAD_REACH = 3;
export const TRIP_MOVES = 36;
/** Extra moves lost at a dead end. */
export const DEAD_END_MOVES = 3;
/** Units on a 3x3 patch that send out a trip every step. Less sends fewer. */
export const TRIP_UNITS = { homes: 36, shops: 6, works: 6 } as const;
/** A lot stops growing after this many trips in a row that got nowhere. */
export const LOST_TRIPS = 8;
/** Traffic that a trip leaves on every second tile of its way. The original's is 50, for streets with fewer lots on them. */
export const TRIP_TRAFFIC = 40;
export const TRAFFIC_MAX = 240;
export const TRAFFIC_FADE = 24;
export const TRAFFIC_FAST_FADE = 34;
export const TRAFFIC_FAST_FROM = 200;
export const LIGHT_TRAFFIC = 64;
export const HEAVY_TRAFFIC = 192;
/** The city's traffic figure is the average times this. */
export const TRAFFIC_FIGURE = 2.4;

// Power, in tiles
export const PLANT_POWER = { coal: 700, nuclear: 2_000 } as const;

// Measured over the map
export const DENSITY_PER_UNIT = 8;
export const DENSITY_SCALE = 1.2;
/** Pollution from one tile. Roads are gentler than the original's 75 and 50, for the same reason as `TRIP_TRAFFIC`. */
export const POLLUTION = {
  heavyRoad: 50,
  lightRoad: 15,
  fire: 90,
  radiation: 255,
  works: 50,
  /** Coal, seaport and airport. */
  heavy: 100,
} as const;
/** Trees, parks and water raise the land value around them. */
export const NATURE_CELL = 4;
export const NATURE_PER_TILE = 15;
export const NATURE_MAX = 127;
/** Land value starts at (BASE - distance to the city's middle, in cells) * SLOPE. */
export const VALUE_BASE = 30;
export const VALUE_SLOPE = 6;
export const MAX_DISTANCE = 32;
export const VALUE_MAX = 250;
/** Crime above VALUE_CRIME takes this much off the land value for each point. */
export const VALUE_CRIME = 60;
export const VALUE_CRIME_LOSS = 0.6;
export const CRIME_BASE = 128;
export const CRIME_TOP = 300;
export const CRIME_MAX = 250;
/** What a police or fire station gives out before it spreads. */
export const STATION_STRENGTH = 1_000;
/** Kept without power, and again without a road. */
export const STATION_HANDICAP = 0.5;
export const COVER_SPREADS = 3;
/** The growth layer: no change, what one lot adds, and steps between fading by one. */
export const GROWTH_STILL = 128;
export const GROWTH_PER_LOT = 4;
export const GROWTH_FADE_STEPS = 5;

// The yearly report
export const FIRST_SCORE = 500;
export const MAX_SCORE = 1_000;
export const PROBLEM_MAX = 255;
export const HOUSING_PER_VALUE = 0.7;
export const PROBLEM_PER_TAX = 10;
export const PROBLEM_PER_FIRE = 5;
export const POLL_VOTES = 100;
export const POLL_TRIES = 600;
export const POLL_OUT_OF = 301;
export const PROBLEMS_SHOWN = 4;
/** The score is multiplied by this for each thing the city has outgrown, and each zone with far too much of it. */
export const SCORE_SETBACK = 0.85;
export const SCORE_LOW_DEMAND = -1_000;
/** Points lost with no road money, and the share lost with no police or fire money. */
export const SCORE_ROADS = 32;
export const SCORE_SERVICE = 0.1;
export const SCORE_SHRINKING = 0.95;
export const VOTERS = 100;

/** City classes, and the people each starts above. */
export const CLASSES = [
  { name: "Village", above: 0 },
  { name: "Town", above: 2_000 },
  { name: "City", above: 10_000 },
  { name: "Big city", above: 50_000 },
  { name: "Metropolis", above: 100_000 },
  { name: "Giant city", above: 500_000 },
] as const;

// Advice
/** Months between any two pieces of advice, and before the same one comes again, sooner if it is a danger. */
export const ADVICE_GAP = 4;
export const ADVICE_REPEAT = 120;
export const ADVICE_REPEAT_DANGER = 24;
export const ADVICE = {
  /** Zones, in 3x3 patches, before the city should have a power plant and roads. */
  zones: 10,
  roadsPerZone: 2,
  homesShare: 1 / 4,
  jobsShare: 1 / 8,
  powered: 0.7,
  /** Taxable units before stations are asked for, and before their pay is watched. */
  stations: 60,
  servicePay: 20,
  tax: 12,
  pollution: 60,
  crime: 100,
  traffic: 60,
  roadEffect: 0.625,
  roads: 30,
  serviceEffect: 0.7,
} as const;

/** Monthly readings kept: 20 years. */
export const MONTHS_KEPT = 240;
/** Where one grade ends and the next begins when the player asks about a place. */
export const GRADES = [1, 64, 128, 192] as const;
