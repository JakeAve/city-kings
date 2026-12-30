import type { Business, City, Income } from "./city";
import { incomeOf, SIZE, Use, xOf, yOf } from "./city";
import type { Zone } from "./sites";
import type { Trade } from "./business";
import type { Station } from "./cover";
import { percentOf } from "./farms";
import { isLot, type Need, missingFor, totalsOf } from "./growth";
import { type HeritageSite, heritageSites } from "./heritage";
import { desireAt } from "./income";
import { type BusyStop, busiestOf, type Line, linesOf } from "./lines";
import { type Budget, budgetOf } from "./money";
import { reportPower } from "./power";
import type { SupplyReport } from "./supply";
import { loadAt, MINUTE, roomAt } from "./network";
import { sizeOf, WORK_PROBLEMS, type WorkProblem, workProblemOf } from "./trips";
import { reportWater, type WaterReport } from "./water";
import type { Visitors } from "./visitors";
import { type FootProblem, footProblems } from "./withoutCar";
import { layoutOf, lifeOf, rulesOf } from "./world";

type Workplace = "shops" | "offices" | "works" | "farms" | "city" | "businesses" | "beyondMap";
/** The whole city in numbers. Shares are from 0 to 1. */
export interface Report {
  week: number;
  funds: number;
  /** The next month's money, if nothing changes. */
  budget: Budget;
  /** What the last month really brought. Null in the first month. */
  lastMonth: number | null;
  /** Until the money is gone, 0 when it is. Null when the city doesn't lose money. */
  monthsLeft: number | null;

  people: number;
  incomes: Record<Income, number>;
  /** How much people want to build, from 0 to 1, on average. */
  desire: Record<Income, number>;
  jobs: number;
  /** Jobs that are taken: on lots, for the city, in stadiums, airports and seaports, and beyond the map. */
  filled: Record<Workplace, number>;
  /** The share of everyone with a job who works there. */
  worksAt: Record<Workplace, number>;
  jobless: number;
  shopless: number;
  /** The shares of them without a job and without a Shop, and how many have no job for which reason. */
  withoutCar: {
    people: number;
    jobless: number;
    shopless: number;
    noWork: Record<FootProblem, number>;
  };

  /** Minutes to work: half of the people travel less than `half`, nine in ten less than `long`. */
  commute: { half: number; long: number };
  /** Shares of all people. */
  riders: { train: number; bus: number; ferry: number };
  /** Everyone who pays a fare, a day. */
  fares: number;
  roads: { full: number; fullest: number };
  /** Each line of the metro, the buses and the ferries, and the stops that most people use. */
  lines: Line[];
  busiest: BusyStop[];

  power: SupplyReport;
  water: WaterReport;
  /** Averages over the people. */
  landValue: number;
  crime: number;
  pollution: number;
  withoutFireCover: number;
  stations: Station[];
  businesses: Record<Business, Trade>;
  boost: { homes: number; shops: number; offices: number; works: number };
  /** Airports and seaports. `x`, `y` is one of their tiles, `works` the runways or piers that are of use. */
  sites: { zone: Zone; x: number; y: number; units: number; works: number; blocked: number }[];
  /** Pieces of farm land with a farmhouse, those that are worked, their fields, and the mean harvest in percent. */
  farms: { all: number; worked: number; fields: number; harvest: number };

  /** Buildings that keep their size for good. */
  heritage: HeritageSite[];
  /** People from elsewhere who come for beaches, heritage sites and stadiums. */
  visitors: Visitors;

  /** Lots by what holds them back first. `growing` has all it needs, `noStreet` is out of reach of one. */
  heldBack: Partial<Record<Need | "growing" | "noStreet", number>>;
  /** The homes that `jobs` holds back, by what keeps their drivers from an open job. */
  noWork: Record<WorkProblem, number>;
  /** People by the level of their home. */
  levels: number[];
}

/** So many minutes that these shares of all people take no longer, with the minutes and the people of each street. */
function timesBelow(minutes: Float64Array, people: Float64Array, shares: number[]): number[] {
  const order = Uint32Array.from(minutes, (_, n) => n).sort((a, b) => minutes[a]! - minutes[b]!);
  const all = people.reduce((sum, count) => sum + count, 0);
  return shares.map((share) => {
    let passed = 0;
    for (const n of order) if ((passed += people[n]!) >= all * share) return minutes[n]!;
    return 0;
  });
}

