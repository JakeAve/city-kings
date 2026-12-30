import type { Rules } from "../balance";
import { around, BY_DENSITY, type City, density, SIZE, Use, xOf, yOf } from "./city";
import { spread } from "./fields";
import type { Explain } from "./explain";
import type { Check, Need } from "./growth";
import { levelUp } from "./levels";
import { sizeOf, type Traffic, type WorkProblem } from "./trips";

// Rounded so that a number that isn't enough never looks enough.
const down = (n: number) => `${Math.floor(n * 10 + 1e-6) / 10}`;
const up = (n: number) => `${Math.ceil(n * 10 - 1e-6) / 10}`;
const share = (n: number, round = down) => `${round(n * 100)}%`;

const FAR_JOBS: Record<WorkProblem, string> = {
  noJobs: "no job in the city is open",
  noWay: "no road leads to the open ones",
  tooFar: "the open ones are too far away",
  bridgeFull: "a full bridge is in the way",
  streetsFull: "full streets are in the way",
};

const RISES: Record<string, string | Partial<Record<Explain["is"], string>>> = {
  tax: "a lower tax",
  safe: "less crime",
  green: "more parks or water nearby",
  calm: "a quieter place, or one with many Shops, offices, parks and little crime",
  near: "a shorter way to work",
  shops: "more Shops in reach",
  fun: "stadiums",
  neighbors: "well-built lots around it",
  busy: { shops: "more workers and shoppers", offices: "more workers", works: "more workers" },
  trade: {
    shops: "airports, seaports and stadiums",
    offices: "airports, seaports and stadiums",
    works: "airports and seaports",
  },
};
/** How many ways to raise the desire the note names. */
const MOST_RISES = 3;

/** What would raise the desire to build on a lot, or null if nothing would. */
export function desireWords(
  is: Explain["is"],
  rises: readonly { part: string; by: number }[],
): string | null {
  const ways = rises
    .filter(({ by }) => by >= 0.01)
    .slice(0, MOST_RISES)
    .map(({ part, by }) => {
      const words = RISES[part]!;
      return `${Math.floor(by * 100)} with ${typeof words === "string" ? words : words[is]}`;
    });
  const last = ways.pop();
  return last
    ? `It would rise by up to ${[...(ways.length ? [ways.join(", ")] : []), last].join(" and ")}`
    : null;
}

/** What a lot needs for its next size, with the number. */
export function nextSize(
  city: City,
  rules: Rules,
  i: number,
  checks: readonly Check[],
  problem: WorkProblem | null,
  /** No Shop or workplace on its street is open yet, so it asks who would come. */
  isFirst: boolean,
  /** Why this place has too little power or water. */
  lacks: { power?: string | null; water?: string | null },
  /** What would raise its desire. */
  aboutDesire: string | null,
): string {
  const { growth, roads, trips, land } = rules;
  // Also a farm without a street, which has no density.
  if (!checks.length) return `It needs a street within ${roads.reach} tiles`;
  const next = levelUp(city, rules, i);
  const isHome = city.use[i] === Use.Homes;
  const supply = (kind: "power" | "water") => (has: number, needs: number) => {
    const more = needs > 0 ? `${needs} more ${kind}` : kind;
    const why = lacks[kind];
    return why ? `${more}. ${why}` : `${more}, and ${down(Math.max(0, has))} is left`;
  };
  const words: Record<
    Exclude<Need, "density" | "heritage">,
    (has: number, needs: number) => string
  > = {
    desire: (has, needs) =>
      `a desire to build of ${Math.ceil(needs * 100 - 1e-6)}, and it is ${Math.floor(has * 100)}${aboutDesire ? `. ${aboutDesire}` : ""}`,
    landValue: (has, needs) => `a land value of ${up(needs)}, and it is ${down(has)}`,
    boost: (has, needs) => {
      const over = (score: number) => Math.max(0, score / growth.worksScore - 1);
      return `a boost of ${share(over(needs), up)} from airports and seaports, and it is ${share(over(has))}`;
    },
    fire: (has, needs) => `fire cover of ${share(needs)}, and it is ${share(has)}`,
    betterRoad: (_, needs) =>
      needs > 2
        ? `a plain road or better within ${roads.reach} tiles`
        : `an unpainted road or better within ${roads.reach} tiles, because a dirt road has room for fewer houses`,
    jobless: (has, needs) =>
      `fewer than ${share(needs)} of its people without a job, and it is ${share(has, up)}`,
    jobs: (has, needs) =>
      `${needs} open jobs within ${trips.workMinutes} minutes by car, and ${has} are left for new people${problem ? `: ${FAR_JOBS[problem]}` : ""}`,
    workers: (has, needs) =>
      isFirst && needs === growth.workersGrow
        ? `people who would come to work here for ${share(needs)} of its jobs, and there are enough for ${share(has)}`
        : `${share(needs)} of the jobs on its street taken, and it is ${share(has)}`,
    shoppers: (has, needs) =>
      `${needs} shoppers within ${trips.shopMinutes} minutes by car for each Retail job there, and with its new jobs there are ${Math.floor(has * 100) / 100}`,
    officeWorkers: (has, needs) =>
      `more people of high or middle income in the city: ${needs} office jobs need them, and there are enough for ${Math.floor(has)}`,
    demand: (has, needs) =>
      isHome
        ? `more jobs: the city has ${has} people, and enough jobs for ${Math.floor(needs)}`
        : `more people: Retail, Office and Works have ${has} jobs, and there are people for ${Math.floor(needs)}`,
    power: supply("power"),
    water: supply("water"),
  };
  const failed = checks.find((check) => !check.ok);
  if (!failed) return `It has all it needs for level ${next}`;
  if (failed.need === "heritage") return "It is a heritage site, so it keeps its size";
  if (failed.need === "density") {
    const name = density(city, i);
    const better = BY_DENSITY[BY_DENSITY.indexOf(name) + 1];
    const more = better ? `. On ${better} land it could reach level ${land[better].top}` : "";
    return `It is as big as ${name} land allows${more}`;
  }
  return `Level ${next} needs ${words[failed.need](failed.has, failed.needs)}`;
}

/** Where the people live who find no Shop, as a sentence, or null if there are none. */
export function shoplessWords(city: City, rules: Rules, { shopless }: Traffic): string | null {
  const reach = rules.trips.shoplessNear;
  const people = Float32Array.from({ length: SIZE }, (_, i) =>
    shopless[i] ? shopless[i]! * sizeOf(city, rules, i) : 0,
  );
  const near = spread(people, reach);
  let best = -1;
  // On a home, or it could be a place between two towns.
  for (let i = 0; i < SIZE; i++) if (people[i] && (best < 0 || near[i]! > near[best]!)) best = i;
  if (best < 0) return null;
  let there = 0;
  around(best, reach, (i) => void (there += people[i]!));
  const isMost = there > people.reduce((sum, n) => sum + n, 0) / 2;
  return `${isMost ? "Most" : "Many"} people without a Shop in reach live around ${xOf(best)}, ${yOf(best)}`;
}
