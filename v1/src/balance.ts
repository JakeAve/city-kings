// Every number that decides how a city grows. Change one, then see what `simulate.test.ts` says about years of play.

/** One tick is one day. */
export const DAYS_IN_MONTH = 30;
export const MONTHS_IN_YEAR = 12;
export const DAYS_IN_YEAR = DAYS_IN_MONTH * MONTHS_IN_YEAR;

/** Days in a real second when paused, and at each speed. A year takes 3 minutes, 1 minute or 20 seconds. */
export const DAYS_A_SECOND = [0, 2, 6, 18] as const;

/** How far a road reaches, in lots, diagonals included. */
export const ROAD_REACH = 3;

/**
 * What a lot holds when empty and at each size: people in Homes, jobs in Shops and Works. Half the people work,
 * so one Homes lot fills the jobs of one other lot, and a balanced city has 2 Homes to 1 Shops to 1 Works. Works have
 * one size less, so a city with a lot of good land needs more of them.
 */
export const HOLDS = {
  homes: [0, 10, 30, 60, 100],
  shops: [0, 5, 15, 30, 50],
  works: [0, 5, 15, 30],
} as const;
export const BIGGEST = HOLDS.homes.length - 1;

/** People who would move in for each job. A bit over 2, so that a balanced city keeps growing. */
export const PEOPLE_PER_JOB = 2.2;
/** People who come before there are any jobs. */
export const SETTLERS = 100;
/** Jobs in Shops, and in Works, for each person living here. */
export const SHOP_JOBS_PER_PERSON = 0.25;
export const WORKS_JOBS_PER_PERSON = 0.25;
/** Jobs in Works that sell outside the city, so they need nobody living here. */
export const OUTSIDE_JOBS = 50;

/** The likeliest a lot is to grow in a day. */
export const FASTEST = 0.02;
/** The part of what is missing that a day tries to add. */
export const CATCH_UP = 0.05;
/**
 * The longest a lot takes on average, in days, for the game to say that it will grow soon. The biggest take this long even
 * when far more are wanted.
 */
export const SOON = 200;
/** Lots shrink this much more slowly than they grow. */
export const SHRINK_PACE = 0.5;
/** Nothing shrinks until there is this many times what is wanted, and this many people or jobs more. */
export const SPARE = 1.15;
export const SPARE_ROOM = { homes: 40, shops: 20, works: 20 } as const;

/** A lot's land value is `plain`, plus what parks add, less pollution, and never outside `least` to `most`. */
export const LAND_VALUE = { least: 0, plain: 50, most: 100 } as const;
/**
 * What land is called from each land value up, worst first. Its place in the list, counted from 1, is the biggest
 * Homes and Shops can get there. Works don't mind.
 */
export const LAND_GRADES = [
  { from: 0, name: "Bad" },
  { from: 25, name: "Poor" },
  { from: 45, name: "Fair" },
  { from: 70, name: "Good" },
] as const;
/** Land can drop this far below what a building's size needs before it shrinks, so buildings don't flicker. */
export const LAND_SLACK = 5;

/** How far Works and coal plants pollute, in lots, diagonals included. */
export const POLLUTION_REACH = 5;
/**
 * What pollution takes off the land value for each lot it is nearer than just out of reach: this for each size Works
 * are, and for each point of a plant's `pollution`.
 */
export const POLLUTION_STEP = 0.3;
/** What pollution is called, by what it takes off the land value. */
export const POLLUTION_GRADES = [
  { from: 0, name: "None" },
  { from: 1, name: "Light" },
  { from: 15, name: "Some" },
  { from: 30, name: "Heavy" },
] as const;

/** How far a park lifts the land, in lots, diagonals included. */
export const PARK_REACH = 3;
/** What a park adds to the land value for each lot it is nearer than just out of reach. */
export const PARK_STEP = 10;

/**
 * What a building on one lot uses at each size. The smallest needs none, so a city without a plant still has people, and
 * one in debt can clear its last plant and recover. The biggest Homes and Shops use far more for each person.
 */
export const POWER_USE = {
  homes: [0, 0, 1, 2, 8],
  shops: [0, 0, 1, 2, 8],
  works: [0, 0, 1, 5],
} as const;
/** The part of its power in use from which a city is told that it is nearly out. */
export const POWER_WARNING = 0.9;
/**
 * How likely a lot is to shrink in a day for want of a plant or a station, unless something else shrinks it faster. Slow
 * enough for the player to notice and build one.
 */
export const NEGLECT_PACE = 0.0025;

/** Buildings that cover a square of lots, and how many lots wide and high each is. */
export const SIDES = { coal: 3, solar: 4, police: 2, fire: 2 } as const;

/**
 * What a plant makes, what it costs each month, and how much each of its lots pollutes, where Works count as their size.
 * Coal is cheap to build and small. Solar is cheap to run and clean, but dear, and needs twice the land for its power.
 */
export const PLANTS = {
  coal: { makes: 600, upkeep: 100, pollution: 4 },
  solar: { makes: 500, upkeep: 50, pollution: 0 },
} as const;

/** What a station costs each month. This is what makes covering everything a waste. */
export const STATION_UPKEEP = { police: 250, fire: 100 } as const;
/** How far a station reaches, in lots, diagonals included. */
export const STATION_REACH = 10;

/** How far the Homes and Shops that crowd a lot can be from it, in lots, diagonals included. */
export const CRIME_REACH = 8;
/**
 * What crime takes off the land value for each size that Homes and Shops are, and each lot they are nearer than just out of
 * reach, once `CRIME_FREE` is taken off the total. A small town never gets past that.
 */
