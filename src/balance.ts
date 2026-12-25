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
 * so one Homes lot fills the jobs of one other lot, and a balanced city has 2 Homes to 1 Shops to 1 Works.
 */
export const HOLDS = {
  homes: [0, 10, 30, 60],
  shops: [0, 5, 15, 30],
  works: [0, 5, 15, 30],
} as const;
export const BIGGEST = 3;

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
/** Lots shrink this much more slowly than they grow. */
export const SHRINK_PACE = 0.5;
/** Nothing shrinks until there is this many times what is wanted, and this many people or jobs more. */
export const SPARE = 1.15;
export const SPARE_ROOM = { homes: 40, shops: 20, works: 20 } as const;

/** What a new city starts with, in dollars. Every amount of money is in whole dollars. */
export const START_FUNDS = 10_000;
/** What each tool costs for every lot it changes. Clearing is free, so a city in debt can always cut its costs. */
export const PRICES = { road: 20, homes: 30, shops: 30, works: 30, bulldoze: 0 } as const;
/** For each lot of road, each month. */
export const ROAD_UPKEEP = 2;
/** What every city gets each month. Without it, an empty city in debt could never build again. */
export const GRANT = 100;
/** The most a city can owe. Upkeep beyond it is let off, so clearing roads always gets a city out within months. */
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
