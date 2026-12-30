import type { Rules } from "../balance";
import { runBusinesses, venuesOf } from "./business";
import {
  type Building,
  type Business,
  type City,
  type Ferry,
  incomeOf,
  INCOMES,
  roadKind,
  SIZE,
  tileAt,
  Use,
  xOf,
  yOf,
} from "./city";
import { plotOf } from "./land";
import { linesAt, linesOf } from "./lines";
import { tileOf } from "./network";
import { lineUpkeep } from "./power";
import { fieldOn, fieldUpkeep } from "./plan";
import { isRoad, roadUpkeep, streetsBy } from "./roads";
import { groupsOf, type Site, zoneOf } from "./sites";
import { busUpkeep, docksOf, ferryUpkeep, trackUpkeep } from "./transit";
import { sizeOf } from "./trips";
import { type Layout, layoutOf, type Life, lifeOf, rulesOf } from "./world";

const BRINGS = [
  ...INCOMES,
  ...(["shops", "offices", "works", "farms", "fares"] as const),
  ...(["stadium", "runway", "pier", "businessJobs"] as const),
];
const COSTS = [
  ...(["roads", "metro", "buses", "ferries", "power", "water"] as const),
  ...(["policeAndFire", "parks", "heritage", "businesses", "farms"] as const),
];
/** Dollars a month. */
export interface Budget {
  brings: Record<(typeof BRINGS)[number], number>;
  costs: Record<(typeof COSTS)[number], number>;
  net: number;
}

/** The tax a lot pays, in dollars a year. */
export function taxFrom(city: City, rules: Rules, layout: Layout, life: Life, i: number): number {
  const { pays, land } = rules.money;
  const { taxes } = city;
  const { boost } = life.businesses;
  const door = layout.streets.door[i]!;
  if (door < 0) return 0;
  const thousands = sizeOf(city, rules, i) / 1000;
  const staffed = life.traffic.staffed[door]!;
  const filled = thousands * staffed;
  const isUsed = city.level[i]! > 0 ? 1 : 0;
  const income = incomeOf(city, i);
  switch (city.use[i]) {
    case Use.Homes:
      // Who has no work has nothing to pay from.
      return (
        (thousands * (1 - life.traffic.jobless[i]!) * pays[income] + isUsed * land[income]) *
        taxes[income]
      );
    case Use.Shops: {
      const kind = city.office[i] ? "offices" : "shops";
      const all = filled * pays[kind] + isUsed * staffed * land[kind];
      return all * taxes[kind] * (1 + boost[kind]);
    }
    case Use.Works:
      return (
        (filled * pays.works + isUsed * staffed * land.works) * taxes.works * (1 + boost.works)
      );
    case Use.Farm:
      return filled * pays.farm * taxes.works * (1 + boost.works) * life.harvests.share[i]!;
    default:
      return 0;
  }
}
/** The tax on the jobs of a business, in dollars a year. */
export const jobTax = (
  city: City,
  rules: Rules,
  life: Life,
  { door, jobs }: { door: number; jobs: number },
) => (jobs / 1000) * life.traffic.staffed[door]! * rules.money.pays.business * city.taxes.shops;
/** What visitors pay for each one served, in dollars a year. */
export const ticket = (city: City, rules: Rules, business: Business) =>
  (rules.business[business].most * city.prices[business]) / 1000;

const LINES = {
  farm: "farms",
  park: "parks",
  airport: "businesses",
  seaport: "businesses",
} as const;
function costOf(type: string): keyof Budget["costs"] {
  if (type === "pump" || type === "tower" || type === "treatment") return "water";
  if (type.startsWith("police") || type.startsWith("fire")) return "policeAndFire";
  if (type.startsWith("stadium")) return "businesses";
  return "power";
}

export type Side = "brings" | "costs";
export type BudgetLine = keyof Budget["brings"] | keyof Budget["costs"];
/** One dollar has one owner: this thing on the map. */
export interface Entry {
  side: Side;
  line: BudgetLine;
  /** Where it stands. The top left tile of a building, and any tile of a site. */
  tile: number;
  /** Dollars a year. */
  dollars: number;
  /** What it belongs to, if that is more than this tile. */
  of?: Building | Site | Ferry;
}

