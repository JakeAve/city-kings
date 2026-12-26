import {
  CLASSES,
  FIRST_SCORE,
  HOUSING_PER_VALUE,
  JOB_WEIGHT,
  MAX_SCORE,
  PEOPLE_IN_UNIT,
  POLL_OUT_OF,
  POLL_TRIES,
  POLL_VOTES,
  PROBLEM_MAX,
  PROBLEM_PER_FIRE,
  PROBLEM_PER_TAX,
  PROBLEMS_SHOWN,
  SCORE_LOW_DEMAND,
  SCORE_ROADS,
  SCORE_SERVICE,
  SCORE_SETBACK,
  SCORE_SHRINKING,
  VOTERS,
  WORTH,
} from "../balance";
import type { Census } from "./census";
import type { City, Problem, Reading } from "./city";
import { chance, CIVIC_TILES, stepOf } from "./city";
import { wanted, ZONES } from "./demand";
import { averages } from "./fields";

/** Puts the totals of a count into the city. */
export function recordCount(city: City, counted: Census) {
  city.count = { ...counted.units };
  const { homes, shops, works } = city.count;
  city.people = Math.round(PEOPLE_IN_UNIT * (homes + JOB_WEIGHT * (shops + works)));
}

export function readingOf(city: City): Reading {
  const { homes, shops, works } = city.count;
  return {
    step: stepOf(city),
    homes,
    shops,
    works,
    people: city.people,
    funds: city.funds,
    ...averages(city),
  };
}

const classIndex = (people: number) =>
  CLASSES.findLastIndex((c) => people > c.above || c.above === 0);
/** What a city of this many people is called. */
export const classOf = (people: number) => CLASSES[classIndex(people)]!.name;
/** The class it has just reached for the first time, or null. Ask before the newest reading is kept. */
export function newClass(city: City): string | null {
  const most = [...city.months, ...city.years].reduce((top, r) => Math.max(top, r.people), 0);
  return classIndex(city.people) > classIndex(most) ? classOf(city.people) : null;
}

export function problemsOf(city: City, counted: Census): Record<Problem, number> {
  const { crime, pollution, landValue, traffic } = averages(city);
  const { homes, shops, works } = city.count;
  const jobs = JOB_WEIGHT * (shops + works);
  const most = (n: number) => Math.max(0, Math.min(PROBLEM_MAX, n));
  return {
    crime,
    pollution,
    housing: landValue * HOUSING_PER_VALUE,
    taxes: city.taxRate * PROBLEM_PER_TAX,
    traffic: most(traffic),
    unemployment: jobs ? most((homes / jobs - 1) * PROBLEM_MAX) : 0,
    fire: most(counted.burning * PROBLEM_PER_FIRE),
  };
}

/** Once a year: how well the city is run, and what its people think. */
export function judge(city: City, counted: Census) {
  const values = problemsOf(city, counted);
  const old = city.report?.score ?? FIRST_SCORE;
  const goal = Math.max(0, Math.min(MAX_SCORE, scoreNow(city, counted, values)));
  const score = Math.round((old + goal) / 2);
  let approval = 0;
  for (let n = 0; n < VOTERS; n++) if (chance(city, score / MAX_SCORE)) approval++;
  city.report = {
    score,
    scoreChange: score - old,
    approval: Math.round((approval / VOTERS) * 100),
    problems: poll(city, values),
    assessed: assess(counted),
  };
}

function scoreNow(city: City, counted: Census, values: Record<Problem, number>) {
  const worry = Math.min(256, Object.values(values).reduce((sum, n) => sum + n, 0) / 3);
  let score = Math.min(MAX_SCORE, (256 - worry) * 4);
  for (const need of Object.values(city.needs)) if (need) score *= SCORE_SETBACK;
  score -= (1 - city.effect.roads) * SCORE_ROADS;
  score *= 1 - SCORE_SERVICE * (1 - city.effect.police);
  score *= 1 - SCORE_SERVICE * (1 - city.effect.fire);
  for (const zone of ZONES) if (wanted(city, zone) < SCORE_LOW_DEMAND) score *= SCORE_SETBACK;
  const before = city.years.at(-1)?.people ?? 0;
  const change = city.people - before;
  if (change > 0) score *= 1 + change / city.people;
  else if (change < 0) score *= SCORE_SHRINKING + change / before;
  score -= values.fire + city.taxRate;
  return counted.allLots ? score * (1 - counted.dark / counted.allLots) : score;
}

/** Asks people at random what bothers them. The worse a problem is, the more of them name it. */
function poll(city: City, values: Record<Problem, number>) {
  const names = Object.keys(values) as Problem[];
  const votes = new Map<Problem, number>();
  let cast = 0;
  for (let n = 0; n < POLL_TRIES && cast < POLL_VOTES; n++) {
    const problem = names[n % names.length]!;
    if (!chance(city, values[problem] / POLL_OUT_OF)) continue;
    votes.set(problem, (votes.get(problem) ?? 0) + 1);
    cast++;
  }
  return [...votes]
    .map(([problem, count]) => ({ problem, share: Math.round((count / cast) * 100) }))
    .sort((a, b) => b.share - a.share)
    .slice(0, PROBLEMS_SHOWN);
}

function assess({ roads, rails, buildings }: Census) {
  let worth = roads * WORTH.road + rails * WORTH.rail;
  for (const [name, tile] of Object.entries(CIVIC_TILES))
    if (name in WORTH) worth += buildings[tile]! * WORTH[name as keyof typeof WORTH];
  return worth;
}