export const CRIME_STEP = 0.035;
export const CRIME_FREE = 45;
/** What police take off crime wherever they reach. A second station there takes off no more. */
export const POLICE_CUT = 40;
/** What crime is called, by what it takes off the land value. From "Some" up it holds buildings back on plain land. */
export const CRIME_GRADES = [
  { from: 0, name: "None" },
  { from: 1, name: "Light" },
  { from: 6, name: "Some" },
  { from: 20, name: "Heavy" },
] as const;
/** How many Homes and Shops out of reach of the police have to have crime before the city is told. */
export const CRIME_NOTICE = 10;

/** How many trips a day a road carries. At this many it is full, and takes twice as long. */
export const ROAD_CARRIES = 4000;
/** How sharply a road slows down as it fills: how full it is, to this power, is how many minutes more than 1 it takes. */
export const JAM_POWER = 2;
/** How many minutes a lot of road takes at worst. An empty one takes 1. */
export const SLOWEST_ROAD = 6;
/** What part of the people in Homes travel to Shops each day. The rest travel to Works. */
export const TO_SHOPS = 0.5;
/** How many people travel to each job in a day. */
export const TRIPS_PER_JOB = 2;
/** When there are too few jobs for that, each has room for this many times its share. */
export const TRIPS_SPARE = 1.1;
/** In how many parts people set out, each seeing how full the ones before left the roads. More is smoother, and slower. */
export const TRIP_PARTS = 3;
/** How many minutes a trip can take before it costs the land anything. */
export const TRIP_FREE = 30;
/** What each minute more takes off the land value of Homes and Shops, and the most it ever takes. */
export const TRIP_STEP = 1;
export const TRAFFIC_MOST = 40;
/** Full roads are to blame for long trips, and not how far they go, from this part of what is too long. */
export const JAMS_BLAME = 0.5;
/** What a road is called, by the part of what it carries that is in use. */
export const ROAD_GRADES = [
  { from: 0, name: "Quiet" },
  { from: 0.5, name: "Busy" },
  { from: 0.8, name: "Nearly full" },
  { from: 1, name: "Jammed" },
] as const;
/** The biggest a building gets, and stays, if its roads lead to no jobs, or to no people. */
export const CUT_OFF_SIZE = 1;
/** How many buildings traffic has to hold back, and how many have to be cut off, before the city is told. */
export const TRAFFIC_NOTICE = 40;
export const CUT_OFF_NOTICE = 5;

/** The biggest a building gets, and stays, where no fire station reaches it. */
export const UNCOVERED_SIZE = 3;
/** How many people a city has before fires start. Until then nobody needs a fire station. */
export const FIRES_FROM = 6000;
/** How many it has when it is told that they are coming. */
export const FIRES_NOTICE = 5000;
/** How many fires a year each size of a building adds. There is never more than one at a time. */
export const FIRE_RISK = { homes: 0.001, shops: 0.001, works: 0.002 } as const;
/** How many days a fire burns that no station reaches, and how often it takes one more building. */
export const FIRE_DAYS = 60;
export const FIRE_SPREAD_DAYS = 5;
/** So this is the most that one fire ever takes. */
export const FIRE_MOST = FIRE_DAYS / FIRE_SPREAD_DAYS;
/** How long it burns once a station reaches all of it. Then it doesn't spread, and takes one size instead of all. */
export const FIRE_COVERED_DAYS = 15;
/** How long the screen says what a fire took, in milliseconds of real time. At the fastest speed a fire is over in 3 seconds. */
export const FIRE_NEWS = 8000;

/**
 * What a new city starts with, in dollars. Every amount of money is in whole dollars. Its first coal plant is free on top of
 * this, so that spending it all on zones first never leaves a city stuck without power.
 */
export const START_FUNDS = 7500;
/**
 * What each tool costs for every lot it changes, or for the whole building if it covers several (`SIDES`). Clearing is
 * free, so a city in debt can always cut its costs.
 */
export const PRICES = {
  road: 20,
  main: 60,
  homes: 30,
  shops: 30,
  works: 30,
  park: 500,
  coal: 2500,
  solar: 8000,
  police: 2000,
  fire: 1000,
  bulldoze: 0,
} as const;
/** For each lot of road, each month. */
export const ROAD_UPKEEP = 2;
/** A main road carries as many trips as this many roads, and costs as much to keep. */
export const MAIN_ROAD = 3;
/** For each park, each month. This is what makes too many of them a waste. */
export const PARK_UPKEEP = 40;
/** What every city gets each month. Without it, an empty city in debt could never build again. */
export const GRANT = 100;
/** The most a city can owe. Upkeep beyond it is let off, so clearing roads and parks always gets a city out within months. */
export const MOST_OWED = 1000;

/** The tax rate a city starts with, in percent. Here taxes change nothing about how much is wanted. */
export const USUAL_TAX = 10;
export const MOST_TAX = 20;
/** What each person, and each job, would pay in a month at a rate of 100 percent. */
export const FULL_TAX = 1;
/** The part of what is wanted that each point of tax takes away, or adds below the usual rate. */
export const TAX_PUTS_OFF = 0.02;
/** The part of the spare room (`SPARE`) that each point above the usual rate takes away. */
export const TAX_TAKES_ROOM = 0.2;

/** A city from before money opens with enough for this many months of what it would lose. */
export const MONTHS_TO_ADJUST = 24;
