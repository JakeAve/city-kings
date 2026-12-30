import type { Thing } from "../bench/pen";
import type { BuildingType, Density, LotUse, RoadKind, Taxes } from "../src/sim";

/** How a robot plays. It is no clever player: it does what a person with these habits would. */
export interface Habits {
  road: RoadKind;
  /** How much of each it wants, counted in people and jobs. */
  mix: Record<Exclude<LotUse, "offices">, number>;
  /** The part of the jobs of its Works that it would rather have in offices. */
  offices: number;
  density: Record<LotUse, Density>;
  taxes: Taxes;
  /** How many points it moves its taxes up or down, when few or many lots mind them. */
  taxSteps: number;
  /** Park tiles in each block of homes, in rows of 2. */
  parks: number;
  /** Power plants it knows, small first. It buys the biggest it has money for. */
  plants: BuildingType[];
  /** It looks ahead: power and water before they run out, and money kept for a bad month. */
  plansAhead: boolean;
  police: boolean;
  fire: boolean;
  /** Avenues in place of streets that are full. */
  widens: boolean;
  buses: boolean;
  /** Works stand together at one side, for when they are dirty. */
  tidy: boolean;
  /** Streets that leave the map, for the jobs beyond it. */
  waysOut: number;
  /** One of these for every so many people. */
  businesses: Partial<Record<Thing, number>>;
}

const flat = (rate: number): Taxes => ({
  low: rate,
  middle: rate,
  high: rate,
  shops: rate,
  offices: rate,
  works: rate,
});

const careful: Habits = {
  road: "road",
  mix: { homes: 1, shops: 0.45, works: 0.55 },
  offices: 0.3,
  density: { homes: "medium", shops: "medium", offices: "medium", works: "light" },
  taxes: flat(8),
  taxSteps: 3,
  parks: 4,
  plants: ["wind", "coal", "nuclear"],
  plansAhead: true,
  police: true,
  fire: true,
  widens: true,
  buses: false,
  tidy: false,
  waysOut: 0,
  businesses: { pier: 40_000, runway: 60_000 },
};

export const ROBOTS = {
  careful,
  /** Marks mostly homes and forgets the rest, until people say what is missing. */
  careless: {
    ...careful,
    road: "dirt",
    mix: { homes: 1, shops: 0.3, works: 0.3 },
    offices: 0,
    taxes: flat(7),
    taxSteps: 0,
    parks: 0,
    plants: ["coal"],
    plansAhead: false,
    police: false,
    fire: false,
    widens: false,
    businesses: {},
  },
  greedy: { ...careful, taxes: flat(12), taxSteps: 0, parks: 0 },
  /** Houses, parks and streets out of town. */
  suburb: {
    ...careful,
    mix: { homes: 1, shops: 0.35, works: 0.1 },
    offices: 0.5,
    density: { homes: "light", shops: "light", offices: "light", works: "light" },
    taxes: { low: 7, middle: 9, high: 13, shops: 9, offices: 9, works: 9 },
    parks: 8,
    plants: ["wind", "solar"],
    waysOut: 4,
    businesses: {},
  },
  factory: {
    ...careful,
    mix: { homes: 1, shops: 0.25, works: 0.8 },
    offices: 0.1,
    density: { homes: "medium", shops: "medium", offices: "medium", works: "heavy" },
    tidy: true,
    businesses: { pier: 12_000 },
  },
  metro: {
    ...careful,
    mix: { homes: 1, shops: 0.65, works: 0.4 },
    offices: 0.6,
    density: { homes: "heavy", shops: "heavy", offices: "heavy", works: "medium" },
    buses: true,
    businesses: { stadium1: 40_000, runway: 40_000, pier: 40_000 },
  },
} as const satisfies Record<string, Habits>;
export type RobotName = keyof typeof ROBOTS;
