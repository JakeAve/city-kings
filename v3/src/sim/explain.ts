import type { Rules } from "../balance";
import {
  type At,
  type BuildingType,
  type City,
  density,
  type Density,
  type Income,
  HEIGHT,
  incomeOf,
  isWater,
  type RoadKind,
  roadKind,
  type Route,
  Stop,
  tileAt,
  Track,
  type TrackKind,
  tripKey,
  Use,
  WIDTH,
  xOf,
  yOf,
} from "./city";
import { type Check, checksFor, isLot, totalsOf } from "./growth";
import { putUpOf, rateOf, type PutUp } from "./income";
import { buildingAt } from "./land";
import { type Harvest, percentOf } from "./farms";
import { type RideInfo, rideOn } from "./lines";
import { jobsIn, RUNS } from "./business";
import { type Books, booksOf, dollarsAt, taxFrom } from "./money";
import { nextSize, shoplessWords } from "./needs";
import { layerOf, Layer, RIDES, tileOf } from "./network";
import { POWER, powerFrom } from "./power";
import { count, floodFrom, parkReach, tilesOf } from "./sites";
import { isRoad, roadUpkeep, streetsBy } from "./roads";
import { supplyAt, type SupplyHere } from "./supply";
import { trackKind } from "./transit";
import { sizeOf, type WorkProblem, workProblemOf } from "./trips";
import { type ValueParts, valueParts } from "./value";
import { WATER, type WaterFrom, waterFrom } from "./water";
import { type WithoutCar, withoutCarAt } from "./withoutCar";
import { layoutOf, lifeOf, rulesOf } from "./world";

const NAMES = {
  [Use.Empty]: "empty",
  [Use.Road]: "road",
  [Use.Homes]: "homes",
  [Use.Shops]: "shops",
  [Use.Works]: "works",
  [Use.Farm]: "farm",
  [Use.Park]: "park",
  [Use.Building]: "building",
  [Use.Airport]: "airport",
  [Use.Seaport]: "seaport",
} as const;

export interface Explain {
  tile: number;
  x: number;
  y: number;
  isWater: boolean;
  is: (typeof NAMES)[Use] | "offices";
  track: TrackKind | null;
  hasStation: boolean;
  /** The lines over this tile, who rides them and why not, and what a station here serves. */
  metro: RideInfo | null;
  bus: RideInfo | null;
  /** Also on the water that ferries sail over. */
  ferry: RideInfo | null;
  hasBusStop: boolean;
  hasPowerLine: boolean;
  /** Dollars a month of everything on this tile, or of the whole building. A ferry costs half at each dock, and a fare is paid where people get on first. */
  brings: number;
  costs: number;
  road?: {
    kind: RoadKind;
    /** People a day, by car. */
    traffic: number;
    room: number;
    /** The homes whose people use it, on foot or by bus too. */
    homes: number[];
    /** The whole street in a straight line. A crossing belongs to the longer one. Costs are dollars a month. */
    street: { from: At; to: At; tiles: number; costs: number };
  };
  building?: { type: BuildingType; x: number; y: number; makesPower?: number };
  /** On every road, line and plant that carries power, and on every lot. */
  power?: SupplyHere;
  /** On every road and pump that carries water, and on every lot. */
  water?: SupplyHere;
  /** What a pump or tower gives, and why it isn't more. */
  givesWater?: WaterFrom;
  /** Police and fire: with more people in reach than it serves, it works only for this share. */
  station?: { reach: number; serves: number; people: number; works: number };
  /** The jobs in a building, airport, seaport, station, bus stop or dock, and how many are taken. */
  staff?: {
    jobs: number;
    filled: number;
    /** The street its people come by, or -1. Without one it has no jobs. */
    street: number;
  };
  /** An airport or seaport. What it brings and costs is shared out over its tiles. */
  site?: {
    /** What stands on this tile, such as a runway. */
    part: string | null;
    tiles: number;
    holds: string;
    /** Flights or jobs' goods a day. */
    serves: number;
    /** What there is no room for, before it can hold more. */
    short: string;
    blocked: number;
    street: number;
  };
  /** What a stadium, airport or seaport earns and costs as a whole. */
  books?: Books;
  park?: { tiles: number; reach: number };
  /** The whole farm. Land that is left over has no part on it. */
  farm?: {
    part: string | null;
    tiles: number;
    fields: number;
    /** What there is no room for, before it can have another field. */
    short: string;
    isWorked: boolean;
    jobs: number;
    /** Jobs that are taken. Without workers there is no tax either. */
    filled: number;
    street: number;
    /** Percent of the best harvest, and the sum behind it. The tax follows it. */
    harvest: number;
    harvestParts: Harvest;
    /** Farmers come from this harvest on, and leave below the other. */
    starts: number;
    stops: number;
    /** Of the whole farm, dollars a month. */
    brings: number;
  };
  lot?: {
    density: Density | null;
    level: number;
    /** The level a heritage site keeps, also when it stands empty. Null for all others. */
    heritage: number | null;
    /** People, or jobs. */
    size: number;
    /** The part of the jobs that is taken. Always 1 for homes. */
    filled: number;
    income: Income | null;
    /** The street it uses, or -1. */
    street: number;
    landValue: number;
    /** The points land value moves toward. */
    valueParts: ValueParts;
    /** The highest tax rate they put up with, as a sum, and the rate now. */
    putsUp: PutUp;
    tax: number;
    /** What its next level needs, and the first thing that is missing as a sentence. */
    next: Check[];
    needs: string;
    crime: number;
    pollution: number;
  };
  /** Where the people of a home go. */
  work?: {
    minutes: number;
    jobless: number;
    /** What keeps its drivers from the jobs that are open, or null if they can get to one. */
    problem: WorkProblem | null;
    routes: Route[];
  };
  /** Its people who have no car, how they go to work, and why some can't. */
  withoutCar?: WithoutCar | null;
}

