import type { Rules } from "../balance";
import { type City, DENSITIES, incomeOf, roll, SIZE, type Trip, tripKey, Use } from "./city";
import { spread } from "./fields";
import { isOpen, Layer, layerOf, type Links, node, seek, tileOf, travel } from "./network";
import { isStreet, pairs } from "./roads";
import type { Layout } from "./world";

const MINUTE = 3;

/** People who live on a lot, or jobs on it. */
export function sizeOf(city: City, rules: Rules, i: number): number {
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
    for (const { j } of pairs(i))
      if (isStreet(city, j)) links.join(node(Layer.Foot, i), node(Layer.Foot, j), walk);
  }
}

/** People of a home without a car. Whole people, so that sums don't depend on their order. */
const withoutCar = (city: City, rules: Rules, i: number, people: number) =>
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

/** What workplaces and Shops at each street can take, less who is already going there. By node. */
interface Places {
  work: Float64Array;
  shop: Float64Array;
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
    if (city.use[i] === Use.Shops) {
      counters[door]! += size;
      shopJobs += size;
    }
  }
  for (const firm of firms) jobs[firm.door]! += firm.jobs;
  return { jobs, counters, people, shopJobs };
}

function placesOf(city: City, rules: Rules, layout: Layout): Places {
  const { jobs, counters, people, shopJobs } = jobsByDoor(city, rules, layout);
  const { shoppers, shoppersPerJob, spareCounters } = rules.trips;
  const each = shopJobs
    ? Math.max(shoppersPerJob, ((people * shoppers) / shopJobs) * spareCounters)
    : 0;
  const places: Places = {
    work: new Float64Array(layout.net.now.length),
    shop: new Float64Array(layout.net.now.length),
  };
  for (let i = 0; i < SIZE; i++) {
    places.work[node(Layer.Foot, i)] = jobs[i]!;
    places.shop[node(Layer.Foot, i)] = Math.floor(counters[i]! * each);
  }
  for (const [trips, room] of [
    [city.work, places.work],
    [city.shop, places.shop],
  ] as const)
    for (const { routes } of trips.values())
      for (const { path, count } of routes) room[path.at(-1)!]! -= count;
  return places;
}

/** A turn for homes to find work and Shops: those who must, and some of the others. Gives what room is left. */
export function lookForWork(city: City, rules: Rules, layout: Layout): Places {
  const { net, streets } = layout;
  const { workMinutes, shopMinutes, lookAgain } = rules.trips;
  const places = placesOf(city, rules, layout);

  const leave = (trips: Map<number, Trip>, room: Float64Array, key: number) => {
    const { routes } = trips.get(key) ?? { routes: [] };
    travel(net, routes, -1);
    for (const { path, count } of routes) room[path.at(-1)!]! += count;
    trips.delete(key);
  };
  const go = (kind: "work" | "shop", home: number, hasCar: boolean, count: number) => {
    const [trips, room] = [city[kind], places[kind]];
    const key = tripKey(home, hasCar);
    leave(trips, room, key);
    if (!count) return;
    const minutes = kind === "work" ? workMinutes : shopMinutes;
    const door = node(Layer.Foot, streets.door[home]!);
    const { routes, left } = seek(net, room, door, count, hasCar, minutes * MINUTE);
    travel(net, routes, 1);
    for (const { path, count: people } of routes) room[path.at(-1)!]! -= people;
    trips.set(key, { count, left, routes });
  };

  for (const i of streets.lots) {
    if (city.use[i] !== Use.Homes) continue;
    const people = sizeOf(city, rules, i);
    if (!people) continue;
    const onFoot = withoutCar(city, rules, i, people);
    const driving = people - onFoot;
    const was = city.work.get(tripKey(i, true));
    const mustLook =
      !was ||
      was.left > 0 ||
      was.count !== driving ||
      was.routes.some(({ path }) => places.work[path.at(-1)!]! < 0);
    if (!mustLook && roll(city) >= lookAgain) continue;
    go("work", i, false, onFoot);
    go("shop", i, false, shoppersOf(rules, onFoot));
    go("work", i, true, driving);
    go("shop", i, true, shoppersOf(rules, people) - shoppersOf(rules, onFoot));
  }
  return places;
}

/** Lets homes grow only when their new people find jobs, which they take at once. For one week. */
export function hiring(city: City, rules: Rules, { net, streets }: Layout, places: Places) {
  // Jobs only get fewer within a week, so where too few were found nobody has to look again.
  const found = new Map<number, number>();
  return (home: number, newPeople: number): boolean => {
    const people = sizeOf(city, rules, home);
    const driving = (all: number) => all - withoutCar(city, rules, home, all);
    const count = driving(people + newPeople) - driving(people);
    const most = count * rules.growth.joblessGrow;
    const door = node(Layer.Foot, streets.door[home]!);
    if (count - (found.get(door) ?? count) > most) return false;
    const limit = rules.trips.workMinutes * MINUTE;
    const { routes, left } = seek(net, places.work, door, count, true, limit);
    if (left > most) {
      found.set(door, count - left);
      return false;
    }
    travel(net, routes, 1);
    for (const { path, count: hired } of routes) places.work[path.at(-1)!]! -= hired;
    const key = tripKey(home, true);
    const trip = city.work.get(key) ?? { count: 0, left: 0, routes: [] };
    trip.count += count;
    trip.left += left;
    trip.routes.push(...routes);
    city.work.set(key, trip);
    return true;
  };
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
  shoppers: Float64Array;
  /** People a day by the way they go to work. Someone can use more than one. */
  riders: { train: number; bus: number; ferry: number };
  /** Everyone who pays a fare, to work and to Shops. */
  fares: number;
  withoutCar: { people: number; jobless: number };
  joblessPeople: number;
  shoplessPeople: number;
}

const uses = (path: number[], ...layers: Layer[]) =>
  path.some((at) => layers.includes(layerOf(at)));

export function countTrips(city: City, rules: Rules, layout: Layout): Traffic {
  const { streets } = layout;
  const { jobs, counters, people, shopJobs } = jobsByDoor(city, rules, layout);
  const traffic: Traffic = {
    people,
    jobs: jobs.reduce((sum, n) => sum + n, 0),
    shopJobs,
    minutes: new Float32Array(SIZE),
    jobless: new Float32Array(SIZE),
    shopless: new Float32Array(SIZE),
    staffed: new Float64Array(SIZE),
    shoppers: new Float64Array(SIZE),
    riders: { train: 0, bus: 0, ferry: 0 },
    fares: 0,
    withoutCar: { people: 0, jobless: 0 },
    joblessPeople: 0,
    shoplessPeople: 0,
  };
  const { riders } = traffic;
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
      jobless += work?.left ?? 0;
      for (const { count, path, time: long } of work?.routes ?? []) {
        working += count;
        time += count * long;
        traffic.staffed[tileOf(path.at(-1)!)]! += count;
        const train = uses(path, Layer.TrainAcross, Layer.TrainDown);
        const [bus, ferry] = [uses(path, Layer.Bus), uses(path, Layer.Ferry)];
        if (train) riders.train += count;
        if (bus) riders.bus += count;
        if (ferry) riders.ferry += count;
        if (train || bus || ferry) traffic.fares += count;
      }
      for (const { count, path } of shop?.routes ?? []) {
        buying += count;
        traffic.shoppers[tileOf(path.at(-1)!)]! += count;
        if (uses(path, Layer.TrainAcross, Layer.TrainDown, Layer.Bus, Layer.Ferry))
          traffic.fares += count;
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
