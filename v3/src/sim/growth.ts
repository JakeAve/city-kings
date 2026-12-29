import type { Rules } from "../balance";
import { type City, density, hash, incomeOf, roll, SIZE, Use } from "./city";
import { farm } from "./farms";
import { desireAt, tasteOf } from "./income";
import { headsAt, levelDown, levelUp, topOf } from "./levels";
import { type Shares, type Supply, supplyOf } from "./grid";
import { jobsFor, newDrivers, shoppersNear, type Waiting, wouldCome } from "./nearby";
import { FAR, footOf } from "./network";
import { powerOf } from "./power";
import { comersFor, farFromJobs, hire, isJobNear, sizeOf } from "./trips";
import { type Due, Waits } from "./turns";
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
  | "desire"
  | "landValue"
  /** Works need a stadium, runway or pier for their biggest size. */
  | "boost"
  | "fire"
  | "betterRoad"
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
 * Everything a lot needs for its next level, most telling first. `desire` is how much they want to build, from 0 to 1.
 * `isQuick` leaves out what is slow to count: whether enough jobs are open for a home, and who would come to work at the
 * first Shop or workplace on a street. `isShort` leaves out most of what comes after something that isn't fine: the
 * first such thing is right, and power and water are there if all else is fine.
 */
export function checksFor(
  city: City,
  rules: Rules,
  layout: Layout,
  life: Life,
  totals: Totals,
  i: number,
  desire: number,
  isQuick = false,
  isShort = false,
): Check[] {
  return tryLot(city, rules, layout, life, totals, i, desire, isQuick, isShort).checks;
}

/** An open lot keeps its kind. An empty one on Shops land opens as a Shop if it can, and else as an office. */
function tryLot(...lot: [...LotAt, isQuick: boolean, isShort?: boolean]): {
  checks: Check[];
  isOffice: boolean;
} {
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
  ...[city, rules, layout, life, totals, i, desire, isQuick, isShort]: [
    ...LotAt,
    isQuick: boolean,
    isShort?: boolean,
  ]
): Check[] {
  const { growth } = rules;
  const { traffic, businesses, surroundings } = life;
  const use = city.use[i]! as Lot;
  const [level, door] = [city.level[i]!, layout.streets.door[i]!];
  const next = levelUp(city, rules, i);
  const kept = city.heritage[i]!;
  const top = topOf(city, rules, i);
  const checks: Check[] = [];
  /** The people or jobs that come with the next level. */
  const more = headsAt(city, rules, i, next) - headsAt(city, rules, i, level);
  let isDone = false;
  const add = (need: Need, has: number, needs: number, ok: boolean) => {
    checks.push({ need, has, needs, ok });
    if (!ok && isShort) isDone = true;
  };
  const atLeast = (need: Need, has: number, needs: number) => add(need, has, needs, has >= needs);
  const below = (need: Need, has: number, needs: number) => add(need, has, needs, has < needs);

  atLeast(kept ? "heritage" : "density", top, next);
  if (next > top) return checks;
  atLeast("desire", desire, growth.desire[next]!);
  if (use !== Use.Homes)
    atLeast(
      use === Use.Works ? "boost" : "landValue",
      scoreOf(city, rules, life, i, use, isOffice),
      growth.needs[isOffice ? "offices" : LOT[use]][next]!,
    );
  if (next >= growth.fireFrom) atLeast("fire", surroundings.cover.fire[i]!, growth.fireCover);
  atLeast("betterRoad", layout.streets.best[i]!, roadFor(city, rules, i, next));
  if (isDone) return checks;

  const jobs = totals.shops + totals.works;
  if (use === Use.Homes) {
    const isLow = incomeOf(city, i) === "low";
    below("jobless", traffic.jobless[i]!, isLow ? growth.low.joblessGrow : growth.joblessGrow);
    if (isDone) return checks;
    if (isQuick) atLeast("jobs", isJobNear(layout, traffic, door) ? 1 : 0, 1);
    else {
      const { has, needs } = jobsFor(city, rules, layout, traffic, i, more);
      atLeast("jobs", has, needs);
    }
    const all = jobs + totals.farm + totals.otherJobs;
    below("demand", totals.homes, all * (isLow ? growth.low : growth).peoplePerJob);
  } else {
    const waiting = () => (life.waiting ??= waitingForJobs(city, rules, layout, life, totals));
    const open = traffic.lotJobsAt[door]!;
    const { workersGrow, workersLeave } = growth;
    // With the jobs of a lot that opens, enough of all jobs on its street are still taken, or it would soon close again.
    const toOpen = open ? Math.min(workersGrow, workersLeave * (1 + more / open)) : workersLeave;
    if (level || traffic.jobsAt[door])
      atLeast(
        "workers",
        traffic.staffed[door]!,
        level || (isOffice && open) ? workersGrow : toOpen,
      );
    // That the few jobs of a bus stop are taken doesn't say that anybody would come to work in a Shop.
    if (!level && !open && !isQuick) {
      // An empty lot opens where it would last. The first on its street asks who would come, which is slow.
      const enough = growth.workersGrow * more;
      const come = wouldCome(rules, layout, traffic, door, enough, waiting);
      atLeast("workers", come / more, growth.workersGrow);
    }
    if (isDone) return checks;
    if (use === Use.Shops && !isOffice) {
      atLeast(
        "shoppers",
        shoppersNear(rules, layout, traffic, door, more, waiting) + businesses.visitors[i]!,
        level ? growth.shoppersGrow : growth.shoppersOpen,
      );
    }
    below("demand", jobs, totals.homes * growth.jobsPerPerson + growth.jobsAhead);
  }
  if (isDone) return checks;
  // Low incomes also open a home without power or water, but it goes downhill.
  if (use === Use.Homes && !level && incomeOf(city, i) === "low") return checks;
  for (const [need, { makes, uses }] of [
    ["power", supplyOf(layout.power, totals.power, i)],
    ["water", supplyOf(layout.water, totals.water, i)],
  ] as const) {
    const extra = rules[need].uses[next]! - rules[need].uses[level]!;
    // Also when the next level uses no more: a lot without power or water never grows.
    if (rules[need].uses[next]) atLeast(need, makes - uses, extra);
  }
  return checks;
}

