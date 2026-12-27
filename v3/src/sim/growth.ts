import type { Rules } from "../balance";
import { type City, density, roll, Use } from "./city";
import { farm } from "./farms";
import { putUpOf, rateOf } from "./income";
import { type Shares, type Supply, supplyOf } from "./grid";
import { Layer, node, withinReach } from "./network";
import { powerOf } from "./power";
import { hire, jobsFor, MINUTE, sizeOf, forgetComers, shoppersNear, wouldCome } from "./trips";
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
  water: Shares;
}

/** What can hold a lot back. */
export type Need =
  /** It is as big as its density allows. */
  | "density"
  /** A heritage site keeps its size. */
  | "heritage"
  | "tax"
  | "landValue"
  /** Works need a stadium, runway or pier for their biggest size. */
  | "boost"
  | "fire"
  | "pavedRoad"
  /** Too many people here find no work, new ones would find none, or Shops and Works find no workers. */
  | "jobless"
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
    water: waterOf(city, rules, layout, life),
  };
  for (const i of layout.streets.lots) {
    const use = city.use[i];
    totals[isLot(use) ? LOT[use] : "farm"] += sizeOf(city, rules, i);
  }
  return totals;
}

/** Land value with the boost of businesses. Works don't care about land value. */
function scoreOf(
  city: City,
  rules: Rules,
  { businesses }: Life,
  i: number,
  use: Lot,
  isOffice: boolean,
): number {
  const base = use === Use.Works ? rules.growth.worksScore : city.value[i]!;
  if (isOffice)
    return (base + rules.growth.officeLand[density(city, i)]) * (1 + businesses.boost.shops);
  return base * (1 + businesses.boost[LOT[use]]);
}

/**
 * Everything a lot needs for its next level, most telling first. `putsUp` is the highest tax rate it stands.
 * `isQuick` leaves out what is slow to count: whether enough jobs are open for a home, and who would come to work at the
 * first Shop or workplace on a street.
 */
export function checksFor(
  city: City,
  rules: Rules,
  layout: Layout,
  life: Life,
  totals: Totals,
  i: number,
  putsUp: number,
  isQuick = false,
): Check[] {
  return tryLot(city, rules, layout, life, totals, i, putsUp, isQuick).checks;
}

/** An open lot keeps its kind. An empty one on Shops land opens as a Shop if it can, and else as an office. */
function tryLot(...lot: [...LotAt, isQuick: boolean]): { checks: Check[]; isOffice: boolean } {
  const [city, , , , , i] = lot;
  if (city.use[i] !== Use.Shops || city.level[i]) {
    const isOffice = city.office[i] === 1;
    return { checks: checksAs(isOffice, ...lot), isOffice };
  }
  const shop = checksAs(false, ...lot);
  if (shop.every(({ ok }) => ok)) return { checks: shop, isOffice: false };
  const office = checksAs(true, ...lot);
  return office.every(({ ok }) => ok)
    ? { checks: office, isOffice: true }
    : { checks: shop, isOffice: false };
}

function checksAs(
  isOffice: boolean,
  ...[city, rules, layout, life, totals, i, putsUp, isQuick]: [...LotAt, isQuick: boolean]
): Check[] {
  const { growth, land } = rules;
  const { traffic, businesses, surroundings } = life;
  const use = city.use[i]! as Lot;
  const [level, door] = [city.level[i]!, layout.streets.door[i]!];
  const next = level + 1;
  const kept = city.heritage[i]!;
  const top = kept || land[density(city, i)].top;
  const checks: Check[] = [];
  const atLeast = (need: Need, has: number, needs: number) =>
    checks.push({ need, has, needs, ok: has >= needs });
  const below = (need: Need, has: number, needs: number) =>
    checks.push({ need, has, needs, ok: has < needs });

  atLeast(kept ? "heritage" : "density", top, next);
  if (next > top) return checks;
  below("tax", rateOf(city, i), putsUp - growth.taxMargin);
  atLeast(
    use === Use.Works ? "boost" : "landValue",
    scoreOf(city, rules, life, i, use, isOffice),
    growth.needs[isOffice ? "offices" : LOT[use]][next]!,
  );
  if (next >= growth.fireFrom) atLeast("fire", surroundings.cover.fire[i]!, growth.fireCover);
  if (next >= growth.pavedFrom) atLeast("pavedRoad", layout.streets.paved[i]!, 1);

  const jobs = totals.shops + totals.works;
  if (use === Use.Homes) {
    below("jobless", traffic.jobless[i]!, growth.joblessGrow);
    const holds = land.holds.homes;
    if (isQuick) atLeast("jobs", traffic.openJobs[door]!, 1);
    else {
      const { has, needs } = jobsFor(city, rules, layout, traffic, i, holds[next]! - holds[level]!);
      atLeast("jobs", has, needs);
    }
    const all = jobs + totals.farm + totals.otherJobs;
    below("demand", totals.homes, all * growth.peoplePerJob);
  } else {
    const waiting = () => (traffic.waiting ??= waitingForJobs(city, rules, layout, life, totals));
    const open = traffic.lotJobsAt[door]!;
    const { workersGrow, workersLeave } = growth;
    // With the jobs of a lot that opens, enough of all jobs on its street are still taken, or it would soon close again.
    const toOpen = open
      ? Math.min(workersGrow, workersLeave * (1 + land.holds[LOT[use]][1]! / open))
      : workersLeave;
    if (level || traffic.jobsAt[door])
      atLeast(
        "workers",
        traffic.staffed[door]!,
        level || (isOffice && open) ? workersGrow : toOpen,
      );
    // That the few jobs of a bus stop are taken doesn't say that anybody would come to work in a Shop.
    if (!level && !open && !isQuick) {
      // An empty lot opens where it would last. The first on its street asks who would come, which is slow.
      const holds = land.holds[LOT[use]][1]!;
      const enough = growth.workersGrow * holds;
      const come = wouldCome(city, rules, layout, traffic, door, enough, waiting);
      atLeast("workers", come / holds, growth.workersGrow);
    }
    if (use === Use.Shops && !isOffice) {
      const more = land.holds.shops[next]! - land.holds.shops[level]!;
      atLeast(
        "shoppers",
        shoppersNear(rules, layout, traffic, door, more, waiting) + businesses.visitors[i]!,
        level ? growth.shoppersGrow : growth.shoppersOpen,
      );
    }
    below("demand", jobs, totals.homes * growth.jobsPerPerson + growth.jobsAhead);
  }
  for (const [need, { makes, uses }] of [
    ["power", supplyOf(layout.power, totals.power, i)],
    ["water", supplyOf(layout.water, totals.water, i)],
  ] as const) {
    const more = rules[need].uses[next]! - rules[need].uses[level]!;
    // Also when the next level uses no more: a lot without power or water never grows.
    if (rules[need].uses[next]) atLeast(need, makes - uses, more);
  }
  return checks;
}

