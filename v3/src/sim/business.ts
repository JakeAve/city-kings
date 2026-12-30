import type { Rules } from "../balance";
import {
  type Building,
  type Business,
  type City,
  incomeOf,
  HEIGHT,
  SIZE,
  Stop,
  tileAt,
  Use,
  WIDTH,
  inside,
} from "./city";
import { isStreet, waysOut } from "./roads";
import type { Site, Zone } from "./sites";
import { plotOf } from "./land";
import { streetsNear } from "./transit";
import type { Surroundings } from "./surroundings";
import { sizeOf, type Traffic } from "./trips";
import type { Due } from "./turns";
import { visit, type Visitors } from "./visitors";
import type { Layout } from "./world";

/** A workplace that isn't a lot: a stadium, runway or pier, what the city runs itself, or the jobs beyond the map. */
export interface Firm {
  building: Building | null;
  site?: Site;
  /** The tile of a station, bus stop or dock. */
  stop?: number;
  /** Null for what the city runs and for jobs beyond the map. They bring no tax. */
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
  boost: { homes: number; shops: number; offices: number; works: number };
  /** On Shops: shoppers for each job who came by plane, to a stadium nearby, or from elsewhere to something nearby. */
  visitors: Float32Array;
  fromElsewhere: Visitors;
}

const KINDS: Business[] = ["stadium", "runway", "pier"];
export const RUNS: Record<Zone, "runway" | "pier"> = { airport: "runway", seaport: "pier" };
type Size = keyof Rules["business"]["sizes"];
const isStadium = ({ type }: Building) => type.startsWith("stadium");

/** Jobs in a building when a street is near it. */
export function jobsIn(rules: Rules, { type }: Building): number {
  const { cityJobs, business } = rules;
  if (type in cityJobs) return Math.round(cityJobs[type as keyof typeof cityJobs]);
  return type in business.sizes ? Math.round(business.sizes[type as Size].jobs) : 0;
}

/** The nearest street to a building, or -1. */
function doorOf(city: City, rules: Rules, building: Building): number {
  const { size } = rules.buildings[building.type];
  const [x, y] = [building.x + (size - 1) / 2, building.y + (size - 1) / 2];
  let [nearest, door] = [rules.business.reach, -1];
  const most = Math.ceil(nearest);
  for (let b = Math.max(0, building.y - most); b < Math.min(HEIGHT, building.y + size + most); b++)
    for (
      let a = Math.max(0, building.x - most);
      a < Math.min(WIDTH, building.x + size + most);
      a++
    ) {
      const far = Math.max(Math.abs(a - x), Math.abs(b - y)) - size / 2;
      if (far < nearest && isStreet(city, tileAt(a, b))) [nearest, door] = [far, tileAt(a, b)];
    }
  return door;
}

export function findFirms(city: City, rules: Rules, sites: Site[]): Firm[] {
  const firms: Firm[] = waysOut(city, rules).map(({ tile, jobs }) => ({
    building: null,
    business: null,
    door: tile,
    jobs: Math.round(jobs),
  }));
  for (const building of city.buildings) {
    const jobs = jobsIn(rules, building);
    const door = jobs ? doorOf(city, rules, building) : -1;
    const business = isStadium(building) ? "stadium" : null;
    if (door >= 0) firms.push({ building, business, door, jobs });
  }
  const { transit, cityJobs } = rules;
  const addStop = (stop: number, reach: number, jobs: number) => {
    const near = streetsNear(city, stop, reach).sort((a, b) => a.steps - b.steps)[0];
    if (near && Math.round(jobs))
      firms.push({ building: null, stop, business: null, door: near.tile, jobs: Math.round(jobs) });
  };
  city.stops.forEach((stops, i) => {
    if (stops & Stop.Station) addStop(i, transit.station.reach, cityJobs.station);
    if (stops & Stop.Bus) addStop(i, transit.reach, cityJobs.busStop);
  });
  for (const { from, to } of city.ferries)
    for (const dock of [from, to]) addStop(dock, transit.reach, cityJobs.dock);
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
  due?: Due,
): Businesses {
  const { streets } = layout;
  const { flights, soldHome, sizes } = rules.business;
  const venues = venuesOf(city, rules, layout);
  const people = { low: 0, middle: 0, high: 0 };
  let [shops, offices, works] = [0, 0, 0];
  // Sums of parts depend on their order, so a city that isn't counted in turns goes on with the order it always had.
  for (const i of city.counting > 1 ? streets.inRows : streets.lots) {
    const use = city.use[i];
    const size = sizeOf(city, rules, i);
    if (!size) continue;
    if (use === Use.Homes) people[incomeOf(city, i)] += size;
    else if (use !== Use.Farm) {
      const filled = size * traffic.staffed[streets.door[i]!]!;
      if (use === Use.Works) works += filled;
      else if (city.office[i]) offices += filled;
      else shops += filled;
    }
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
  const boost = { homes: 0, shops: 0, offices: 0, works: 0 };
  const trade = {} as Businesses["trade"];
  for (const kind of KINDS) {
    const can = venues.reduce((sum, each) => sum + (each.business === kind ? each.serves : 0), 0);
    const served = Math.min(can, wants[kind] * (1 - city.prices[kind]));
    trade[kind] = { can, wants: wants[kind], served };
    const share = wants[kind] ? served / wants[kind] : 0;
    for (const use of ["homes", "shops", "offices", "works"] as const)
      boost[use] += rules.business[kind].boost[use] * share;
  }
  const flownIn = traffic.shopJobs ? trade.runway.served / traffic.shopJobs : 0;
  const visitors = new Float32Array(SIZE).fill(flownIn);
  const { fans } = rules.business;
  for (const building of city.buildings.filter(isStadium)) {
    const share = sizes[building.type as Size].serves / Math.max(1, trade.stadium.can);
    const served = trade.stadium.served * share;
    const { size } = rules.buildings[building.type];
    const near: number[] = [];
    for (let y = building.y - fans.reach; y < building.y + size + fans.reach; y++)
      for (let x = building.x - fans.reach; x < building.x + size + fans.reach; x++) {
        const i = tileAt(x, y);
        if (!inside(x, y) || city.use[i] !== Use.Shops || city.office[i]) continue;
        if (streets.door[i]! >= 0) near.push(i);
      }
    const jobs = near.reduce((sum, i) => sum + sizeOf(city, rules, i), 0);
    for (const i of near) visitors[i]! += (served * fans.shop) / Math.max(1, jobs);
  }
  const stadiums = venues.flatMap((each) =>
    each.business === "stadium" ? [{ tiles: plotOf(rules, each.of), serves: each.serves }] : [],
  );
  const fromElsewhere = visit(city, rules, layout, surroundings, trade, stadiums, visitors, due);
  return { trade, boost, visitors, fromElsewhere };
}
