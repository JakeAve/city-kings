import type { Rules } from "../balance";
import {
  type City,
  DENSITIES,
  incomeOf,
  isWater,
  roll,
  type Route,
  SIZE,
  type Trip,
  tripKey,
  Use,
} from "./city";
import { spread } from "./fields";
import {
  comersTo,
  FAR,
  isOpen,
  Layer,
  type Links,
  node,
  Places,
  type Ride,
  rideAt,
  seek,
  tileOf,
  travel,
  withinReach,
} from "./network";
import { isRoad, isStreet, pairs, waysOut } from "./roads";
import type { Layout } from "./world";

/** The network counts thirds of a minute. */
export const MINUTE = 12;

/** People who live on a lot, or jobs on it. Whole numbers, also under changed rules. */
export const sizeOf = (city: City, rules: Rules, i: number) => Math.round(holdsAt(city, rules, i));
function holdsAt(city: City, rules: Rules, i: number): number {
  const { holds } = rules.land;
  const level = city.level[i]!;
  switch (city.use[i]) {
    case Use.Homes:
      return holds.homes[level]!;
    case Use.Shops:
      return holds.shops[level]!;
    case Use.Works:
      return holds.works[level]!;
    case Use.Farm:
      return holds.farm[level]!;
    default:
      return 0;
  }
}

/** People walk along streets, and park where their drive ends. Homes and jobs are on the foot layer. */
export function linkFeet(city: City, rules: Rules, links: Links) {
  const { walk, parking } = rules.trips;
  const busy = new Float32Array(SIZE);
  for (let i = 0; i < SIZE; i++)
    if (city.use[i] === Use.Shops || city.use[i] === Use.Works)
      busy[i] = parking[DENSITIES[city.kind[i]! - 1]!];
  const near = spread(busy, parking.reach);
  for (let i = 0; i < SIZE; i++) {
    if (!isStreet(city, i)) continue;
    const search = Math.min(parking.most, near[i]! / parking.crowd);
    links.join(node(Layer.Car, i), node(Layer.Foot, i), Math.round(parking.base + search), true);
    for (const { j, after } of pairs(i)) {
      if (isStreet(city, j)) links.join(node(Layer.Foot, i), node(Layer.Foot, j), walk);
      // Under a highway.
      else if (isRoad(city, j) && after >= 0 && isStreet(city, after))
        links.join(node(Layer.Foot, i), node(Layer.Foot, after), 2 * walk);
    }
  }
  // Nobody walks on a highway, but drivers leave the map on one, to jobs that are on foot like all others.
  for (const { tile } of waysOut(city, rules))
    if (!isStreet(city, tile))
      links.join(node(Layer.Car, tile), node(Layer.Foot, tile), parking.base, true);
}

/** People of a home without a car. Whole people, so that sums don't depend on their order. */
export const withoutCar = (city: City, rules: Rules, i: number, people: number) =>
  Math.round(people * rules.trips.noCar[incomeOf(city, i)]);
function livesAt(city: City, rules: Rules, { streets }: Pick<Layout, "streets">) {
  const all = new Float64Array(SIZE);
  for (const i of streets.lots)
    if (city.use[i] === Use.Homes) all[streets.door[i]!]! += sizeOf(city, rules, i);
  return all;
}
const shoppersOf = (rules: Rules, people: number) => Math.round(people * rules.trips.shoppers);

/** After the map changed: people whose way is gone have to look again, the others keep their jobs. */
export function keepOpenRoutes(city: City, { net, streets }: Layout) {
  for (const trips of [city.work, city.shop])
    for (const [key, trip] of trips) {
      const [home, hasCar] = [key >> 1, key % 2 === 0];
      const door = streets.door[home]!;
      if (door < 0 || city.use[home] !== Use.Homes || !city.level[home]) {
        trips.delete(key);
        continue;
      }
      const start = node(Layer.Foot, door);
      const open = trip.routes.filter(({ path }) => path[0] === start && isOpen(net, path, hasCar));
      if (open.length < trip.routes.length) {
        trip.routes = open;
        trip.left = trip.count - open.reduce((sum, route) => sum + route.count, 0);
      }
      travel(net, trip.routes, 1);
    }
}

/** Homes that just became empty give up their jobs at once. */
export function leaveEmptyHomes(city: City, { net }: Layout) {
  for (const trips of [city.work, city.shop])
    for (const [key, { routes }] of trips) {
      if (city.level[key >> 1]) continue;
      travel(net, routes, -1);
      trips.delete(key);
    }
}

