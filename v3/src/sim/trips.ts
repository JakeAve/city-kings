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
  type Found,
  isOpen,
  Layer,
  layerOf,
  type Links,
  MINUTE,
  node,
  Places,
  rideAt,
  seek,
  tileOf,
  timeOf,
  travel,
  travelTime,
  withinReach,
  withTimes,
} from "./network";
import { isRoad, isStreet, pairs, waysOut } from "./roads";
import type { Layout } from "./world";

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
  const { parking } = rules.trips;
  const walk = travelTime(rules, rules.trips.walk);
  const busy = new Float32Array(SIZE);
  for (let i = 0; i < SIZE; i++)
    if (city.use[i] === Use.Shops || city.use[i] === Use.Works)
      busy[i] = parking[DENSITIES[city.kind[i]! - 1]!];
  const near = spread(busy, parking.reach);
  for (let i = 0; i < SIZE; i++) {
    if (!isStreet(city, i)) continue;
    const search = Math.min(parking.most, near[i]! / parking.crowd);
    links.join(node(Layer.Car, i), node(Layer.Foot, i), timeOf(parking.base + search), true);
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
      links.join(node(Layer.Car, tile), node(Layer.Foot, tile), timeOf(parking.base), true);
}

/** People of a home without a car. Whole people, so that sums don't depend on their order. */
export const withoutCar = (city: City, rules: Rules, i: number, people: number) =>
  Math.round(people * rules.trips.noCar[incomeOf(city, i)]);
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
  const homes = new Float64Array(SIZE);
  let [people, shopJobs] = [0, 0];
  for (const i of streets.lots) {
    const size = sizeOf(city, rules, i);
    const door = streets.door[i]!;
    if (city.use[i] === Use.Homes) {
      people += size;
      homes[door]! += size;
    } else jobs[door]! += size;
    if (city.use[i] === Use.Shops && !city.office[i]) {
      counters[door]! += size;
      shopJobs += size;
    }
  }
  const lotJobs = jobs.slice();
  for (const firm of firms) jobs[firm.door]! += firm.jobs;
  return { jobs, lotJobs, counters, homes, people, shopJobs };
}

export function roomOf(city: City, rules: Rules, layout: Layout): Room {
  const { jobs, counters, people, shopJobs } = jobsByDoor(city, rules, layout);
  const { shoppers, shoppersPerJob, spareCounters } = rules.trips;
  const each = shopJobs
    ? Math.max(shoppersPerJob, ((people * shoppers) / shopJobs) * spareCounters)
    : 0;
  const room: Room = { work: new Places(layout.net), shop: new Places(layout.net) };
  for (let i = 0; i < SIZE; i++) {
    if (jobs[i]) room.work.add(node(Layer.Foot, i), jobs[i]!);
    if (counters[i]) room.shop.add(node(Layer.Foot, i), Math.floor(counters[i]! * each));
  }
  for (const { routes } of city.work.values()) room.work.take(routes);
  for (const { routes } of city.shop.values()) room.shop.take(routes);
  return room;
}

/** Gives the homes of one door what they found together. Each home has its part of the routes in order, the nearest first. */
function dealOut({ routes }: Found, counts: number[]): Trip[] {
  let [next, taken] = [0, 0];
  return counts.map((count) => {
    const trip: Trip = { count, left: count, routes: [] };
    while (trip.left && next < routes.length) {
      const route = routes[next]!;
      const going = Math.min(trip.left, route.count - taken);
      // The way itself is never changed, so all of them may share it.
      trip.routes.push({ ...route, count: going });
      trip.left -= going;
      taken += going;
      if (taken === route.count) [next, taken] = [next + 1, 0];
    }
    return trip;
  });
}

/**
 * A turn for homes to find work and Shops: those who must, and some of the others. `onlyChanged` is for between two weeks,
 * and only for homes with other people than those who looked, or whose jobs or Shops are gone. The homes at one door start
 * at the same place, so one search finds what all of them need, and work and Shops with it.
 */