type Add = (side: Side, line: BudgetLine, tile: number, dollars: number, of?: Entry["of"]) => void;
/** Every dollar that comes in, with its owner. */
function addBrings(
  city: City,
  rules: Rules,
  layout: Layout,
  life: Life,
  add: Add,
  lots: Iterable<number> = layout.streets.lots,
) {
  const LOTS = { [Use.Shops]: "shops", [Use.Works]: "works", [Use.Farm]: "farms" } as const;
  for (const i of lots) {
    const line = city.office[i]
      ? "offices"
      : (LOTS[city.use[i] as keyof typeof LOTS] ?? incomeOf(city, i));
    add("brings", line, i, taxFrom(city, rules, layout, life, i));
  }
  for (const [stop, people] of life.traffic.boarded)
    add("brings", "fares", tileOf(stop), (people / 1000) * (city.fare ?? 0));
  for (const { of, tile, business, serves } of venuesOf(city, rules, layout)) {
    const { served, can } = life.businesses.trade[business];
    if (can)
      add("brings", business, tile, ((served * serves) / can) * ticket(city, rules, business), of);
  }
  for (const firm of layout.firms) {
    const { building, site, business } = firm;
    // The city pays the people who work for it, so they bring no tax.
    if (!business) continue;
    const tile = building ? tileAt(building.x, building.y) : site?.tiles[0];
    if (tile !== undefined)
      add("brings", "businessJobs", tile, jobTax(city, rules, life, firm), building ?? site);
  }
}
/** Every dollar that goes out. It follows from the map alone. */
function addCosts(city: City, rules: Rules, layout: Layout, add: Add) {
  const { use, track, powerLine, bus, stops } = city;
  for (let i = 0; i < SIZE; i++) {
    if (!use[i] && !track[i] && !powerLine[i] && !bus[i] && !stops[i]) continue;
    if (isRoad(city, i)) add("costs", "roads", i, roadUpkeep(city, rules, i));
    const field = fieldOn(city, i);
    if (field && !zoneOf(city.use[i])) add("costs", LINES[field], i, fieldUpkeep(city, rules, i));
    if (city.heritage[i]) add("costs", "heritage", i, rules.land.heritage.upkeep);
    add("costs", "metro", i, trackUpkeep(city, rules, i));
    add("costs", "buses", i, busUpkeep(city, rules, i));
    add("costs", "power", i, lineUpkeep(city, rules, i));
  }
  for (const site of layout.sites) {
    const upkeep = rules.land[site.zone].upkeep * site.tiles.length;
    add("costs", LINES[site.zone], site.tiles[0]!, upkeep, site);
  }
  for (const ferry of city.ferries)
    for (const dock of [ferry.from, ferry.to])
      add("costs", "ferries", dock, ferryUpkeep(rules, ferry) / 2, ferry);
  for (const building of city.buildings) {
    const { type, x, y } = building;
    add("costs", costOf(type), tileAt(x, y), rules.buildings[type].upkeep, building);
  }
}
/** The budget, a tile and an opened line all come from this list. */
function ledgerOf(city: City, rules: Rules, layout: Layout, life: Life): Entry[] {
  const entries: Entry[] = [];
  const add: Add = (side, line, tile, dollars, of) => {
    if (dollars)
      entries.push(of ? { side, line, tile, dollars, of } : { side, line, tile, dollars });
  };
  addBrings(city, rules, layout, life, add);
  addCosts(city, rules, layout, add);
  return entries;
}

// Whoever looks at many tiles in a row gets the same list. Any change to the city makes a new `Life`.
const kept = new WeakMap<Life, Entry[]>();
function ledgerNow(city: City): Entry[] {
  const life = lifeOf(city);
  let entries = kept.get(life);
  if (!entries) kept.set(life, (entries = ledgerOf(city, rulesOf(city), layoutOf(city), life)));
  return entries;
}

/** Dollars a month of a tile, or of a whole building. What a site brings and costs is shared out over its tiles. */
export function dollarsAt(city: City, tile: number, of?: Building | Site) {
  const sum = { brings: 0, costs: 0 };
  const share = of && "zone" in of ? of.tiles.length : 1;
  for (const each of ledgerNow(city)) {
    const isWhole = each.of && !("from" in each.of);
    if (isWhole ? each.of === of : each.tile === tile)
      sum[each.side] += each.dollars / 12 / (isWhole ? share : 1);
  }
  return sum;
}

/** What every tile brings and costs a month, for the map. */
export function moneyByTile(city: City): Record<Side, Float32Array> {
  const all = { brings: new Float32Array(SIZE), costs: new Float32Array(SIZE) };
  for (const { side, tile, dollars, of } of ledgerNow(city)) {
    const tiles =
      !of || "from" in of ? [tile] : "zone" in of ? of.tiles : plotOf(rulesOf(city), of);
    for (const i of tiles) all[side][i]! += dollars / 12 / tiles.length;
  }
  return all;
}

/** What the city earns and spends a month, as it is now. Another order of `lots` can change the last digit. */
export function budgetOf(
  city: City,
  rules: Rules,
  layout: Layout,
  life: Life,
  lots?: Iterable<number>,
): Budget {
  const lines = <Name extends string>(names: readonly Name[]) =>
    Object.fromEntries(names.map((name) => [name, 0])) as Record<Name, number>;
  const addTo =
    (all: Record<string, number>): Add =>
    (_, line, _tile, dollars) =>
      void (all[line]! += dollars / 12);
  const brings: Budget["brings"] = lines(BRINGS);
  addBrings(city, rules, layout, life, addTo(brings), lots);
  if (!layout.costs) addCosts(city, rules, layout, addTo((layout.costs = lines(COSTS))));
  const costs = { ...layout.costs };
  const sum = (all: Record<string, number>) => Object.values(all).reduce((a, b) => a + b, 0);
  return { brings, costs, net: sum(brings) - sum(costs) };
}