/** What workplaces and Shops can still take. */
interface Room {
  work: Places;
  shop: Places;
}

function jobsByDoor(city: City, rules: Rules, { streets, firms }: Layout) {
  const jobs = new Float64Array(SIZE);
  const counters = new Float64Array(SIZE);
  let [people, shopJobs] = [0, 0];
  for (const i of streets.lots) {
    const size = sizeOf(city, rules, i);
    const door = streets.door[i]!;
    if (city.use[i] === Use.Homes) people += size;
    else jobs[door]! += size;
    if (city.use[i] === Use.Shops && !city.office[i]) {
      counters[door]! += size;
      shopJobs += size;
    }
  }
  const lotJobs = jobs.slice();
  for (const firm of firms) jobs[firm.door]! += firm.jobs;
  return { jobs, lotJobs, counters, people, shopJobs };
}

export function roomOf(city: City, rules: Rules, layout: Layout): Room {
  const { jobs, counters, people, shopJobs } = jobsByDoor(city, rules, layout);
  const { shoppers, shoppersPerJob, spareCounters } = rules.trips;
  const each = shopJobs
    ? Math.max(shoppersPerJob, ((people * shoppers) / shopJobs) * spareCounters)
    : 0;
  const room: Room = { work: new Places(), shop: new Places() };
  for (let i = 0; i < SIZE; i++) {
    if (jobs[i]) room.work.add(node(Layer.Foot, i), jobs[i]!);
    if (counters[i]) room.shop.add(node(Layer.Foot, i), Math.floor(counters[i]! * each));
  }
  for (const { routes } of city.work.values()) room.work.take(routes);
  for (const { routes } of city.shop.values()) room.shop.take(routes);
  return room;
}

/**
 * A turn for homes to find work and Shops: those who must, and some of the others. `onlyChanged` is for between two weeks,
 * and only for homes with other people than those who looked, or whose jobs or Shops are gone.
 */
export function lookForWork(city: City, rules: Rules, layout: Layout, onlyChanged = false) {
  const { net, streets } = layout;
  const { workMinutes, shopMinutes, lookAgain } = rules.trips;
  const room = roomOf(city, rules, layout);

  // Streets where drivers found too few jobs this week. Others there would find none either, so they wait.
  const isUsedUp = new Uint8Array(SIZE);
  const go = (kind: "work" | "shop", home: number, hasCar: boolean, count: number) => {
    const [trips, places] = [city[kind], room[kind]];
    const key = tripKey(home, hasCar);
    const before = trips.get(key)?.routes ?? [];
    travel(net, before, -1);
    places.giveBack(before);
    trips.delete(key);
    if (!count) return;
    const minutes = kind === "work" ? workMinutes : shopMinutes;
    const door = node(Layer.Foot, streets.door[home]!);
    const { routes, left } = seek(net, places, door, count, hasCar, Math.round(minutes * MINUTE));
    travel(net, routes, 1);
    places.take(routes);
    trips.set(key, { count, left, routes });
    if (kind === "work" && hasCar && left) isUsedUp[streets.door[home]!] = 1;
  };

  /** Some of these people go where there is no room for all any more. */
  const isTooMany = (kind: "work" | "shop", home: number) =>
    [true, false].some((hasCar) =>
      city[kind]
        .get(tripKey(home, hasCar))
        ?.routes.some(({ path }) => room[kind].room[path.at(-1)!]! < 0),
    );

  for (const i of streets.lots) {
    if (city.use[i] !== Use.Homes) continue;
    const people = sizeOf(city, rules, i);
    if (!people) continue;
    const onFoot = withoutCar(city, rules, i, people);
    const driving = people - onFoot;
    const [walkToShop, driveToShop] = [
      shoppersOf(rules, onFoot),
      shoppersOf(rules, people) - shoppersOf(rules, onFoot),
    ];
    const was = city.work.get(tripKey(i, true));
    const hasChanged =
      was?.count !== driving ||
      // A home that grew has jobs for its new drivers, but no Shops yet.
      city.shop.get(tripKey(i, true))?.count !== driveToShop;
    const mustLook =
      hasChanged ||
      (!onlyChanged && was!.left > 0 && !isUsedUp[streets.door[i]!]) ||
      isTooMany("work", i) ||
      isTooMany("shop", i);
    if (onlyChanged && !mustLook) continue;
    if (!mustLook && roll(city) >= lookAgain) continue;
    go("work", i, false, onFoot);
    go("shop", i, false, walkToShop);
    go("work", i, true, driving);
    go("shop", i, true, driveToShop);
  }
}

