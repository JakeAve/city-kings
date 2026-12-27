import type { Rules } from "../balance";
import { around, type City, DENSITIES, density, SIZE, Use, xOf, yOf } from "./city";
import { spread } from "./fields";
import type { Check, Need } from "./growth";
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

/** One sentence on what a lot needs for its next size, with the number. */
export function nextSize(
  city: City,
  rules: Rules,
  i: number,
  checks: readonly Check[],
  problem: WorkProblem | null,
  /** Why this place has too little power or water. */
  lacks: { power?: string | null; water?: string | null },
): string {
  const { growth, roads, trips, land } = rules;
  const next = city.level[i]! + 1;
  const isHome = city.use[i] === Use.Homes;
  // The first Shop or workplace on its street has nobody yet. It needs as many as one that grows.
  const isFirst = (needs: number, toGrow: number) => !city.level[i] && needs === toGrow;
  const supply = (kind: "power" | "water") => (has: number, needs: number) => {
    const more = needs > 0 ? `${needs} more ${kind}` : kind;
    const why = lacks[kind];
    return why ? `${more}. ${why}` : `${more}, and ${down(Math.max(0, has))} is left`;
  };
  const words: Record<
    Exclude<Need, "density" | "heritage">,
    (has: number, needs: number) => string
  > = {
    tax: (has, needs) => `a tax under ${down(needs)}%, and it is ${up(has)}%`,
    landValue: (has, needs) => `a land value of ${up(needs)}, and it is ${down(has)}`,
    boost: (has, needs) => {
      const over = (score: number) => Math.max(0, score / growth.worksScore - 1);
      return `a boost of ${share(over(needs), up)} from airports and seaports, and it is ${share(over(has))}`;
    },
    fire: (has, needs) => `fire cover of ${share(needs)}, and it is ${share(has)}`,
    pavedRoad: () => `a road better than dirt within ${roads.reach} tiles`,
    jobless: (has, needs) =>
      `fewer than ${share(needs)} of its people without a job, and it is ${share(has, up)}`,
    jobs: (has, needs) =>
      `${needs} open jobs within ${trips.workMinutes} minutes by car, and there are ${has}${problem ? `: ${FAR_JOBS[problem]}` : ""}`,
    workers: (has, needs) =>
      isFirst(needs, growth.workersGrow)
        ? `people who would come to work here for ${share(needs)} of its jobs, and there are enough for ${share(has)}`
        : `${share(needs)} of the jobs on its street taken, and it is ${share(has)}`,
    shoppers: (has, needs) =>
      isFirst(needs, growth.shoppersGrow)
        ? `${needs} people for each of its jobs who would come to shop here, and there are ${Math.floor(has * 100) / 100}`
        : `${needs} shoppers for each job on its street, and there are ${Math.floor(has * 100) / 100}`,
    demand: (has, needs) =>
      isHome
        ? `more jobs: the city has ${has} people, and enough jobs for ${Math.floor(needs)}`
        : `more people: Shops and Works have ${has} jobs, and there are people for ${Math.floor(needs)}`,
    power: supply("power"),
    water: supply("water"),
  };
  const failed = checks.find((check) => !check.ok);
  if (!checks.length) return `It needs a street within ${roads.reach} tiles`;
  if (!failed) return `It has all it needs for level ${next}`;
  if (failed.need === "heritage") return "It is a heritage site, so it keeps its size";
  if (failed.need === "density") {
    const name = density(city, i);
    const better = DENSITIES[DENSITIES.indexOf(name) + 1];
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