/** The money a month if taxes, the fare or prices were these. People who would come or leave because of it aren't in it. */
export function netIf(
  city: City,
  rules: Rules,
  layout: Layout,
  life: Life,
  change: Partial<Pick<City, "taxes" | "fare" | "prices">>,
): number {
  const tried = { ...city, ...change };
  const businesses = runBusinesses(tried, rules, layout, life.traffic, life.surroundings);
  return budgetOf(tried, rules, layout, { ...life, businesses }).net;
}

/** The books of one stadium, airport or seaport, in dollars a month. */
export interface Books {
  visitors: number;
  jobTax: number;
  upkeep: number;
  /** Visitors and tax, less upkeep. */
  net: number;
  /** What this one adds: 0.1 is 10%. */
  boost: { homes: number; shops: number; offices: number; works: number };
  /** The part of the tax on Shops, Works and farms that comes from the boost. They pay it, so it is not in `net`. */
  moreTax: number;
}
export function booksOf(
  city: City,
  rules: Rules,
  layout: Layout,
  life: Life,
  of: Building | Site,
): Books | undefined {
  const venue = venuesOf(city, rules, layout).find((each) => each.of === of);
  if (!venue) return undefined;
  const { business, serves } = venue;
  const { trade, boost: all } = life.businesses;
  const { served, wants, can } = trade[business];
  const share = wants && can ? (served / wants) * (serves / can) : 0;
  const most = rules.business[business].boost;
  const boost = {
    homes: most.homes * share,
    shops: most.shops * share,
    offices: most.offices * share,
    works: most.works * share,
  };
  const books: Books = { visitors: 0, jobTax: 0, upkeep: 0, net: 0, boost, moreTax: 0 };
  for (const each of ledgerNow(city)) {
    const dollars = each.dollars / 12;
    if (each.line === "shops" || each.line === "offices")
      books.moreTax += (dollars * boost[each.line]) / (1 + all[each.line]);
    if (each.side === "brings" && (each.line === "works" || each.line === "farms"))
      books.moreTax += (dollars * boost.works) / (1 + all.works);
    if (each.of !== of) continue;
    if (each.side === "costs") books.upkeep += dollars;
    else books[each.line === "businessJobs" ? "jobTax" : "visitors"] += dollars;
  }
  books.net = books.visitors + books.jobTax - books.upkeep;
  return books;
}

/** Something to look at on the map, for one line of the budget. */
export interface Thing {
  name: string;
  x: number;
  y: number;
  tiles: number;
  /** A month. */
  dollars: number;
}
/** What a line of the budget is made of, dearest first. */
export function opened(city: City, side: Side, line: BudgetLine): Thing[] {
  const street = streetsBy((i) => (isRoad(city, i) ? city.kind[i]! : 0));
  const all = linesOf(city, rulesOf(city), layoutOf(city), lifeOf(city));
  const powerLine = streetsBy((i) => city.powerLine[i]!);
  const park = new Map<number, number[]>();
  for (const use of [Use.Park, Use.Farm])
    for (const group of groupsOf((i) => city.use[i] === use))
      for (const i of group) park.set(i, group);

  /** What the dollar is grouped by, and what that is called. */
  const ownerOf = ({ tile, of }: Entry): [owner: unknown, name: string] => {
    if (of && "type" in of) return [of, of.type];
    if (of && "zone" in of) return [of, of.zone];
    if (of) return [of, all.lines[all.lineAt(docksOf(of)[0])]!.name];
    if (line === "power") return [powerLine(tile), "power line"];
    if (line === "fares") return [tile, "stop"];
    if (line === "roads") return [street(tile), roadKind(city, tile)];
    if (line === "metro" || line === "buses") {
      const [first] = linesAt(city, all, line === "metro" ? "metro" : "bus", tile);
      return [first, first!.name];
    }
    if (line === "parks" || line === "farms")
      return [park.get(tile), line === "parks" ? "park" : "farm"];
    return [tile, `level ${city.level[tile]}`];
  };
  const things = new Map<unknown, Thing>();
  for (const entry of ledgerNow(city)) {
    if (entry.side !== side || entry.line !== line) continue;
    const [owner, name] = ownerOf(entry);
    const thing = things.get(owner) ?? {
      name,
      x: xOf(entry.tile),
      y: yOf(entry.tile),
      tiles: 0,
      dollars: 0,
    };
    const { of } = entry;
    thing.tiles +=
      !of || "from" in of ? 1 : "zone" in of ? of.tiles.length : plotOf(rulesOf(city), of).length;
    thing.dollars += entry.dollars / 12;
    things.set(owner, thing);
  }
  return [...things.values()].sort((a, b) => b.dollars - a.dollars);
}
