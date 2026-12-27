import type { Rules } from "../balance";
import { lookAround, sumByArea } from "./areas";
import type { City } from "./city";
import { footOf } from "./network";
import { sizeOf, type Traffic, withoutCar } from "./trips";
import type { Layout } from "./world";

/** What is in reach of an area by car or by one ride, within the time people take to work. */
interface Near {
  /** Open jobs. */
  jobs: number;
  /** People without a job, and with those who would have a shorter way to one here. */
  looking: number;
  comers: number;
}
/** The same within the time they take to shop: shoppers, and jobs in Shops. */
interface NearShops {
  shoppers: number;
  counters: number;
}
interface Asks {
  look: ReturnType<typeof lookAround>;
  open: Float32Array;
  looking: Float32Array;
  working: Float32Array;
  time: Float32Array;
  shoppers: Float32Array;
  counters: Float32Array;
  near: Map<number, Near>;
  shops: Map<number, NearShops>;
}
const between0And1 = (n: number) => Math.max(0, Math.min(1, n));
// Made when somebody asks, and kept as long as the traffic. It changes nothing, so it doesn't matter who asks first.
const asked = new WeakMap<Traffic, Asks>();
function asksOf(rules: Rules, { net, areas, trips }: Layout, traffic: Traffic): Asks {
  let asks = asked.get(traffic);
  if (asks) return asks;
  const { crowd, open, looking } = traffic;
  const sum = (...all: Float32Array[]) => sumByArea(areas, net, ...all);
  asks = {
    look: lookAround(net, areas, rules),
    open: sum(open.work),
    looking: sum(looking.work.onFoot, looking.work.byCar),
    working: sum(trips.work.onFoot, trips.work.byCar),
    time: sum(trips.work.time),
    shoppers: sum(crowd.onFoot, crowd.byCar).map((n) => n * crowd.goes.shop),
    counters: sum(crowd.counters),
    near: new Map(),
    shops: new Map(),
  };
  asked.set(traffic, asks);
  return asks;
}
function nearOf(rules: Rules, layout: Layout, traffic: Traffic, street: number): Near {
  const asks = asksOf(rules, layout, traffic);
  const from = layout.areas.of[footOf(layout.net, street)] ?? -1;
  let near = asks.near.get(from);
  if (near) return near;
  near = { jobs: 0, looking: 0, comers: 0 };
  const found = near;
  if (from >= 0)
    asks.look(from, rules.trips.workMinutes, (area, time) => {
      found.jobs += asks.open[area]!;
      found.looking += asks.looking[area]!;
      found.comers += asks.looking[area]!;
      // About the part of them whose way is longer than this: ways are from half to one and a half times the mean.
      const working = asks.working[area]!;
      if (working)
        found.comers += working * between0And1(1.5 - (time * working) / asks.time[area]!);
    });
  asks.near.set(from, near);
  return near;
}

function shopsNear(rules: Rules, layout: Layout, traffic: Traffic, street: number): NearShops {
  const asks = asksOf(rules, layout, traffic);
  const from = layout.areas.of[footOf(layout.net, street)] ?? -1;
  let near = asks.shops.get(from);
  if (near) return near;
  near = { shoppers: 0, counters: 0 };
  const found = near;
  if (from >= 0)
    asks.look(from, rules.trips.shopMinutes, (area) => {
      found.shoppers += asks.shoppers[area]!;
      found.counters += asks.counters[area]!;
    });
  asks.shops.set(from, near);
  return near;
}

/** Drivers among the people who would move in. The others look for work once they live there. */
export function newDrivers(city: City, rules: Rules, home: number, newPeople: number): number {
  const people = sizeOf(city, rules, home);
  const driving = (all: number) => all - withoutCar(city, rules, home, all);
  return driving(people + newPeople) - driving(people);
}

/** About how many open jobs in reach are left for the new people of a home, after those who look already, and how many of them it takes for it to grow. */
export function jobsFor(
  city: City,
  rules: Rules,
  layout: Layout,
  traffic: Traffic,
  home: number,
  newPeople: number,
): { has: number; needs: number } {
  const count = newDrivers(city, rules, home, newPeople);
  const { jobs, looking } = nearOf(rules, layout, traffic, layout.streets.door[home]!);
  return {
    has: Math.floor(Math.max(0, jobs - looking)),
    needs: Math.ceil(count * (1 - rules.growth.joblessGrow)),
  };
}

/** By place on foot: people who would move in if there were a job for them. */
export type Waiting = Float32Array;
function waitingNear(
  rules: Rules,
  layout: Layout,
  traffic: Traffic,
  street: number,
  minutes: number,
  waiting: Waiting,
) {
  const people = sumByArea(layout.areas, layout.net, waiting);
  let sum = 0;
  const from = layout.areas.of[footOf(layout.net, street)] ?? -1;
  if (from >= 0)
    asksOf(rules, layout, traffic).look(from, minutes, (area) => void (sum += people[area]!));
  return sum;
}

/**
 * People who would come to work at the first Shop or workplace on a street: those without a job, those who now take
 * longer, and those who would move in for a job. Without this, such a lot opens, stays empty and closes, again and again.
 */
export function wouldCome(
  rules: Rules,
  layout: Layout,
  traffic: Traffic,
  street: number,
  enough: number,
  waiting: () => Waiting,
): number {
  const { comers } = nearOf(rules, layout, traffic, street);
  if (comers >= enough) return comers;
  return comers + waitingNear(rules, layout, traffic, street, rules.trips.workMinutes, waiting());
}

/**
 * Shoppers who live in reach of a street by car, for each Shops job in reach, with `more` jobs added. It also counts those
 * who shop elsewhere now. The first Shops of a city count on people who would move in for a job too, or both would wait for
 * each other.
 */
export function shoppersNear(
  rules: Rules,
  layout: Layout,
  traffic: Traffic,
  street: number,
  more: number,
  waiting?: () => Waiting,
): number {
  const { counters, shoppers } = shopsNear(rules, layout, traffic, street);
  const jobs = counters + more;
  if (!jobs) return 0;
  const later =
    traffic.shopJobs || !waiting
      ? 0
      : waitingNear(rules, layout, traffic, street, rules.trips.shopMinutes, waiting()) *
        rules.trips.shoppers;
  return (shoppers + later) / jobs;
}