/** Drivers among the people who would move in. The others look for work once they live there. */
function newDrivers(city: City, rules: Rules, home: number, newPeople: number): number {
  const people = sizeOf(city, rules, home);
  const driving = (all: number) => all - withoutCar(city, rules, home, all);
  return driving(people + newPeople) - driving(people);
}

/** Open jobs that the new people of a home can drive to in time, and how many of them it takes for the home to grow. */
export function jobsFor(
  city: City,
  rules: Rules,
  layout: Layout,
  traffic: Traffic,
  home: number,
  newPeople: number,
): { has: number; needs: number; routes: Route[] } {
  const { net, streets } = layout;
  const count = newDrivers(city, rules, home, newPeople);
  const needs = Math.ceil(count * (1 - rules.growth.joblessGrow));
  const street = streets.door[home]!;
  if (!traffic.openJobs[street]) return { has: 0, needs, routes: [] };
  const known = traffic.tooFew.get(street) ?? Infinity;
  if (known < needs) return { has: known, needs, routes: [] };
  const limit = Math.round(rules.trips.workMinutes * MINUTE);
  const door = node(Layer.Foot, street);
  const { routes, left } = seek(net, traffic.openPlaces, door, count, true, limit);
  if (left) traffic.tooFew.set(street, count - left);
  return { has: count - left, needs, routes };
}

/** The new people of a home take their jobs at once. False, and nothing happens, if there are too few in reach. */
export function hire(
  city: City,
  rules: Rules,
  layout: Layout,
  traffic: Traffic,
  home: number,
  newPeople: number,
): boolean {
  const { has, needs, routes } = jobsFor(city, rules, layout, traffic, home, newPeople);
  if (has < needs) return false;
  const count = newDrivers(city, rules, home, newPeople);
  travel(layout.net, routes, 1);
  traffic.openPlaces.take(routes);
  const key = tripKey(home, true);
  const trip = city.work.get(key) ?? { count: 0, left: 0, routes: [] };
  trip.count += count;
  trip.left += count - has;
  trip.routes.push(...routes);
  city.work.set(key, trip);
  return true;
}

type Kind = "work" | "shop";

/**
 * People who would come to the first Shop or workplace on a street, as far as `enough`: those who found nothing, those
 * who now take longer, and those who would move in for a job. Without this, such a lot opens, stays empty and closes, again and again.
 */
export function wouldCome(
  city: City,
  rules: Rules,
  { net, streets }: Layout,
  traffic: Traffic,
  kind: Kind,
  street: number,
  enough: number,
  /** By node: people who would move in if there were a job for them. */
  waiting: () => Map<number, number>,
): number {
  const { wanting, comers } = traffic;
  const known = comers[kind].get(street);
  if (known !== undefined) return known;
  const trips = (wanting[kind] ??= tripsByStreet(city, streets, kind));
  // Only the first Shops of a city trust in people to come. Later ones would take the jobs, and wait for shoppers in vain.
  const part = kind === "work" ? 1 : traffic.shopJobs ? 0 : rules.trips.shoppers;
  const minutes = kind === "work" ? rules.trips.workMinutes : rules.trips.shopMinutes;
  const door = node(Layer.Foot, street);
  let count = 0;
  for (const hasCar of [true, false])
    count += comersTo(net, door, hasCar, minutes * MINUTE, enough - count, (at, time) => {
      let sum = hasCar && part ? (waiting().get(at) ?? 0) * part : 0;
      for (const { left, routes } of trips.get(tripKey(at, hasCar)) ?? []) {
        sum += left;
        for (const route of routes) if (route.time > time + MINUTE) sum += route.count;
      }
      return sum;
    });
  comers[kind].set(street, count);
  return count;
}

/** Shoppers who live in reach of a street, for each Shops job in reach, with `more` jobs added. */
export function marketAt(
  rules: Rules,
  { net }: Layout,
  traffic: Traffic,
  street: number,
  more: number,
): number {
  let known = traffic.markets.get(street);
  if (!known) {
    const [door, limit] = [node(Layer.Foot, street), Math.round(rules.trips.shopMinutes * MINUTE)];
    known = { people: 0, jobs: 0 };
    const found = known;
    comersTo(net, door, true, limit, Infinity, (at) => {
      if (at < SIZE) {
        found.people += traffic.livesAt[at]!;
        found.jobs += traffic.countersAt[at]!;
      }
      return 0;
    });
    traffic.markets.set(street, known);
  }
  const jobs = known.jobs + more;
  return jobs ? (known.people * rules.trips.shoppers) / jobs : 0;
}

