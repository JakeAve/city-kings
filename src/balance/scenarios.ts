import { STEPS_IN_MONTH } from "./time";

/** What a scenario can ask for. Crime and traffic are the year's average, the rest is how things stand in January. */
export type Measure = "people" | "funds" | "score" | "crime" | "traffic";
export type Goal = { measure: Measure } & ({ atLeast: number } | { atMost: number });

type Rules = {
  year: number;
  /** Easy, medium or hard, as in `START_FUNDS`. */
  difficulty: 0 | 1 | 2;
  funds: number;
  taxRate: number;
  /** Time to reach every goal at once. It is checked each January. */
  years: number;
  /** The first January that can be won, so that the trouble comes first. */
  from: number;
  goals: Goal[];
  /** When the trouble strikes, in steps from the start. */
  strikes: number[];
};

const MONTH = STEPS_IN_MONTH;

export const SCENARIO_RULES = {
  drowsyHollow: {
    year: 1900,
    difficulty: 0,
    funds: 5_000,
    taxRate: 7,
    years: 30,
    from: 1,
    goals: [{ measure: "people", atLeast: 20_000 }],
    strikes: [],
  },
  shaleRidge: {
    year: 1911,
    difficulty: 0,
    funds: 20_000,
    taxRate: 7,
    years: 5,
    from: 3,
    goals: [{ measure: "people", atLeast: 20_000 }],
    strikes: [2, MONTH, 3 * MONTH],
  },
  threeWeirs: {
    year: 1927,
    difficulty: 0,
    funds: 20_000,
    taxRate: 7,
    years: 8,
    from: 3,
    goals: [{ measure: "people", atLeast: 40_000 }],
    strikes: [MONTH, 6 * MONTH, 11 * MONTH, 17 * MONTH, 23 * MONTH],
  },
  cartwheel: {
    year: 1965,
    difficulty: 1,
    funds: 20_000,
    taxRate: 7,
    years: 10,
    from: 3,
    goals: [
      { measure: "traffic", atMost: 45 },
      { measure: "people", atLeast: 40_000 },
    ],
    strikes: [],
  },
  portBarbel: {
    year: 1957,
    difficulty: 1,
    funds: 20_000,
    taxRate: 7,
    years: 5,
    from: 2,
    goals: [{ measure: "score", atLeast: 550 }],
    strikes: [2, 7 * MONTH, 15 * MONTH],
  },
  boltham: {
    year: 1974,
    difficulty: 1,
    funds: 15_000,
    taxRate: 7,
    years: 10,
    from: 3,
    goals: [
      { measure: "crime", atMost: 70 },
      { measure: "people", atLeast: 25_000 },
    ],
    strikes: [],
  },
  everlight: {
    year: 2010,
    difficulty: 2,
    funds: 20_000,
    taxRate: 5,
    years: 5,
    from: 2,
    goals: [{ measure: "score", atLeast: 450 }],
    strikes: [2],
  },
  pennywhistle: {
    year: 1932,
    difficulty: 1,
    funds: 300,
    taxRate: 7,
    years: 12,
    from: 1,
    goals: [
      { measure: "funds", atLeast: 4_000 },
      { measure: "people", atLeast: 15_000 },
    ],
    strikes: [],
  },
} as const satisfies Record<string, Rules>;

/** The part of the ways full lots start out joined into bigger buildings. */
export const TOWN_JOINS = 0.3;