export function report(city: City): Report {
  const rules = rulesOf(city);
  const layout = layoutOf(city);
  const life = lifeOf(city);
  const { traffic, surroundings, businesses } = life;
  // The lots are read as they lie in memory. In their own order a big map takes much longer.
  const { inRows, door } = layout.streets;
  const totals = totalsOf(city, rules, layout, life);
  const budget = budgetOf(city, rules, layout, life, inRows);
  const incomes = { low: 0, middle: 0, high: 0 };
  const desire = { low: 0, middle: 0, high: 0 };
  const filled = { shops: 0, offices: 0, works: 0, farms: 0, city: 0, businesses: 0, beyondMap: 0 };
  const heldBack: Report["heldBack"] = {};
  const noWork = Object.fromEntries(WORK_PROBLEMS.map((name) => [name, 0])) as Report["noWork"];
  const levels = rules.land.holds.homes.map(() => 0);
  const waiting = { power: [] as number[], water: [] as number[] };
  let [landValue, crime, pollution, bare] = [0, 0, 0, 0];

  for (const { building, stop, business, door, jobs } of layout.firms)
    filled[business ? "businesses" : building || stop !== undefined ? "city" : "beyondMap"] +=
      jobs * traffic.staffed[door]!;
  const roads = { full: 0, fullest: 0 };
  for (let i = 0; i < SIZE; i++) {
    const use = city.use[i];
    if (isLot(use) && door[i]! < 0) heldBack.noStreet = (heldBack.noStreet ?? 0) + 1;
    if (use !== Use.Road) continue;
    const full = loadAt(layout.net, i) / roomAt(layout.net, i);
    if (full > 1) roads.full++;
    roads.fullest = Math.max(roads.fullest, full);
  }
  for (const i of inRows) {
    const size = sizeOf(city, rules, i);
    const working = size * traffic.staffed[door[i]!]!;
    const use = city.use[i];
    if (!isLot(use)) {
      filled.farms += working;
      continue;
    }
    const wish = desireAt(city, rules, layout, life, i);
    const missing = missingFor(city, rules, layout, life, totals, i, wish);
    const first = missing[0] ?? "growing";
    if (missing.every((need) => need === first) && (first === "power" || first === "water"))
      waiting[first].push(i);
    heldBack[first] = (heldBack[first] ?? 0) + 1;
    const problem =
      first === "jobs" || first === "jobless"
        ? workProblemOf(city, rules, layout, traffic, door[i]!)
        : null;
    if (problem) noWork[problem]++;
    if (use === Use.Shops) filled[city.office[i] ? "offices" : "shops"] += working;
    else if (use === Use.Works) filled.works += working;
    else if (size) {
      const income = incomeOf(city, i);
      incomes[income] += size;
      desire[income] += wish * size;
      levels[city.level[i]!]! += size;
      landValue += city.value[i]! * size;
      crime += surroundings.crime[i]! * size;
      pollution += surroundings.pollution[i]! * size;
      if (surroundings.cover.fire[i]! < rules.growth.fireCover) bare += size;
    }
  }
  for (const income of ["low", "middle", "high"] as const)
    desire[income] /= Math.max(1, incomes[income]);

  const working = Object.values(filled).reduce((sum, n) => sum + n, 0);
  const worksAt = Object.fromEntries(
    Object.entries(filled).map(([name, n]) => [name, n / Math.max(1, working)]),
  ) as Report["worksAt"];
  // Only the mean of each street is known.
  const { onFoot, byCar, time } = layout.trips.work;
  const homes = layout.net.feet.filter((at) => onFoot[at]! + byCar[at]!);
  const goers = Float64Array.from(homes, (at) => onFoot[at]! + byCar[at]!);
  const minutes = Float64Array.from(homes, (at, n) => time[at]! / goers[n]! / MINUTE);
  const [half, long] = timesBelow(minutes, goers, [0.5, 0.9]);

  const farms = layout.farms.filter(({ units }) => units);
  const fields = farms.reduce((sum, { units }) => sum + units, 0);
  const people = Math.max(1, traffic.people);
  const transit = linesOf(city, rules, layout, life);
  const { train, bus, ferry } = traffic.riders;
  const { withoutCar } = traffic;
  return {
    week: city.week,
    funds: city.funds,
    budget,
    lastMonth: city.lastMonth,
    monthsLeft: budget.net < 0 ? Math.max(0, (city.funds + city.monthSoFar) / -budget.net) : null,
    people: traffic.people,
    incomes,
    desire,
    jobs: traffic.jobs,
    filled,
    worksAt,
    jobless: traffic.joblessPeople / people,
    shopless: traffic.shoplessPeople / Math.max(1, people * rules.trips.shoppers),
    withoutCar: {
      people: withoutCar.people,
      jobless: withoutCar.jobless / Math.max(1, withoutCar.people),
      shopless: withoutCar.shopless / Math.max(1, withoutCar.shoppers),
      noWork: footProblems(rules, layout, life),
    },
    commute: { half: half!, long: long! },
    riders: { train: train / people, bus: bus / people, ferry: ferry / people },
    fares: Math.round(traffic.fares),
    roads,
    lines: transit.lines,
    busiest: busiestOf(city, layout, transit),
    power: reportPower(city, rules, layout, totals.power, waiting.power),
    water: reportWater(city, rules, layout, life, totals.water, waiting.water),
    landValue: landValue / people,
    crime: crime / people,
    pollution: pollution / people,
    withoutFireCover: bare / people,
    stations: surroundings.cover.stations,
    businesses: businesses.trade,
    boost: businesses.boost,
    sites: layout.sites.map(({ zone, tiles, units, works, blocked }) => ({
      zone,
      x: xOf(tiles[0]!),
      y: yOf(tiles[0]!),
      units,
      works,
      blocked,
    })),
    heritage: heritageSites(city),
    farms: {
      all: farms.length,
      worked: farms.filter(({ tiles }) => city.level[tiles[0]!]).length,
      fields,
      harvest:
        layout.farms.reduce(
          (sum, { units }, n) => sum + units * percentOf(life.harvests.farms[n]!),
          0,
        ) / Math.max(1, fields),
    },
    visitors: businesses.fromElsewhere,
    heldBack,
    noWork,
    levels,
  };
}
