import type { Rules } from "../balance";
import {
  type Building,
  type Business,
  type City,
  incomeOf,
  SIZE,
  tileAt,
  Use,
  xOf,
  yOf,
} from "./city";
import { isStreet, waysOut } from "./roads";
import type { Site, Zone } from "./sites";
import { plotOf } from "./land";
import type { Surroundings } from "./surroundings";
import { sizeOf, type Traffic } from "./trips";
import { visit, type Visitors } from "./visitors";
import type { Layout } from "./world";

/** A workplace that isn't a lot: a stadium, runway or pier, or the jobs beyond the map. */
export interface Firm {
  building: Building | null;
  site?: Site;
  business: Business | null;
  door: number;
  jobs: number;
}
export interface Trade {
  /** People, flights or jobs' goods a day: how many it can serve, how many ask, and how many come at this price. */
  can: number;
  wants: number;
  served: number;
}
export interface Businesses {
  trade: Record<Business, Trade>;
  /** What they add to homes, Shops and Works: 0.1 is 10%. */
  boost: { homes: number; shops: number; works: number };
  /** On Shops: shoppers for each job who came by plane, to a stadium nearby, or from elsewhere to something nearby. */
  visitors: Float32Array;
  fromElsewhere: Visitors;
}

const KINDS: Business[] = ["stadium", "runway", "pier"];
export const RUNS: Record<Zone, "runway" | "pier"> = { airport: "runway", seaport: "pier" };
type Size = keyof Rules["business"]["sizes"];
const isStadium = ({ type }: Building) => type.startsWith("stadium");

export function findFirms(city: City, rules: Rules, sites: Site[]): Firm[] {
  const firms: Firm[] = waysOut(city, rules).map(({ tile, jobs }) => ({
    building: null,
    business: null,
    door: tile,
    jobs: Math.round(jobs),
  }));
  for (const building of city.buildings) {
    if (!isStadium(building)) continue;
    const { size } = rules.buildings[building.type];
    const [x, y] = [building.x + (size - 1) / 2, building.y + (size - 1) / 2];
    let [nearest, door] = [rules.business.reach, -1];
    for (let i = 0; i < SIZE; i++) {
      if (!isStreet(city, i)) continue;
      const far = Math.max(Math.abs(xOf(i) - x), Math.abs(yOf(i) - y)) - size / 2;
      if (far < nearest) [nearest, door] = [far, i];
    }
    const { jobs } = rules.business.sizes[building.type as Size];
    if (door >= 0) firms.push({ building, business: "stadium", door, jobs: Math.round(jobs) });
  }
  for (const site of sites) {
    const { zone, door, units } = site;
    const jobs = Math.round(rules.business.sizes[RUNS[zone]].jobs * units);
    if (door >= 0 && jobs) firms.push({ building: null, site, business: RUNS[zone], door, jobs });
  }
  return firms;
}

/** Everything that serves people, flights or goods, and how many a day. */
export function venuesOf(city: City, rules: Rules, { sites }: Pick<Layout, "sites">) {
  const { sizes } = rules.business;
  return [
    ...city.buildings.filter(isStadium).map((of) => ({
      of,
      tile: tileAt(of.x, of.y),
      business: "stadium" as const,
      serves: sizes[of.type as Size].serves,
    })),
    ...sites.map((of) => ({
      of,
      tile: of.tiles[0]!,
      business: RUNS[of.zone],
      serves: sizes[RUNS[of.zone]].serves * of.works,
    })),
  ];
}

export function runBusinesses(
  city: City,
  rules: Rules,
  layout: Layout,
  traffic: Traffic,
  surroundings: Surroundings,
): Businesses {
  const { streets } = layout;
  const { flights, soldHome, sizes } = rules.business;
  const venues = venuesOf(city, rules, layout);
  const people = { low: 0, middle: 0, high: 0 };
  let [shops, offices, works] = [0, 0, 0];
  for (const i of streets.lots) {
    const size = sizeOf(city, rules, i);
    const staffed = traffic.staffed[streets.door[i]!]!;
    if (city.use[i] === Use.Homes) people[incomeOf(city, i)] += size;
    if (city.use[i] === Use.Shops)
      if (city.office[i]) offices += size * staffed;
      else shops += size * staffed;
    if (city.use[i] === Use.Works) works += size * staffed;
  }
  const { low, middle, high } = people;
  const wants = {
    stadium: low + middle + high,
    runway:
      (shops + offices) * flights.shops +
      low * flights.low +
      middle * flights.middle +
      high * flights.high,
    pier: Math.max(0, works - shops * soldHome),
  };
  const boost = { homes: 0, shops: 0, works: 0 };
  const trade = {} as Businesses["trade"];
  for (const kind of KINDS) {
    const can = venues.reduce((sum, each) => sum + (each.business === kind ? each.serves : 0), 0);
    const served = Math.min(can, wants[kind] * (1 - city.prices[kind]));
    trade[kind] = { can, wants: wants[kind], served };
    const share = wants[kind] ? served / wants[kind] : 0;
    for (const use of ["homes", "shops", "works"] as const)
      boost[use] += rules.business[kind].boost[use] * share;
  }
  const flownIn = traffic.shopJobs ? trade.runway.served / traffic.shopJobs : 0;
  const visitors = new Float32Array(SIZE).fill(flownIn);
  const { fans } = rules.business;
  for (const building of city.buildings.filter(isStadium)) {
    const share = sizes[building.type as Size].serves / Math.max(1, trade.stadium.can);
    const served = trade.stadium.served * share;
    const { size } = rules.buildings[building.type];
    const near = streets.lots.filter(
      (i) =>
        city.use[i] === Use.Shops &&
        !city.office[i] &&
        Math.max(building.x - xOf(i), xOf(i) - building.x - size + 1) <= fans.reach &&
        Math.max(building.y - yOf(i), yOf(i) - building.y - size + 1) <= fans.reach,
    );
    const jobs = near.reduce((sum, i) => sum + sizeOf(city, rules, i), 0);
    for (const i of near) visitors[i]! += (served * fans.shop) / Math.max(1, jobs);
  }
  const stadiums = venues.flatMap((each) =>
    each.business === "stadium" ? [{ tiles: plotOf(rules, each.of), serves: each.serves }] : [],
  );
  const fromElsewhere = visit(city, rules, layout, surroundings, trade, stadiums, visitors);
  return { trade, boost, visitors, fromElsewhere };
}
