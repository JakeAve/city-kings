import type { Rules } from "../balance";
import { type Building, type Business, type City, incomeOf, SIZE, Use, xOf, yOf } from "./city";
import { isStreet, waysOut } from "./roads";
import { sizeOf, type Traffic } from "./trips";
import type { Layout } from "./world";

/** A workplace that isn't a lot: a stadium, runway or pier, or the jobs beyond the map. */
export interface Firm {
  building: Building | null;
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
  /** Shoppers for each Shops job who came by plane. */
  flownIn: number;
}

const KINDS: Business[] = ["stadium", "runway", "pier"];
type Size = keyof Rules["business"]["sizes"];
export const businessOf = ({ type }: Building): Business | null =>
  KINDS.find((kind) => type.startsWith(kind)) ?? null;

export function findFirms(city: City, rules: Rules): Firm[] {
  const firms: Firm[] = waysOut(city, rules).map(({ tile, jobs }) => ({
    building: null,
    business: null,
    door: tile,
    jobs: Math.round(jobs),
  }));
  for (const building of city.buildings) {
    const business = businessOf(building);
    if (!business) continue;
    const { size } = rules.buildings[building.type];
    const [x, y] = [building.x + (size - 1) / 2, building.y + (size - 1) / 2];
    let [nearest, door] = [rules.business.reach, -1];
    for (let i = 0; i < SIZE; i++) {
      if (!isStreet(city, i)) continue;
      const far = Math.max(Math.abs(xOf(i) - x), Math.abs(yOf(i) - y)) - size / 2;
      if (far < nearest) [nearest, door] = [far, i];
    }
    const { jobs } = rules.business.sizes[building.type as Size];
    if (door >= 0) firms.push({ building, business, door, jobs: Math.round(jobs) });
  }
  return firms;
}

export function runBusinesses(
  city: City,
  rules: Rules,
  { streets }: Layout,
  traffic: Traffic,
): Businesses {
  const { flights, soldHome, sizes } = rules.business;
  const people = { low: 0, middle: 0, high: 0 };
  let [shops, works] = [0, 0];
  for (const i of streets.lots) {
    const size = sizeOf(city, rules, i);
    const staffed = traffic.staffed[streets.door[i]!]!;
    if (city.use[i] === Use.Homes) people[incomeOf(city, i)] += size;
    if (city.use[i] === Use.Shops) shops += size * staffed;
    if (city.use[i] === Use.Works) works += size * staffed;
  }
  const { low, middle, high } = people;
  const wants = {
    stadium: low + middle + high,
    runway:
      shops * flights.shops + low * flights.low + middle * flights.middle + high * flights.high,
    pier: Math.max(0, works - shops * soldHome),
  };
  const boost = { homes: 0, shops: 0, works: 0 };
  const trade = {} as Businesses["trade"];
  for (const kind of KINDS) {
    const can = city.buildings
      .filter((each) => businessOf(each) === kind)
      .reduce((sum, { type }) => sum + sizes[type as Size].serves, 0);
    const served = Math.min(can, wants[kind] * (1 - city.prices[kind]));
    trade[kind] = { can, wants: wants[kind], served };
    const share = wants[kind] ? served / wants[kind] : 0;
    for (const use of ["homes", "shops", "works"] as const)
      boost[use] += rules.business[kind].boost[use] * share;
  }
  const flownIn = traffic.shopJobs ? trade.runway.served / traffic.shopJobs : 0;
  return { trade, boost, flownIn };
}