/**
 * Whether power and water come to an empty lot, as far as its first building needs them. A source that has none left still
 * counts, or homes would open without and take it from taller ones.
 */
const isSupplied = (city: City, rules: Rules, layout: Layout, totals: Totals, i: number) =>
  (["power", "water"] as const).every(
    (need) =>
      !rules[need].uses[levelUp(city, rules, i)] ||
      supplyOf(layout[need], totals[need], i).makes > 0,
  );

/** What a lot still needs for its next level. The first thing is enough, unless it is power or water. Nothing when it grows. */
export function missingFor(...lot: LotAt): Need[] {
  // Written out, because every lot asks and more lists for each would be slow.
  const failed = (isQuick: boolean) => {
    const needs: Need[] = [];
    for (const { ok, need } of checksFor(...lot, isQuick, true)) if (!ok) needs.push(need);
    return needs;
  };
  const missing = failed(true);
  // Counting jobs is slow in a big city, and only matters when all else is fine.
  return missing.some((need) => need !== "power" && need !== "water") ? missing : failed(false);
}

/** The kind of street a lot needs for this level, from 1. */
function roadFor(city: City, { growth }: Rules, i: number, level: number): number {
  const needs = growth.roadFor[level]!;
  const isSpread = level === 1 && needs === 1 && density(city, i) !== "ultralight";
  // Along a dirt road there are fewer houses.
  return isSpread && hash(city.seed, i, 4) >= growth.onDirt ? 2 : needs;
}

/** Everything is fine, or only jobs are missing. */
const wantsToCome = (checks: Check[]) =>
  checks.every(({ ok, need }) => ok || need === "jobs" || need === "demand");

/** The people or jobs that come when a lot grows, or none at its highest level. */
function moreOn(city: City, rules: Rules, i: number): number {
  const next = levelUp(city, rules, i);
  if (next > topOf(city, rules, i)) return 0;
  return headsAt(city, rules, i, next) - headsAt(city, rules, i, city.level[i]!);
}