/** By the `tripKey` of the node where they start. */
function tripsByStreet(city: City, streets: Layout["streets"], kind: Kind) {
  const all = new Map<number, Trip[]>();
  for (const [key, trip] of city[kind]) {
    const hasCar = key % 2 === 0;
    const at = tripKey(node(Layer.Foot, streets.door[key >> 1]!), hasCar);
    const trips = all.get(at);
    if (trips) trips.push(trip);
    else all.set(at, [trip]);
  }
  return all;
}

/** What `wouldCome` found so far. A week starts without it, so that what happens never depends on who asked before. */
export function forgetComers(traffic: Traffic) {
  traffic.wanting = {};
  traffic.waiting = undefined;
  traffic.comers = { work: new Map(), shop: new Map() };
}

export interface Traffic {
  people: number;
  /** Jobs on the map and beyond it. */
  jobs: number;
  shopJobs: number;
  /** By home: average minutes to work, and the parts of its people without a job or without Shops in reach. */
  minutes: Float32Array;
  jobless: Float32Array;
  shopless: Float32Array;
  /** By street: the part of the jobs at it that is taken, and shoppers for each Shops job. */
  staffed: Float64Array;
  /** By street: 1 where a driver can reach a job that is still open. */
  openJobs: Uint8Array;
  openPlaces: Places;
  openShops: Places;
  /** By street, where a search found fewer jobs than it wanted: how many. Jobs only get fewer while homes grow, so nobody looks again. */
  tooFew: Map<number, number>;
  /** For `wouldCome`: the trips from each street, who waits for a job, and what it found. All are filled when somebody asks. */
  wanting: Partial<Record<Kind, Map<number, Trip[]>>>;
  waiting?: Map<number, number>;
  comers: Record<Kind, Map<number, number>>;
  /** By street: all jobs, those in Shops, Works and farms, and those in Shops. */
  jobsAt: Float64Array;
  lotJobsAt: Float64Array;
  countersAt: Float64Array;
  livesAt: Float64Array;
  markets: Map<number, { people: number; jobs: number }>;
  shoppers: Float64Array;
  /** People a day by the way they go to work. Someone can use more than one. */
  riders: { train: number; bus: number; ferry: number };
  /** Everyone who pays a fare, to work and to Shops, and by the node of the stop where they get on first. */
  fares: number;
  boarded: Map<number, number>;
  /** `shoppers` of them go shopping, and `shopless` of those find no Shop. */
  withoutCar: { people: number; jobless: number; shoppers: number; shopless: number };
  joblessPeople: number;
  shoplessPeople: number;
}

const uses = (path: number[], ride: Ride) => path.some((at) => rideAt(at) === ride);

