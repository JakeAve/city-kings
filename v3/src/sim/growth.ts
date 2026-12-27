import type { Rules } from "../balance";
import { type City, density, roll, Use } from "./city";
import { farm } from "./farms";
import { rateOf } from "./income";
import { type Shares, type Supply, supplyOf } from "./grid";
import { powerOf } from "./power";
import { sizeOf } from "./trips";
import { waterOf } from "./water";
import type { Layout, Life } from "./world";

export type { Supply };
/** Sums for the whole city. They change lot by lot as it grows, so it never grows past what is there. */
export interface Totals {
  homes: number;
  shops: number;
  works: number;
  farm: number;
  /** Jobs that aren't on lots: businesses, and beyond the map. */
  otherJobs: number;
  /** By network. */
  power: Shares;
  water: Supply;
}

/** What can hold a lot back. */
export type Need =
  /** It is as big as its density allows. */
  | "density"
  | "tax"
  | "landValue"
  /** Works need a stadium, runway or pier for their biggest size. */
  | "boost"
  | "fire"
  | "pavedRoad"
  /** People here find no work, or Shops and Works no workers. */
  | "jobs"
  | "workers"
  | "shoppers"
  /** The city has enough homes for its jobs, or enough jobs for its people. */
  | "demand"
  | "power"
  | "water";
export interface Check {
  need: Need;
  has: number;
  needs: number;
  ok: boolean;
}

const LOT = { [Use.Homes]: "homes", [Use.Shops]: "shops", [Use.Works]: "works" } as const;
type Lot = keyof typeof LOT;
export const isLot = (use: number | undefined): use is Lot =>
  use === Use.Homes || use === Use.Shops || use === Use.Works;

export function totalsOf(city: City, rules: Rules, layout: Layout, life: Life): Totals {
  const totals: Totals = {
    homes: 0,
    shops: 0,
    works: 0,
    farm: 0,
    otherJobs: layout.firms.reduce((sum, firm) => sum + firm.jobs, 0),
    power: powerOf(city, rules, layout, life),
    water: waterOf(city, rules, layout),
  };
  for (const i of layout.streets.lots) {
    const use = city.use[i];
    totals[isLot(use) ? LOT[use] : "farm"] += sizeOf(city, rules, i);
  }
  return totals;
}

/** Land value with the boost of businesses. Works don't care about land value. */
function scoreOf(city: City, rules: Rules, { businesses }: Life, i: number, use: Lot): number {
  const base = use === Use.Works ? rules.growth.worksScore : city.value[i]!;
  return base * (1 + businesses.boost[LOT[use]]);
}

/** Everything a lot needs for its next level, most telling first. `putsUp` is the highest tax rate it stands. */
export function checksFor(
  city: City,
  rules: Rules,
  layout: Layout,
  life: Life,
  totals: Totals,
  i: number,
  putsUp: number,
): Check[] {
  const { growth, land } = rules;
  const { traffic, businesses, surroundings } = life;
  const use = city.use[i]! as Lot;
  const [level, door] = [city.level[i]!, layout.streets.door[i]!];
  const next = level + 1;
  const { top } = land[density(city, i)];
  const checks: Check[] = [];
  const atLeast = (need: Need, has: number, needs: number) =>
    checks.push({ need, has, needs, ok: has >= needs });
  const below = (need: Need, has: number, needs: number) =>
    checks.push({ need, has, needs, ok: has < needs });

  atLeast("density", top, next);
  if (next > top) return checks;
  below("tax", rateOf(city, i), putsUp - growth.taxMargin);
  atLeast(
    use === Use.Works ? "boost" : "landValue",
    scoreOf(city, rules, life, i, use),
    growth.needs[LOT[use]][next]!,
  );
  if (next >= growth.fireFrom) atLeast("fire", surroundings.cover.fire[i]!, growth.fireCover);
  if (next >= growth.pavedFrom) atLeast("pavedRoad", layout.streets.paved[i]!, 1);

  const jobs = totals.shops + totals.works;
  if (use === Use.Homes) {
    below("jobs", traffic.jobless[i]!, growth.joblessGrow);
    // New people need a job that is still open.
    atLeast("jobs", traffic.openJobs[door]!, 1);
    const all = jobs + totals.farm + totals.otherJobs;
    below("demand", totals.homes, all * growth.peoplePerJob);
  } else {
    if (level) {
      atLeast("workers", traffic.staffed[door]!, growth.workersGrow);
      if (use === Use.Shops)
        atLeast("shoppers", traffic.shoppers[door]! + businesses.visitors[i]!, growth.shoppersGrow);
    }
    below("demand", jobs, totals.homes * growth.jobsPerPerson + growth.jobsAhead);
  }
  for (const [need, { makes, uses }] of [
    ["power", supplyOf(layout.power, totals.power, i)],
    ["water", totals.water],
  ] as const) {
    const more = rules[need].uses[next]! - rules[need].uses[level]!;
    // Power is needed too when the next level uses no more: a dark lot never grows.
    if (more > 0 || (need === "power" && rules.power.uses[next])) atLeast(need, makes - uses, more);
  }
  return checks;
}

function isInTrouble(
  city: City,
  rules: Rules,
  layout: Layout,
  life: Life,
  dark: Uint8Array,
  i: number,
  putsUp: number,
): boolean {
  if (dark[i]) return true;
  const { growth } = rules;
  const { traffic, businesses } = life;
  const use = city.use[i]! as Lot;
  const door = layout.streets.door[i]!;
  if (rateOf(city, i) > putsUp + growth.taxMargin) return true;
  const needs = growth.needs[LOT[use]][city.level[i]!]!;
  if (scoreOf(city, rules, life, i, use) < needs - growth.slack) return true;
  if (use === Use.Homes) return traffic.jobless[i]! > growth.joblessLeave;
  if (traffic.staffed[door]! < growth.workersLeave) return true;
  const shoppers = traffic.shoppers[door]! + businesses.visitors[i]!;
  return use === Use.Shops && shoppers < growth.shoppersLeave;
}

/** A week of building and leaving. `hire` finds work for the new people of a home, or says no. */
export function grow(
  city: City,
  rules: Rules,
  layout: Layout,
  life: Life,
  putsUp: Float64Array,
  hire: (home: number, newPeople: number) => boolean,
) {
  const totals = totalsOf(city, rules, layout, life);
  farm(city, rules, layout, life);
  for (const i of layout.streets.lots) {
    const [use, level] = [city.use[i], city.level[i]!];
    if (!isLot(use)) continue;
    const checks = checksFor(city, rules, layout, life, totals, i, putsUp[i]!);
    if (checks.every((check) => check.ok) && roll(city) < rules.growth.grow) {
      const holds = rules.land.holds[LOT[use]];
      const more = holds[level + 1]! - holds[level]!;
      if (use === Use.Homes && !hire(i, more)) continue;
      city.level[i] = level + 1;
      totals[LOT[use]] += more;
      const supplies = { power: supplyOf(layout.power, totals.power, i), water: totals.water };
      for (const need of ["power", "water"] as const)
        supplies[need].uses += rules[need].uses[level + 1]! - rules[need].uses[level]!;
    } else if (
      level &&
      isInTrouble(city, rules, layout, life, totals.power.dark, i, putsUp[i]!) &&
      roll(city) < rules.growth.shrink
    )
      city.level[i] = level - 1;
  }
}