/**
 * The people who would move in, or into a bigger home, if there were jobs. Or a town would wait for jobs, and they for it.
 * Homes near a place with many open jobs don't wait. In a city that is counted in turns each home has said it at its last.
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
  const toMany = farFromJobs(rules, layout, life.traffic);
  for (const i of streets.inRows) {
    if (city.use[i] !== Use.Homes) continue;
    const at = footOf(net, streets.door[i]!);
    if (toMany[at]! < FAR) continue;
    if (city.turns) {
      if (!(city.turns.waits[i]! & Waits.ForJobs)) continue;
    } else {
      const desire = desireAt(city, rules, layout, life, i);
      if (!wantsToCome(checksFor(city, rules, layout, life, totals, i, desire, true))) continue;
    }
    // Since its last turn it may have grown as far as it can.
    all[at]! += moreOn(city, rules, i);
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
  desire: number,
];

function isInTrouble(
  city: City,
  rules: Rules,
  layout: Layout,
  life: Life,
  { power, water }: Totals,
  i: number,
  desire: number,
): boolean {
  const { growth } = rules;
  const { traffic, businesses } = life;
  const use = city.use[i]! as Lot;
  // People stay for long, but others move in and crime comes: see `hardship`.
  if (use === Use.Homes) {
    if (city.hardship[i]! >= rules.income.hardship.leaves) return true;
  } else if (power.dark[i] || water.dark[i]) return true;
  const door = layout.streets.door[i]!;
  const stays = growth.desire[city.level[i]!]! - growth.desireSlack;
  if (desire < Math.max(growth.desireLeast, stays)) return true;
  if (use === Use.Homes) return false;
  const needs = growth.needs[city.office[i] ? "offices" : LOT[use]][city.level[i]!]!;
  if (scoreOf(city, rules, life, i, use, city.office[i] === 1) < needs - growth.slack) return true;
  if (traffic.staffed[door]! < growth.workersLeave) return true;
  if (use !== Use.Shops || city.office[i]) return false;
  const shoppers = shoppersNear(rules, layout, traffic, door, 0) + businesses.visitors[i]!;
  return shoppers < growth.shoppersLeave;
}

/** What a byte can hold. */
const MOST_WEEKS = 255;

