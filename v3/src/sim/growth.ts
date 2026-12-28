import type { Rules } from "../balance";
import { type City, density, roll, Use, WEEKS_A_MONTH } from "./city";
import { farm } from "./farms";
import { limitOf, rateOf } from "./income";
import { type Shares, type Supply, supplyOf } from "./grid";
import { jobsFor, newDrivers, shoppersNear, type Waiting, wouldCome } from "./nearby";
import { FAR, footOf } from "./network";
import { powerOf } from "./power";
import { comersFor, KINDS, farFromJobs, hire, isJobNear, sizeOf, takesTurns } from "./trips";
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
  const { inRows } = layout.streets;
  const sums = [0, 0, 0, 0, 0, 0];
  for (let k = 0; k < inRows.length; k++)
    sums[city.use[inRows[k]!]!]! += sizeOf(city, rules, inRows[k]!);
  totals.homes = sums[Use.Homes]!;
  totals.shops = sums[Use.Shops]!;
  totals.works = sums[Use.Works]!;
  totals.farm = sums[Use.Farm]!;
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
    if (isQuick) atLeast("jobs", isJobNear(layout, traffic, door) ? 1 : 0, 1);
    else {
      const { has, needs } = jobsFor(city, rules, layout, traffic, i, holds[next]! - holds[level]!);
      atLeast("jobs", has, needs);
    }
    const all = jobs + totals.farm + totals.otherJobs;
    below("demand", totals.homes, all * growth.peoplePerJob);
  } else {
    const waiting = () => (life.waiting ??= waitingForJobs(city, rules, layout, life, totals));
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
      const come = wouldCome(rules, layout, traffic, door, enough, waiting);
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
 * The people who would move in, or into a bigger home, if there were jobs. Or a town would wait for jobs, and they for it.
 * Homes near a place with many open jobs don't wait.
 */
function waitingForJobs(
  city: City,
  rules: Rules,
  layout: Layout,
  life: Life,
  totals: Totals,
): Waiting {
  const { net, streets } = layout;
  const all = new Float32Array(net.nodeAt.length);
  const { homes } = rules.land.holds;
  const toMany = farFromJobs(rules, layout, life.traffic);
  for (const i of streets.inRows) {
    if (city.use[i] !== Use.Homes) continue;
    const at = footOf(net, streets.door[i]!);
    if (toMany[at]! < FAR) continue;
    const putsUp = limitOf(city, rules, layout, life, i);
    const checks = checksFor(city, rules, layout, life, totals, i, putsUp, true);
    if (checks.some(({ ok, need }) => !ok && need !== "jobs" && need !== "demand")) continue;
    const level = city.level[i]!;
    all[at]! += homes[level + 1]! - homes[level]!;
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
export function grow(city: City, rules: Rules, layout: Layout, life: Life) {
  const putsUp = (i: number) => limitOf(city, rules, layout, life, i);
  const totals = totalsOf(city, rules, layout, life);
  farm(city, rules, layout, life);
  // What happens never depends on who asked before.
  life.waiting = undefined;
  /** Homes that have all they need, but for a job for everybody. By street, how many of their people drive. */
  const homes: number[] = [];
  const drivers = new Float32Array(layout.net.nodeAt.length);
  /** Empty lots that would be the first Shop or workplace on their street, and their jobs by street. */
  const firsts: { i: number; isOffice: boolean }[] = [];
  const jobs = new Float32Array(drivers.length);
  // Each of these needs a search of the whole map. So where that is slow homes grow every other week, when people look
  // for work right after, and such lots open once a month, in a week when nobody does.
  const isFirst = (i: number, level: number) =>
    !level && !life.traffic.lotJobsAt[layout.streets.door[i]!];
  const inWeeks = (weeks: number, from: number) =>
    city.week % weeks === from ? 1 - (1 - rules.growth.grow) ** weeks : 0;
  const [toMove, toOpen] = takesTurns(rules, layout)
    ? [inWeeks(KINDS.length, 0), inWeeks(WEEKS_A_MONTH, 1)]
    : [rules.growth.grow, rules.growth.grow];
  const chanceOf = (use: Lot, i: number, level: number) =>
    use === Use.Homes ? toMove : isFirst(i, level) ? toOpen : rules.growth.grow;
  const doorOf = (i: number) => footOf(layout.net, layout.streets.door[i]!);
  for (const i of layout.streets.lots) {
    const [use, level] = [city.use[i], city.level[i]!];
    if (!isLot(use)) continue;
    // Chance comes first, because it leaves few lots to look at, and looking is slow.
    if (
      roll(city) < chanceOf(use, i, level) &&
      checksFor(city, rules, layout, life, totals, i, putsUp(i), true).every(({ ok }) => ok)
    ) {
      const holds = rules.land.holds[LOT[use]];
      const more = holds[level + 1]! - holds[level]!;
      if (use === Use.Homes) {
        homes.push(i);
        drivers[doorOf(i)]! += newDrivers(city, rules, i, more);
      } else if (!level) {
        const all = tryLot(city, rules, layout, life, totals, i, putsUp(i), false);
        if (!all.checks.every((check) => check.ok)) continue;
        if (isFirst(i, level)) {
          firsts.push({ i, isOffice: all.isOffice });
          jobs[doorOf(i)]! += more;
          continue;
        }
        city.office[i] = all.isOffice ? 1 : 0;
      }
      if (use !== Use.Homes) city.level[i] = level + 1;
      totals[LOT[use]] += more;
      for (const need of ["power", "water"] as const)
        supplyOf(layout[need], totals[need], i).uses +=
          rules[need].uses[level + 1]! - rules[need].uses[level]!;
    } else if (
      level &&
      roll(city) < rules.growth.shrink &&
      isInTrouble(city, rules, layout, life, totals, i, putsUp(i))
    ) {
      city.level[i] = level - 1;
      if (level === 1) city.office[i] = 0;
    }
  }
  if (firsts.length) {
    const movers = (life.waiting ??= waitingForJobs(city, rules, layout, life, totals));
    const come = comersFor(rules, layout, life.traffic, jobs, movers);
    for (const { i, isOffice } of firsts) {
      const part = come[doorOf(i)]!;
      // Where a few come to each of many, one of them may still do well.
      if (part < rules.growth.workersGrow && roll(city) >= part ** 2) continue;
      city.level[i] = 1;
      city.office[i] = isOffice ? 1 : 0;
    }
  }
  if (!homes.length) return;
  const hired = hire(rules, layout, life.traffic, drivers);
  // Some may find none, and the fewer do, the fewer homes grow.
  const enough = 1 - rules.growth.joblessGrow;
  for (const i of homes) if (roll(city) < hired[doorOf(i)]! / enough) city.level[i]!++;
}