export function countTrips(city: City, rules: Rules, layout: Layout): Traffic {
  const { streets } = layout;
  const { jobs, lotJobs, counters, people, shopJobs } = jobsByDoor(city, rules, layout);
  const { work: openPlaces, shop: openShops } = roomOf(city, rules, layout);
  const traffic: Traffic = {
    people,
    jobs: jobs.reduce((sum, n) => sum + n, 0),
    shopJobs,
    minutes: new Float32Array(SIZE),
    jobless: new Float32Array(SIZE),
    shopless: new Float32Array(SIZE),
    staffed: new Float64Array(SIZE),
    openJobs: withinReach(
      layout.net,
      openPlaces,
      Math.round(rules.trips.workMinutes * MINUTE),
    ).slice(node(Layer.Foot, 0), node(Layer.Foot, SIZE)),
    openPlaces,
    openShops,
    tooFew: new Map(),
    wanting: {},
    comers: { work: new Map(), shop: new Map() },
    jobsAt: jobs,
    lotJobsAt: lotJobs,
    countersAt: counters,
    livesAt: livesAt(city, rules, layout),
    markets: new Map(),
    shoppers: new Float64Array(SIZE),
    riders: { train: 0, bus: 0, ferry: 0 },
    fares: 0,
    boarded: new Map(),
    withoutCar: { people: 0, jobless: 0, shoppers: 0, shopless: 0 },
    joblessPeople: 0,
    shoplessPeople: 0,
  };
  const { riders, boarded } = traffic;
  // One fare for the whole trip, also for those who change.
  const payFare = (count: number, path: number[]) => {
    const stop = path.find(rideAt);
    if (stop === undefined) return;
    traffic.fares += count;
    boarded.set(stop, (boarded.get(stop) ?? 0) + count);
  };
  for (const i of streets.lots) {
    if (city.use[i] !== Use.Homes || !city.level[i]) continue;
    const living = sizeOf(city, rules, i);
    let [working, time, buying, jobless] = [0, 0, 0, 0];
    for (const hasCar of [true, false]) {
      const key = tripKey(i, hasCar);
      const work = city.work.get(key);
      const shop = city.shop.get(key);
      if (!hasCar && work) {
        traffic.withoutCar.people += work.count;
        traffic.withoutCar.jobless += work.left;
      }
      if (!hasCar && shop) {
        traffic.withoutCar.shoppers += shop.count;
        traffic.withoutCar.shopless += shop.left;
      }
      jobless += work?.left ?? 0;
      for (const { count, path, time: long } of work?.routes ?? []) {
        working += count;
        time += count * long;
        traffic.staffed[tileOf(path.at(-1)!)]! += count;
        const train = uses(path, "metro");
        const [bus, ferry] = [uses(path, "bus"), uses(path, "ferry")];
        if (train) riders.train += count;
        if (bus) riders.bus += count;
        if (ferry) riders.ferry += count;
        payFare(count, path);
      }
      for (const { count, path } of shop?.routes ?? []) {
        buying += count;
        traffic.shoppers[tileOf(path.at(-1)!)]! += count;
        payFare(count, path);
      }
    }
    const wantToBuy = shoppersOf(rules, living);
    traffic.joblessPeople += jobless;
    traffic.shoplessPeople += wantToBuy - buying;
    traffic.minutes[i] = working ? time / working / MINUTE : rules.trips.workMinutes;
    traffic.jobless[i] = jobless / living;
    traffic.shopless[i] = wantToBuy ? 1 - buying / wantToBuy : 0;
  }
  for (let i = 0; i < SIZE; i++) {
    if (jobs[i]) traffic.staffed[i]! /= jobs[i]!;
    if (counters[i]) traffic.shoppers[i]! /= counters[i]!;
  }
  return traffic;
}

/** Why drivers find no work: no job is open, no way leads to one, or what makes the way too long. */
export const WORK_PROBLEMS = ["noJobs", "noWay", "tooFar", "bridgeFull", "streetsFull"] as const;
export type WorkProblem = (typeof WORK_PROBLEMS)[number];
interface Reach {
  byBridge: Uint8Array;
  empty: Uint8Array;
  ever: Uint8Array;
}
// Three searches of the whole map, so they are made only when somebody asks, and kept as long as the traffic.
const reaches = new WeakMap<Traffic, Reach>();
function reachOf(city: City, rules: Rules, { net }: Layout, traffic: Traffic): Reach {
  let reach = reaches.get(traffic);
  if (reach) return reach;
  const limit = Math.round(rules.trips.workMinutes * MINUTE);
  const look = (now: Uint16Array, most: number) =>
    withinReach({ ...net, now }, traffic.openPlaces, most);
  const onBridge = (at: number) => isWater(city, tileOf(at)) && isRoad(city, tileOf(at));
  reach = {
    // As if nobody else were on the bridges, or on any road.
    byBridge: look(
      net.now.map((time, at) => (onBridge(at) ? net.time[at]! : time)),
      limit,
    ),
    empty: look(net.time, limit),
    ever: look(net.time, FAR - 1),
  };
  reaches.set(traffic, reach);
  return reach;
}

/** What keeps drivers of a street from the jobs that are open, or null if they can get to one. */
export function workProblemOf(
  city: City,
  rules: Rules,
  layout: Layout,
  traffic: Traffic,
  street: number,
): WorkProblem | null {
  if (traffic.openPlaces.open <= 0) return "noJobs";
  if (traffic.openJobs[street]) return null;
  const { byBridge, empty, ever } = reachOf(city, rules, layout, traffic);
  const door = node(Layer.Foot, street);
  if (byBridge[door]) return "bridgeFull";
  if (empty[door]) return "streetsFull";
  return ever[door] ? "tooFar" : "noWay";
}