/** A week of building and leaving. */
export function grow(city: City, rules: Rules, layout: Layout, life: Life, due?: Due) {
  const desire = (i: number) => desireAt(city, rules, layout, life, i);
  const totals = totalsOf(city, rules, layout, life);
  const { turns } = city;
  farm(city, rules, layout, life, turns);
  // What happens never depends on who asked before.
  life.waiting = undefined;
  /** Homes that have all they need, but for a job for everybody. By street, how many of their people drive. */
  const homes: number[] = [];
  const drivers = new Float32Array(layout.net.nodeAt.length);
  /** Empty lots that would be the first Shop or workplace on their street, and their jobs by street. */
  const firsts: { i: number; isOffice: boolean }[] = [];
  const jobs = new Float32Array(drivers.length);
  // Each of these needs a search of the whole map. So in a city that is counted in turns they are told to grow at their
  // turn, and do in the next week for that.
  const isFirst = (i: number, level: number) =>
    !level && !life.traffic.lotJobsAt[layout.streets.door[i]!];
  const doorOf = (i: number) => footOf(layout.net, layout.streets.door[i]!);
  const moreAt = (i: number) => moreOn(city, rules, i);
  const addHome = (i: number) => {
    homes.push(i);
    drivers[doorOf(i)]! += newDrivers(city, rules, i, moreAt(i));
  };
  const addFirst = (i: number, isOffice: boolean) => {
    firsts.push({ i, isOffice });
    jobs[doorOf(i)]! += moreAt(i);
  };
  const change = (i: number, level: number) => {
    city.level[i] = level;
    if (due) due.turns.changed[due.districts.of[i]!]!++;
  };
  /** It was told to grow, and nobody has cleared or zoned it since. */
  const isTold = (i: number) =>
    (turns!.waits[i]! & Waits.Grows) > 0 &&
    isLot(city.use[i]) &&
    layout.streets.door[i]! >= 0 &&
    city.level[i]! < topOf(city, rules, i);
  // Homes that were told to grow count as if they had, or too many would be.
  if (turns)
    for (let i = 0; i < SIZE; i++)
      if (isTold(i) && city.use[i] === Use.Homes) totals.homes += moreAt(i);
  const chance = (each: number, weeks: number) => 1 - (1 - each) ** weeks;
  for (const i of due?.lots ?? layout.streets.lots) {
    const [use, level] = [city.use[i], city.level[i]!];
    if (!isLot(use)) {
      // A farm can lie where a lot waited.
      if (turns) turns.waits[i] = 0;
      continue;
    }
    const at = due ? due.districts.of[i]! : 0;
    const toGrow = (part: number) => {
      const each = rules.growth.grow * part;
      return due ? chance(each, due.grows[at]!) : each;
    };
    const toShrink = due ? chance(rules.growth.shrink, due.weeks[at]!) : rules.growth.shrink;
    const wasTold = turns ? (turns.waits[i]! & Waits.Grows) > 0 : false;
    let checks: Check[] | undefined;
    const look = () =>
      (checks ??= checksFor(city, rules, layout, life, totals, i, desire(i), true));
    const canGrow = level < topOf(city, rules, i);
    if (use === Use.Homes) {
      const isDark = totals.power.dark[i]! > 0 || totals.water.dark[i]! > 0;
      const isLacking =
        level > 0 && (isDark || life.traffic.jobless[i]! > rules.growth.joblessLeave);
      const weeks = due ? due.weeks[at]! : 1;
      const { outage, poor } = rules.income;
      const full = poor.from.utilities[1]!;
      const points = city.outage[i]! + weeks * (isDark ? outage.without : -outage.with);
      // An empty lot without any source is as bad as one that was without for long.
      if (level) city.outage[i] = Math.max(0, Math.min(full, points));
      else city.outage[i] = isSupplied(city, rules, layout, totals, i) ? 0 : full;
      const now = city.hardship[i]! + (isLacking ? weeks : -weeks * rules.income.hardship.mends);
      city.hardship[i] = level ? Math.max(0, Math.min(MOST_WEEKS, now)) : 0;
    }
    if (turns)
      turns.waits[i] = canGrow && use === Use.Homes && wantsToCome(look()) ? Waits.ForJobs : 0;
    // Chance comes first, because it leaves few lots to look at, and looking is slow.
    const chances = roll(city) / tasteOf(city, rules, i);
    if (
      (wasTold || chances < toGrow(1)) &&
      canGrow &&
      (wasTold || chances < toGrow(desire(i))) &&
      look().every(({ ok }) => ok)
    ) {
      const more = moreAt(i);
      if (use === Use.Homes) {
        addHome(i);
        if (wasTold) continue;
      } else if (!level) {
        const all = tryLot(city, rules, layout, life, totals, i, desire(i), false);
        if (!all.checks.every((check) => check.ok)) continue;
        if (isFirst(i, level)) {
          addFirst(i, all.isOffice);
          continue;
        }
        city.office[i] = all.isOffice ? 1 : 0;
      }
      const next = levelUp(city, rules, i);
      if (use !== Use.Homes) change(i, next);
      totals[LOT[use]] += more;
      for (const need of ["power", "water"] as const)
        supplyOf(layout[need], totals[need], i).uses +=
          rules[need].uses[next]! - rules[need].uses[level]!;
    } else if (
      level &&
      roll(city) < toShrink &&
      isInTrouble(city, rules, layout, life, totals, i, desire(i))
    ) {
      change(i, levelDown(city, rules, i));
      if (!city.level[i]) city.office[i] = 0;
    }
  }
  if (turns && due) {
    const tell = (i: number, how: number) => void (turns.waits[i]! |= how);
    if (due.isForHomes || due.isForFirsts)
      for (let i = 0; i < SIZE; i++) {
        if (!isTold(i)) continue;
        const waits = turns.waits[i]!;
        const isHome = city.use[i] === Use.Homes;
        if (!(isHome ? due.isForHomes : due.isForFirsts)) continue;
        turns.waits[i] = waits & Waits.ForJobs;
        if (isHome) addHome(i);
        else if (isFirst(i, city.level[i]!)) addFirst(i, (waits & Waits.AsOffice) > 0);
      }
    if (!due.isForHomes) for (const i of homes.splice(0)) tell(i, Waits.Grows);
    if (!due.isForFirsts)
      for (const { i, isOffice } of firsts.splice(0))
        tell(i, Waits.Grows | (isOffice ? Waits.AsOffice : 0));
  }
  if (firsts.length) {
    const movers = (life.waiting ??= waitingForJobs(city, rules, layout, life, totals));
    const come = comersFor(rules, layout, life.traffic, jobs, movers);
    for (const { i, isOffice } of firsts) {
      const part = come[doorOf(i)]!;
      // Where a few come to each of many, one of them may still do well.
      if (part < rules.growth.workersGrow && roll(city) >= part ** 2) continue;
      change(i, levelUp(city, rules, i));
      city.office[i] = isOffice ? 1 : 0;
    }
  }
  if (!homes.length) return;
  const hired = hire(rules, layout, life.traffic, drivers);
  // Some may find none, and the fewer do, the fewer homes grow.
  const enough = 1 - rules.growth.joblessGrow;
  for (const i of homes)
    if (roll(city) < hired[doorOf(i)]! / enough) change(i, levelUp(city, rules, i));
}