/** What a lot still needs for its next level, the first thing first. Nothing when it grows. */
export function missingFor(...lot: LotAt): Need[] {
  const failed = (isQuick: boolean) =>
    checksFor(...lot, isQuick).flatMap(({ ok, need }) => (ok ? [] : [need]));
  const missing = failed(true);
  // Counting jobs is slow in a big city, and only matters when all else is fine.
  return missing.some((need) => need !== "power" && need !== "water") ? missing : failed(false);
}

/**
 * By street: the people who would move in, or into a bigger home, if there were jobs. Or a town would wait for jobs, and they
 * for it. Counting jobs for each home is slow, so one look for the whole city finds who is far from a place with many.
 */
function waitingForJobs(city: City, rules: Rules, layout: Layout, life: Life, totals: Totals) {
  const all = new Map<number, number>();
  const { homes } = rules.land.holds;
  const limit = Math.round(rules.trips.workMinutes * MINUTE);
  const many = withinReach(layout.net, life.traffic.openPlaces, limit, true, rules.growth.manyJobs);
  for (const i of layout.streets.lots) {
    if (city.use[i] !== Use.Homes) continue;
    const at = node(Layer.Foot, layout.streets.door[i]!);
    if (many[at]) continue;
    const putsUp = Object.values(putUpOf(city, rules, layout, life, i)).reduce((a, b) => a + b, 0);
    const checks = checksFor(city, rules, layout, life, totals, i, putsUp, true);
    if (checks.some(({ ok, need }) => !ok && need !== "jobs" && need !== "demand")) continue;
    const level = city.level[i]!;
    all.set(at, (all.get(at) ?? 0) + homes[level + 1]! - homes[level]!);
  }
  return all;
}

type LotAt = [
  city: City,
  rules: Rules,
  layout: Layout,
  life: Life,
  totals: Totals,
  i: number,
  putsUp: number,
];

function isInTrouble(
  city: City,
  rules: Rules,
  layout: Layout,
  life: Life,
  { power, water }: Totals,
  i: number,
  putsUp: number,
): boolean {
  if (power.dark[i] || water.dark[i]) return true;
  const { growth } = rules;
  const { traffic, businesses } = life;
  const use = city.use[i]! as Lot;
  const door = layout.streets.door[i]!;
  if (rateOf(city, i) > putsUp + growth.taxMargin) return true;
  const needs = growth.needs[city.office[i] ? "offices" : LOT[use]][city.level[i]!]!;
  if (scoreOf(city, rules, life, i, use, city.office[i] === 1) < needs - growth.slack) return true;
  if (use === Use.Homes) return traffic.jobless[i]! > growth.joblessLeave;
  if (traffic.staffed[door]! < growth.workersLeave) return true;
  if (use !== Use.Shops || city.office[i]) return false;
  const shoppers = shoppersNear(rules, layout, traffic, door, 0) + businesses.visitors[i]!;
  return shoppers < growth.shoppersLeave;
}

/** A week of building and leaving. */
export function grow(city: City, rules: Rules, layout: Layout, life: Life, putsUp: Float64Array) {
  const totals = totalsOf(city, rules, layout, life);
  farm(city, rules, layout, life);
  forgetComers(life.traffic);
  for (const i of layout.streets.lots) {
    const [use, level] = [city.use[i], city.level[i]!];
    if (!isLot(use)) continue;
    // Chance comes first, because it leaves few lots to look at, and looking is slow.
    if (
      roll(city) < rules.growth.grow &&
      checksFor(city, rules, layout, life, totals, i, putsUp[i]!, true).every(({ ok }) => ok)
    ) {
      const holds = rules.land.holds[LOT[use]];
      const more = holds[level + 1]! - holds[level]!;
      if (use === Use.Homes) {
        if (!hire(city, rules, layout, life.traffic, i, more)) continue;
      } else if (!level) {
        const all = tryLot(city, rules, layout, life, totals, i, putsUp[i]!, false);
        if (!all.checks.every((check) => check.ok)) continue;
        city.office[i] = all.isOffice ? 1 : 0;
      }
      city.level[i] = level + 1;
      totals[LOT[use]] += more;
      for (const need of ["power", "water"] as const)
        supplyOf(layout[need], totals[need], i).uses +=
          rules[need].uses[level + 1]! - rules[need].uses[level]!;
    } else if (
      level &&
      roll(city) < rules.growth.shrink &&
      isInTrouble(city, rules, layout, life, totals, i, putsUp[i]!)
    ) {
      city.level[i] = level - 1;
      if (level === 1) city.office[i] = 0;
    }
  }
}