export function lookForWork(city: City, rules: Rules, layout: Layout, onlyChanged = false) {
  const { net, streets } = layout;
  const { workMinutes, shopMinutes, lookAgain } = rules.trips;
  const room = roomOf(city, rules, layout);
  const limits = {
    work: Math.round(workMinutes * MINUTE),
    shop: Math.round(shopMinutes * MINUTE),
  };
  const KINDS = ["work", "shop"] as const;

  /** By node: 1 where drivers reach a place that is open. One look for all of them, because searches for nothing take longest. */
  const isAnyOpen = {
    work: withinReach(net, room.work, limits.work),
    shop: withinReach(net, room.shop, limits.shop),
  };

  /** Some of these people go where there is no room for all any more. */
  const isTooMany = (home: number) =>
    KINDS.some((kind) =>
      [true, false].some((hasCar) =>
        city[kind]
          .get(tripKey(home, hasCar))
          ?.routes.some(({ path }) => room[kind].at(path.at(-1)!) < 0),
      ),
    );
  /** How many people of a home make each trip. */
  const goersOf = (home: number, people: number) => {
    const onFoot = withoutCar(city, rules, home, people);
    const [buyers, walkers] = [shoppersOf(rules, people), shoppersOf(rules, onFoot)];
    return {
      home,
      work: { car: people - onFoot, foot: onFoot },
      shop: { car: buyers - walkers, foot: walkers },
    };
  };

  for (const { door, lots } of streets.homes) {
    const isTheirTurn = !onlyChanged && roll(city) < lookAgain;
    const looking: ReturnType<typeof goersOf>[] = [];
    for (const home of lots) {
      const people = sizeOf(city, rules, home);
      if (!people) continue;
      const goers = goersOf(home, people);
      const was = city.work.get(tripKey(home, true));
      const mustLook =
        was?.count !== goers.work.car ||
        // A home that grew has jobs for its new drivers, but no Shops yet.
        city.shop.get(tripKey(home, true))?.count !== goers.shop.car ||
        (!onlyChanged && was.left > 0 && isAnyOpen.work[node(Layer.Foot, door)]) ||
        isTooMany(home);
      if (mustLook || isTheirTurn) looking.push(goers);
    }
    if (!looking.length) continue;
    /** Places that the drivers give up now, so they can find that many again. */
    const had = { work: 0, shop: 0 };
    for (const { home } of looking)
      for (const kind of KINDS)
        for (const hasCar of [false, true]) {
          const key = tripKey(home, hasCar);
          const before = city[kind].get(key)?.routes ?? [];
          if (hasCar) for (const { count } of before) had[kind] += count;
          travel(net, before, -1);
          room[kind].giveBack(before);
          city[kind].delete(key);
        }
    for (const hasCar of [false, true]) {
      const counts = KINDS.map((kind) =>
        looking.map((each) => each[kind][hasCar ? "car" : "foot"]),
      );
      const at = node(Layer.Foot, door);
      const wants = KINDS.map((kind, n) => {
        const all = counts[n]!.reduce((sum, count) => sum + count, 0);
        // People on foot look first, and can always take what the drivers of their own street gave up.
        const count = !hasCar || isAnyOpen[kind][at] ? all : Math.min(all, had[kind]);
        return { places: room[kind], count, limit: limits[kind] };
      });
      const found = seek(net, at, hasCar, wants);
      KINDS.forEach((kind, n) => {
        travel(net, found[n]!.routes, 1);
        room[kind].take(found[n]!.routes);
        dealOut(found[n]!, counts[n]!).forEach((trip, of) => {
          if (trip.count) city[kind].set(tripKey(looking[of]!.home, hasCar), trip);
        });
      });
    }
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
  const { routes, left } = seek(net, door, true, [
    { places: traffic.openPlaces, count, limit },
  ])[0]!;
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
  if (has < needs) {
    // Streets this near reach about the same jobs, so for this week one has asked for all of them.
    const street = layout.streets.door[home]!;
    const near = Math.round(rules.trips.sameJobs * MINUTE);
    comersTo(layout.net, node(Layer.Car, street), true, near, Infinity, (at) => {
      const { tooFew } = traffic;
      if (layerOf(at) === Layer.Car) tooFew.set(at, Math.min(has, tooFew.get(at) ?? Infinity));
      return 0;
    });
    return false;
  }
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

/**
 * People who would come to work at the first Shop or workplace on a street, as far as `enough`: those without a job, those
 * who now take longer, and those who would move in for a job. Without this, such a lot opens, stays empty and closes, again and again.
 */
export function wouldCome(
  city: City,
  rules: Rules,
  { net, streets }: Layout,
  traffic: Traffic,
  street: number,
  enough: number,
  /** By node: people who would move in if there were a job for them. */
  waiting: () => Map<number, number>,
): number {
  const known = traffic.comers.get(street);
  if (known !== undefined) return known;
  const trips = (traffic.wanting ??= tripsByStreet(city, streets));
  const door = node(Layer.Foot, street);
  // Before the search, because it searches too.
  const movers = waiting();
  let count = 0;
  for (const hasCar of [true, false])
    count += comersTo(
      net,
      door,
      hasCar,
      rules.trips.workMinutes * MINUTE,
      enough - count,
      (at, time) => {
        let sum = hasCar ? (movers.get(at) ?? 0) : 0;
        for (const { left, routes } of trips.get(tripKey(at, hasCar)) ?? []) {
          sum += left;
          for (const route of routes) if (route.time > time + MINUTE) sum += route.count;
        }
        return sum;
      },
    );
  traffic.comers.set(street, count);
  return count;
}

/**
 * Shoppers who live in reach of a street by car, for each Shops job in reach, with `more` jobs added. It also counts those
 * who shop elsewhere now. The first Shops of a city count on people who would move in for a job too, or both would wait for
 * each other.
 */
export function shoppersNear(
  rules: Rules,
  { net }: Layout,
  traffic: Traffic,
  street: number,
  more: number,
  /** By node: people who would move in if there were a job for them. */
  waiting?: () => Map<number, number>,
): number {
  let near = traffic.near.get(street);
  if (!near) {
    let [people, jobs] = [0, 0];
    const later = traffic.shopJobs ? undefined : waiting?.();
    const [door, limit] = [node(Layer.Foot, street), Math.round(rules.trips.shopMinutes * MINUTE)];
    comersTo(net, door, true, limit, Infinity, (at) => {
      if (layerOf(at) !== Layer.Foot) return 0;
      people += traffic.livesAt[tileOf(at)]! + (later?.get(at) ?? 0);
      jobs += traffic.countersAt[tileOf(at)]!;
      return 0;
    });
    near = { shoppers: people * rules.trips.shoppers, jobs };
    traffic.near.set(street, near);
  }
  const jobs = near.jobs + more;
  return jobs ? near.shoppers / jobs : 0;
}

/** By the `tripKey` of the node where they start. */
function tripsByStreet(city: City, streets: Layout["streets"]) {
  const all = new Map<number, Trip[]>();
  for (const [key, trip] of city.work) {
    const hasCar = key % 2 === 0;
    const at = tripKey(node(Layer.Foot, streets.door[key >> 1]!), hasCar);
    const trips = all.get(at);
    if (trips) trips.push(trip);
    else all.set(at, [trip]);
  }
  return all;
}

/** What `wouldCome` and `shoppersNear` found so far. A week starts without it, so that what happens never depends on who asked before. */
export function forgetComers(traffic: Traffic) {
  traffic.wanting = undefined;
  traffic.waiting = undefined;
  traffic.comers = new Map();
  traffic.near = new Map();
  traffic.tooFew = new Map();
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
  /** By street, where a search found fewer jobs than it wanted: how many. Jobs only get fewer while homes grow, so nobody looks again, and in `hire` the streets near it don't either. */
  tooFew: Map<number, number>;
  /** For `wouldCome`: the trips from each street, who waits for a job, and what it found. All are filled when somebody asks. */
  wanting?: Map<number, Trip[]>;
  waiting?: Map<number, number>;
  comers: Map<number, number>;
  /** For `shoppersNear`: the shoppers and Shops jobs in reach of a street. */
  near: Map<number, { shoppers: number; jobs: number }>;
  /** By street: all jobs, those in Shops, Works and farms, and those in Shops. */
  jobsAt: Float64Array;
  lotJobsAt: Float64Array;
  countersAt: Float64Array;
  /** By street: people who live at it. */
  livesAt: Float64Array;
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

export function countTrips(city: City, rules: Rules, layout: Layout): Traffic {
  const { streets } = layout;
  const { jobs, lotJobs, counters, homes, people, shopJobs } = jobsByDoor(city, rules, layout);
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
    comers: new Map(),
    near: new Map(),
    jobsAt: jobs,
    lotJobsAt: lotJobs,
    countersAt: counters,
    livesAt: homes,
    shoppers: new Float64Array(SIZE),
    riders: { train: 0, bus: 0, ferry: 0 },
    fares: 0,
    boarded: new Map(),
    withoutCar: { people: 0, jobless: 0, shoppers: 0, shopless: 0 },
    joblessPeople: 0,
    shoplessPeople: 0,
  };
  const { riders, boarded } = traffic;
  const [firstRide, firstFoot] = [node(Layer.TrainAcross, 0), node(Layer.Foot, 0)];
  /** One fare for the whole trip, also for those who change. Gives what they ride. */
  const ride = (count: number, path: number[]) => {
    const used = { metro: false, bus: false, ferry: false };
    let stop = -1;
    for (const at of path) {
      // Most of a way is by car or on foot, and there are millions of these.
      if (at < firstRide || (at >= firstFoot && at < firstFoot + SIZE)) continue;
      if (stop < 0) stop = at;
      used[rideAt(at)!] = true;
    }
    if (stop < 0) return used;
    traffic.fares += count;
    boarded.set(stop, (boarded.get(stop) ?? 0) + count);
    return used;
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
        const { metro, bus, ferry } = ride(count, path);
        if (metro) riders.train += count;
        if (bus) riders.bus += count;
        if (ferry) riders.ferry += count;
      }
      for (const { count, path } of shop?.routes ?? []) {
        buying += count;
        traffic.shoppers[tileOf(path.at(-1)!)]! += count;
        ride(count, path);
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
    withinReach(withTimes(net, now), traffic.openPlaces, most);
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