/** Everything about one tile. */
export function explain(city: City, tile: number): Explain {
  const [rules, layout, life] = [rulesOf(city), layoutOf(city), lifeOf(city)];
  const { traffic, surroundings } = life;
  const use = city.use[tile]! as Use;
  const building = buildingAt(city, rules, tile);
  const site = layout.sites.find((each) => each.tiles.includes(tile));
  const answer: Explain = {
    tile,
    x: xOf(tile),
    y: yOf(tile),
    isWater: isWater(city, tile),
    is: city.office[tile] ? "offices" : NAMES[use],
    track: city.track[tile] === Track.None ? null : trackKind(city, tile),
    hasStation: (city.stops[tile]! & Stop.Station) !== 0,
    metro: rideOn(city, rules, layout, life, "metro", tile),
    bus: rideOn(city, rules, layout, life, "bus", tile),
    ferry: rideOn(city, rules, layout, life, "ferry", tile),
    hasBusStop: (city.stops[tile]! & Stop.Bus) !== 0,
    hasPowerLine: city.powerLine[tile] === 1,
    ...dollarsAt(city, tile, building ?? site),
  };
  if (use === Use.Road) {
    const homes = new Set<number>();
    for (const trips of [city.work, city.shop])
      for (const [key, { routes }] of trips)
        if (routes.some(({ path }) => path.some((at) => isOnStreet(at) && tileOf(at) === tile)))
          homes.add(key >> 1);
    answer.road = {
      kind: roadKind(city, tile),
      traffic: layout.net.load[tile]!,
      room: layout.net.room[tile]!,
      homes: [...homes],
      street: wholeStreet(city, rules, tile),
    };
  }
  if (building) {
    answer.building = { ...building };
    const makesPower = powerFrom(city, rules, life, building);
    if (makesPower !== undefined) answer.building.makesPower = makesPower;
    const givesWater = waterFrom(city, rules, life, building);
    if (givesWater) answer.givesWater = givesWater;
  }
  if (building ?? site) answer.books = booksOf(city, rules, layout, life, (building ?? site)!);
  const staff = layout.firms.filter(
    (firm) =>
      firm.stop === tile ||
      (building && firm.building === building) ||
      (site && firm.site === site),
  );
  if (staff.length || (building && jobsIn(rules, building)))
    answer.staff = {
      jobs: staff.reduce((sum, { jobs }) => sum + jobs, 0),
      filled: staff.reduce((sum, { jobs, door }) => sum + jobs * traffic.staffed[door]!, 0),
      street: staff[0]?.door ?? -1,
    };
  const isAnyLot = use >= Use.Homes && use <= Use.Farm;
  const totals = totalsOf(city, rules, layout, life);
  const power = supplyAt(city, POWER, layout.power, totals.power, tile);
  if (power) answer.power = power;
  const water = supplyAt(city, WATER, layout.water, totals.water, tile);
  if (water) answer.water = water;
  const station = surroundings.cover.stations.find((each) => each.building === building);
  if (station) {
    const { reach, serves, people } = station;
    answer.station = { reach, serves, people, works: Math.min(1, serves / Math.max(1, people)) };
  }
  if (site) {
    const kind = RUNS[site.zone];
    const serves = site.works * rules.business.sizes[kind].serves;
    answer.site = {
      part: site.parts.find((part) => tilesOf(part).includes(tile))?.name ?? null,
      tiles: site.tiles.length,
      holds: count(site.units, kind),
      serves,
      short: site.short,
      blocked: site.blocked,
      street: site.door,
    };
  }
  if (use === Use.Park) {
    const tiles = floodFrom([tile], (i) => city.use[i] === Use.Park).size;
    answer.park = { tiles, reach: parkReach(rules, tiles) };
  }
  const n = layout.farms.findIndex((each) => each.tiles.includes(tile));
  if (n >= 0) {
    const { tiles, parts, units, short, door } = layout.farms[n]!;
    const land = parts.flatMap(tilesOf);
    const sum = (of: (i: number) => number) => land.reduce((all, i) => all + of(i), 0);
    answer.farm = {
      part: parts.find((part) => tilesOf(part).includes(tile))?.name ?? null,
      tiles: tiles.length,
      fields: units,
      short,
      isWorked: city.level[tile]! > 0,
      jobs: sum((i) => sizeOf(city, rules, i)),
      filled:
        door < 0
          ? 0
          : sum((i) => sizeOf(city, rules, i) * traffic.staffed[layout.streets.door[i]!]!),
      street: door,
      harvest: percentOf(life.harvests.farms[n]!),
      harvestParts: life.harvests.farms[n]!,
      starts: rules.farms.starts,
      stops: rules.farms.stops,
      brings: sum((i) => taxFrom(city, rules, layout, life, i)) / 12,
    };
  }
  if (!isAnyLot) return answer;

  const street = layout.streets.door[tile]!;
  const isHome = use === Use.Homes;
  const putsUp = use === Use.Farm ? {} : putUpOf(city, rules, layout, life, tile);
  const limit = Object.values(putsUp).reduce((sum, n) => sum + n, 0);
  const canGrow = isLot(use) && street >= 0;
  const next = canGrow ? checksFor(city, rules, layout, life, totals, tile, limit) : [];
  const problem =
    isHome && street >= 0 ? workProblemOf(city, rules, layout, traffic, street) : null;
  const lacksShoppers =
    use === Use.Shops && !city.level[tile] && next.find(({ ok }) => !ok)?.need === "shoppers";
  const shopless = lacksShoppers ? shoplessWords(city, rules, traffic) : null;
  const needs =
    answer.farm && street >= 0
      ? farmNeeds(answer.farm)
      : nextSize(city, rules, tile, next, problem, !traffic.lotJobsAt[street], {
          power: power?.lack.why,
          water: water?.lack.why,
        });
  answer.lot = {
    density: use === Use.Farm ? null : density(city, tile),
    level: city.level[tile]!,
    heritage: city.heritage[tile] || null,
    size: sizeOf(city, rules, tile),
    filled: isHome ? 1 : street < 0 ? 0 : traffic.staffed[street]!,
    income: isHome && city.level[tile] ? incomeOf(city, tile) : null,
    street,
    landValue: city.value[tile]!,
    valueParts: valueParts(city, rules, layout, life, tile),
    putsUp,
    tax: rateOf(city, tile),
    next,
    needs: shopless ? `${needs}. ${shopless}` : needs,
    crime: surroundings.crime[tile]!,
    pollution: surroundings.pollution[tile]!,
  };
  if (isHome) answer.withoutCar = withoutCarAt(city, rules, layout, life, tile);
  if (isHome)
    answer.work = {
      minutes: traffic.minutes[tile]!,
      jobless: traffic.jobless[tile]!,
      problem,
      routes: [true, false].flatMap((car) => city.work.get(tripKey(tile, car))?.routes ?? []),
    };
  return answer;
}
const STREET: Layer[] = [Layer.Car, Layer.Foot, ...RIDES.bus];
const isOnStreet = (at: number) => STREET.includes(layerOf(at));

function farmNeeds({ isWorked, fields, short, harvest, starts }: NonNullable<Explain["farm"]>) {
  if (isWorked) return "A field doesn't grow bigger";
  if (!fields) return `It has no room for a ${short}`;
  if (harvest >= starts) return "It has all it needs, and farmers come next week";
  return `Farmers need a harvest of ${starts}%, and it is ${Math.floor(harvest)}%`;
}

function wholeStreet(city: City, rules: Rules, tile: number) {
  const streetAt = streetsBy((i) => (isRoad(city, i) ? city.kind[i]! : 0));
  const street = streetAt(tile);
  const [x, y] = [xOf(tile), yOf(tile)];
  const line = Array.from({ length: street < 0 ? HEIGHT : WIDTH }, (_, n) =>
    street < 0 ? tileAt(x, n) : tileAt(n, y),
  ).filter((i) => isRoad(city, i) && streetAt(i) === street);
  const at = (i: number): At => [xOf(i), yOf(i)];
  return {
    from: at(line[0]!),
    to: at(line.at(-1)!),
    tiles: line.length,
    costs: line.reduce((sum, i) => sum + roadUpkeep(city, rules, i), 0) / 12,
  };
}
