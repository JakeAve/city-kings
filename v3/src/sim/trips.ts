import type { Rules } from "../balance";
import { around, type City, DENSITIES, incomeOf, isWater, SIZE, Use, WIDTH, xOf } from "./city";
import { spread } from "./fields";
import {
  GOERS,
  type Goers,
  type Look,
  noGoers,
  OF_HOMES,
  ON_THE_WAY,
  stream,
  timesTo,
} from "./flow";
import {
  FAR,
  footOf,
  Layer,
  layerOf,
  type Links,
  MINUTE,
  type Network,
  node,
  rideAt,
  slowDown,
  tileOf,
  timeOf,
  travelTime,
} from "./network";
import { isRoad, isStreet, pairs, waysOut } from "./roads";
import { byStretch, waysOf } from "./stretches";
import type { Due } from "./turns";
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

export const KINDS = ["work", "shop"] as const;
export type Kind = (typeof KINDS)[number];
/** Who goes to work and to Shops. The places in it are those of a network with these nodes. */
export interface Trips extends Record<Kind, Goers> {
  nodes: Int32Array;
  /** What the network was like: see `Network.mark`. */
  mark: number;
  /** From 1 after the network changed down to 0, while more people than usual try other ways. */
  news: number;
}
export const noTrips = (nodes = new Int32Array(0), mark = 0, news = 0): Trips => ({
  nodes,
  mark,
  news,
  work: noGoers(nodes.length),
  shop: noGoers(nodes.length),
});
export const limitOf = ({ trips }: Rules, kind: Kind) =>
  Math.round((kind === "work" ? trips.workMinutes : trips.shopMinutes) * MINUTE);
/** People pass by a place with less than this part of its room left, or all who give theirs up would go to the nearest. */
export const fullOf = ({ trips }: Rules, lookAgain: number) => Math.min(1, trips.full * lookAgain);
/** Fewer people than this are only what rounding leaves. */
const NOBODY = 0.01;
const sum = (all: Float32Array) => {
  let total = 0;
  for (let i = 0; i < all.length; i++) total += all[i]!;
  return total;
};
const lessThan0 = (n: number) => (n > 0 ? n : 0);

/** Who lives and works where, by the place of their street on foot. It follows from the buildings alone. */
export interface Crowd {
  people: number;
  /** Jobs on the map and beyond it, and those in Shops. */
  jobs: number;
  shopJobs: number;
  /** Everybody who lives there. This part of them goes shopping. */
  onFoot: Float32Array;
  byCar: Float32Array;
  goes: Record<Kind, number>;
  /** People each street has work for, and how many can shop there. */
  size: Record<Kind, Float32Array>;
  /** Jobs in Shops, Works and farms, and those in Shops. */
  lotJobs: Float32Array;
  counters: Float32Array;
}
export function crowdOf(city: City, rules: Rules, { net, streets, firms }: Layout): Crowd {
  const places = () => new Float32Array(net.nodeAt.length);
  const [onFoot, byCar, lotJobs, counters] = [places(), places(), places(), places()];
  let [people, jobs, shopJobs] = [0, 0, 0];
  for (let k = 0; k < streets.inRows.length; k++) {
    const i = streets.inRows[k]!;
    const size = sizeOf(city, rules, i);
    if (!size) continue;
    const at = footOf(net, streets.door[i]!);
    if (city.use[i] === Use.Homes) {
      const walking = withoutCar(city, rules, i, size);
      people += size;
      onFoot[at]! += walking;
      byCar[at]! += size - walking;
      continue;
    }
    jobs += size;
    lotJobs[at]! += size;
    if (city.use[i] !== Use.Shops || city.office[i]) continue;
    counters[at]! += size;
    shopJobs += size;
  }
  const work = lotJobs.slice();
  for (const firm of firms) {
    work[footOf(net, firm.door)]! += firm.jobs;
    jobs += firm.jobs;
  }
  const { shoppers, shoppersPerJob, spareCounters } = rules.trips;
  const each = shopJobs
    ? Math.max(shoppersPerJob, ((people * shoppers) / shopJobs) * spareCounters)
    : 0;
  const shop = counters.map((n) => Math.floor(n * each));
  const goes = { work: 1, shop: shoppers };
  return { people, jobs, shopJobs, onFoot, byCar, goes, size: { work, shop }, lotJobs, counters };
}

/** The traffic of everybody together, and how much it slows each road, bus and ferry. */
export function setLoads(net: Network, { work, shop }: Trips) {
  for (let n = 0; n < net.load.length; n++) net.load[n] = work.load[n]! + shop.load[n]!;
  slowDown(net);
}

/** Everything about these people gets smaller by the same part, so all sums stay right. */
function shrink(goers: Goers, by: number, names: readonly (keyof Goers)[] = GOERS) {
  for (const name of names) {
    const all = goers[name];
    for (let n = 0; n < all.length; n++) all[n]! *= by;
  }
}

/** Nobody knows where one person goes. So who gives up a place that is gone lives in the streets nearest to it, and the other way round. */
function release(
  net: Network,
  rules: Rules,
  kind: Kind,
  goers: Goers,
  whose: "homes" | "places",
  from: Float32Array,
  /** Of the whole city. */
  people: number,
) {
  const { onFoot, byCar, taken } = goers;
  const has = whose === "homes" ? onFoot.map((n, at) => n + byCar[at]!) : taken.slice();
  const midway = from.slice();
  const none = new Float32Array(from.length);
  const full = fullOf(rules, rules.trips.lookAgain);
  // First a part of each street, or the nearest one would lose everything.
  for (const share of [rules.trips.losesFirst, 1]) {
    const left = { ...noGoers(from.length), load: goers.load, boards: goers.boards };
    Object.assign(left, { shifts: goers.shifts, changes: goers.changes, leaves: goers.leaves });
    const room = has.map((n) => n * share);
    const size = room.slice();
    const limit = limitOf(rules, kind);
    // Those at a street may drive or walk. Others are on a road or a train already.
    const byCar = from.map((_, at) => (layerOf(net.nodeAt[at]!) === Layer.Foot ? midway[at]! : 0));
    const others = midway.map((n, at) => n - byCar[at]!);
    const look = { onFoot: none, byCar, midway: others, room, size, limit, full };
    sendAll(net, rules, look, left, people, -1);
    for (let at = 0; at < midway.length; at++) {
      midway[at] = byCar[at]! + others[at]!;
      const gone = -left.taken[at]!;
      if (!(gone > 0)) continue;
      const stays = lessThan0(1 - gone / has[at]!);
      has[at]! -= gone;
      if (whose === "places") taken[at]! *= stays;
      else for (const name of OF_HOMES) goers[name][at]! *= stays;
    }
  }
}

/**
 * After the map or the buildings changed: people whose job, Shop or way is gone have none any more, and who moved away
 * leaves theirs to others. It gives the same object if nothing is wrong, and never changes `saved` unless it `isOwn`.
 * `isQuick` takes losses off everybody alike, for the weeks in which only a few buildings shrink.
 */
export function settleTrips(
  saved: Trips,
  net: Network,
  rules: Rules,
  crowd: Crowd,
  { isOwn = false, isQuick = false } = {},
): Trips {
  const { nodes } = saved;
  const size = net.nodeAt.length;
  const isSame = nodes.length === size && nodes.every((at, n) => at === net.nodeAt[n]);
  let trips = saved;
  if (!isSame) {
    trips = noTrips(net.nodeAt.slice(), saved.mark, saved.news);
    for (const kind of KINDS)
      for (const name of GOERS)
        nodes.forEach((at, n) => {
          const place = net.placeOf[at] ?? -1;
          if (place >= 0) trips[kind][name][place] = saved[kind][name][n]!;
        });
  }
  for (const kind of KINDS) {
    const cut = isSame ? null : cutsOf(net, rules, nodes, saved[kind]);
    const [places, homes] = [crowd.size[kind], crowd.goes[kind]];
    let isWrong = cut !== null;
    {
      const { taken, onFoot, byCar } = trips[kind];
      for (const at of net.feet) {
        const over = taken[at]! - places[at]!;
        if (over > NOBODY) isWrong = true;
        const gone =
          lessThan0(onFoot[at]! - crowd.onFoot[at]! * homes) +
          lessThan0(byCar[at]! - crowd.byCar[at]! * homes);
        if (gone > NOBODY) isWrong = true;
      }
    }
    if (!isWrong) continue;
    if (trips === saved && !isOwn) {
      trips = { ...saved, work: { ...saved.work }, shop: { ...saved.shop } };
      for (const each of KINDS)
        for (const name of GOERS) trips[each][name] = saved[each][name].slice();
    }
    const goers = trips[kind];
    const [noPlace, noHome] = [
      cut?.slice() ?? new Float32Array(size),
      cut ?? new Float32Array(size),
    ];
    for (const at of net.feet) {
      const over = lessThan0(goers.taken[at]! - places[at]!);
      goers.taken[at]! -= over;
      noPlace[at]! += over;
      const before = goers.onFoot[at]! + goers.byCar[at]!;
      goers.onFoot[at] = Math.min(goers.onFoot[at]!, crowd.onFoot[at]! * homes);
      goers.byCar[at] = Math.min(goers.byCar[at]!, crowd.byCar[at]! * homes);
      const after = goers.onFoot[at]! + goers.byCar[at]!;
      noHome[at]! += before - after;
      if (after < before)
        for (const name of ["time", "metro", "bus", "ferry"] as const)
          goers[name][at]! *= after / before;
    }
    if (cut || !isQuick) {
      release(net, rules, kind, goers, "homes", noPlace, crowd.people);
      release(net, rules, kind, goers, "places", noHome, crowd.people);
    }
    if (cut) loseApart(net, limitOf(rules, kind), goers);
    // What is left is a matter of rounding, of small losses, or of people nobody could find.
    const [have, given] = [sum(goers.onFoot) + sum(goers.byCar), sum(goers.taken)];
    const least = Math.min(have, given);
    if (have > least) shrink(goers, least / have, OF_HOMES);
    if (given > least) shrink(goers, least / given, ["taken"]);
    if (Math.max(have, given) > least) shrink(goers, least / Math.max(have, given), ON_THE_WAY);
  }
  return trips;
}

/** Streets from which nothing they had can be reached any more, and jobs and Shops that nobody can come to. */
function loseApart(net: Network, limit: number, goers: Goers) {
  const { onFoot, byCar, taken } = goers;
  const everyone = onFoot.map((n, at) => n + byCar[at]!);
  const toPlace = timesTo(net, taken, NOBODY, limit, true);
  const toPlaceOnFoot = timesTo(net, taken, NOBODY, limit, false);
  const toHome = timesTo(net, everyone, NOBODY, limit, true);
  for (const at of net.feet) {
    if (toPlaceOnFoot[at] === FAR) onFoot[at] = 0;
    if (toPlace[at] === FAR) byCar[at] = 0;
    if (everyone[at]) goers.time[at]! *= (onFoot[at]! + byCar[at]!) / everyone[at]!;
    if (!onFoot[at]) for (const kind of ["metro", "bus", "ferry"] as const) goers[kind][at] = 0;
    if (toHome[at] === FAR) taken[at] = 0;
  }
}

/** Where people stand whose way ends now, by place, or null if no way they use is gone. */
function cutsOf(net: Network, rules: Rules, nodes: Int32Array, goers: Goers): Float32Array | null {
  const cut = new Float32Array(net.nodeAt.length);
  let isCut = false;
  const { placeOf } = net;
  nodes.forEach((at, n) => {
    const place = placeOf[at] ?? -1;
    const users = goers.boards[n]! + goers.shifts[n]! + goers.leaves[n]!;
    if (place >= 0 && !(users > NOBODY && !hasStreet(net, place))) return;
    const isRide = rideAt(at) !== null;
    const people = place >= 0 ? users : goers.load[n]!;
    if (people <= NOBODY) return;
    isCut = true;
    const tile = tileOf(at);
    const near = [tile - 1, tile + 1, tile - WIDTH, tile + WIDTH].flatMap((next) => {
      const isNext = Math.abs(xOf(next) - xOf(tile)) <= 1;
      const found = next < 0 || next >= SIZE || !isNext ? -1 : placeOf[node(layerOf(at), next)]!;
      return found >= 0 ? [found] : [];
    });
    // They came from one side and went on to another, so homes and places are looked for from both.
    if (place < 0)
      for (const each of near) cut[each]! += (people * Math.min(2, near.length)) / near.length;
    if (!isRide || users <= NOBODY) return;
    // People of a stop that is gone are on the streets around it.
    const streets: number[] = [];
    around(tile, rules.transit.station.reach, (each) => {
      const street = footOf(net, each);
      if (street >= 0) streets.push(street);
    });
    for (const each of streets) cut[each]! += users / streets.length;
  });
  return isCut ? cut : null;
}
function hasStreet({ first, links, nodeAt }: Network, place: number): boolean {
  for (let e = first[place]!; e < first[place + 1]!; e += 2)
    if (layerOf(nodeAt[links[e]!]!) === Layer.Foot) return true;
  return false;
}

/** People who have no place yet. */
function lookers(living: Float32Array, goes: number, has: Float32Array) {
  const all = new Float32Array(living.length);
  for (let at = 0; at < all.length; at++) all[at] = lessThan0(living[at]! * goes - has[at]!);
  return all;
}

/** Sends people out until hardly anybody of so many finds a place any more. */
export function sendAll(
  net: Network,
  rules: Rules,
  look: Look,
  goers: Goers,
  people: number,
  sign: 1 | -1 = 1,
  isAsking = false,
) {
  const { rounds, enough } = rules.trips;
  const few = people * enough.part * Math.min(1, people / enough.people);
  const ways = waysOf(net);
  const all = net.stretches ? byStretch(net, look, goers, sign, isAsking) : { look, goers };
  streams.calls++;
  for (let round = 0; round < rounds; round++) {
    streams.rounds++;
    if (stream(ways, rules, all.look, all.goers, sign, isAsking) <= few) break;
  }
  if ("share" in all) all.share();
}
/** How often people were sent out since the page or script began, for the bench. The game never reads it. */
export const streams = { calls: 0, rounds: 0 };

/** The part of the people with a place who look for another now, for all the weeks since they last could. */
function againFor({ trips }: Rules, news: number, weeks: number) {
  let again = 0;
  // It fades, so in the weeks before there was more of it, up to the week it began.
  for (let week = 0, was = news; week < weeks; week++, was /= trips.news.fades)
    again += trips.lookAgain + (was <= 1 ? was : 0) * trips.news.lookAgain;
  return Math.min(1, again);
}

/**
 * A week of looking for work and Shops: everybody without, and a small part of all others, who give theirs up. In a city
 * that is counted in turns they only look in the weeks for it, because each time is a search of the whole map.
 */
export function lookForWork(city: City, rules: Rules, layout: Layout, due?: Due) {
  const { net } = layout;
  const { news } = rules.trips;
  const crowd = crowdOf(city, rules, layout);
  const trips = settleTrips(layout.trips, net, rules, crowd, { isOwn: true, isQuick: true });
  // In a new city everybody looks anyway.
  const isNew = !trips.mark;
  trips.news = net.mark === trips.mark || isNew ? trips.news * news.fades : 1;
  trips.mark = net.mark;
  for (const kind of KINDS) {
    const weeks = due ? due.looks[kind] : 1;
    if (!weeks) continue;
    const again = againFor(rules, trips.news, weeks);
    const goers = trips[kind];
    shrink(goers, 1 - again);
    const look = {
      onFoot: lookers(crowd.onFoot, crowd.goes[kind], goers.onFoot),
      byCar: lookers(crowd.byCar, crowd.goes[kind], goers.byCar),
      room: lookers(crowd.size[kind], 1, goers.taken),
      size: crowd.size[kind],
      limit: limitOf(rules, kind),
      full: fullOf(rules, again),
    };
    sendAll(net, rules, look, goers, crowd.people);
  }
  setLoads(net, trips);
  layout.trips = city.trips = trips;
  layout.crowd = crowd;
}

export interface Traffic {
  crowd: Crowd;
  people: number;
  /** Jobs on the map and beyond it. */
  jobs: number;
  shopJobs: number;
  /** By home: average minutes to work, and the parts of its people without a job or without Shops in reach. */
  minutes: Float32Array;
  jobless: Float32Array;
  shopless: Float32Array;
  /** By street: the part of the jobs at it that is taken, and shoppers for each Shops job. */
  staffed: Float32Array;
  shoppers: Float32Array;
  /** By street: all jobs, those in Shops, Works and farms, and those in Shops. */
  jobsAt: Float32Array;
  lotJobsAt: Float32Array;
  countersAt: Float32Array;
  /** By place: what is still open, and people without. */
  open: Record<Kind, Float32Array>;
  looking: Record<Kind, { onFoot: Float32Array; byCar: Float32Array }>;
  /** How many jobs and places in Shops are open. */
  left: Record<Kind, number>;
  /** By place: the time to the nearest open job by car, or `FAR`. */
  toJob: Uint16Array;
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

/** What is said by home is only worked out for `lots`. */
export function countTrips(
  city: City,
  rules: Rules,
  layout: Layout,
  lots: Iterable<number> = layout.streets.inRows,
  crowd = layout.crowd ?? crowdOf(city, rules, layout),
): Traffic {
  const { streets, net, trips } = layout;
  const looking = (kind: Kind) => ({
    onFoot: lookers(crowd.onFoot, crowd.goes[kind], trips[kind].onFoot),
    byCar: lookers(crowd.byCar, crowd.goes[kind], trips[kind].byCar),
  });
  const open = {
    work: lookers(crowd.size.work, 1, trips.work.taken),
    shop: lookers(crowd.size.shop, 1, trips.shop.taken),
  };
  const all = { work: looking("work"), shop: looking("shop") };
  const byTile = () => new Float32Array(SIZE);
  const [walkers, shoppers] = [sum(crowd.onFoot), crowd.goes.shop];
  const [walkersOut, shopWalkersOut] = [sum(all.work.onFoot), sum(all.shop.onFoot)];
  const traffic: Traffic = {
    crowd,
    people: crowd.people,
    jobs: crowd.jobs,
    shopJobs: crowd.shopJobs,
    minutes: byTile(),
    jobless: byTile(),
    shopless: byTile(),
    staffed: byTile(),
    shoppers: byTile(),
    jobsAt: byTile(),
    lotJobsAt: byTile(),
    countersAt: byTile(),
    open,
    looking: all,
    left: { work: sum(open.work), shop: sum(open.shop) },
    toJob: timesTo(net, open.work, 1, limitOf(rules, "work"), true),
    riders: { train: 0, bus: 0, ferry: 0 },
    fares: 0,
    boarded: new Map(),
    withoutCar: {
      people: walkers,
      jobless: walkersOut,
      shoppers: walkers * shoppers,
      shopless: shopWalkersOut,
    },
    joblessPeople: walkersOut + sum(all.work.byCar),
    shoplessPeople: shopWalkersOut + sum(all.shop.byCar),
  };
  const { riders, boarded } = traffic;
  const names = { metro: "train", bus: "bus", ferry: "ferry" } as const;
  for (const at of net.rides) {
    const { work, shop } = trips;
    const stop = net.nodeAt[at]!;
    riders[names[rideAt(stop)!]] += work.boards[at]! + work.shifts[at]!;
    const paying = work.boards[at]! + shop.boards[at]!;
    if (!paying) continue;
    boarded.set(stop, paying);
    traffic.fares += paying;
  }
  const part = (looking: number, living: number) => (living ? Math.min(1, looking / living) : 0);
  const without = (kind: Kind, at: number, walking: number, driving: number) => {
    const [who, goes] = [all[kind], crowd.goes[kind]];
    const onFoot = part(who.onFoot[at]!, crowd.onFoot[at]! * goes);
    const byCar = part(who.byCar[at]!, crowd.byCar[at]! * goes);
    return (walking * onFoot + driving * byCar) / (walking + driving);
  };
  for (const i of lots) {
    const living = city.use[i] === Use.Homes ? sizeOf(city, rules, i) : 0;
    if (!living) continue;
    const at = footOf(net, streets.door[i]!);
    const walking = withoutCar(city, rules, i, living);
    const { onFoot, byCar, time } = trips.work;
    const working = onFoot[at]! + byCar[at]!;
    traffic.minutes[i] = working > NOBODY ? time[at]! / working / MINUTE : rules.trips.workMinutes;
    traffic.jobless[i] = without("work", at, walking, living - walking);
    traffic.shopless[i] = without("shop", at, walking, living - walking);
  }
  for (const at of net.feet) {
    const street = tileOf(net.nodeAt[at]!);
    const jobs = (traffic.jobsAt[street] = crowd.size.work[at]!);
    const counters = (traffic.countersAt[street] = crowd.counters[at]!);
    traffic.lotJobsAt[street] = crowd.lotJobs[at]!;
    if (jobs) traffic.staffed[street] = Math.min(1, trips.work.taken[at]! / jobs);
    if (counters) traffic.shoppers[street] = trips.shop.taken[at]! / counters;
  }
  return traffic;
}

/** True if drivers of a street can reach an open job. */
export const isJobNear = ({ net }: Layout, { toJob }: Traffic, street: number) =>
  toJob[footOf(net, street)]! < FAR;

/** By place: the time by car to the nearest place with many open jobs, or `FAR`. */
export const farFromJobs = (rules: Rules, { net }: Layout, { open }: Traffic) =>
  timesTo(net, open.work, rules.growth.manyJobs, limitOf(rules, "work"), true);

/**
 * Which part of so many new drivers at each street would find a job that is open now, together with those who look
 * already. It moves nobody.
 */
export function hire(
  rules: Rules,
  { net }: Layout,
  { open, looking, crowd }: Traffic,
  drivers: Float32Array,
) {
  const all = drivers.map((n, at) => n + looking.work.byCar[at]!);
  const byCar = all.slice();
  const goers = noGoers(drivers.length);
  const look = {
    onFoot: looking.work.onFoot.slice(),
    byCar,
    room: open.work.slice(),
    size: crowd.size.work,
    limit: limitOf(rules, "work"),
    full: fullOf(rules, rules.trips.lookAgain),
  };
  sendAll(net, rules, look, goers, crowd.people, 1, true);
  return drivers.map((n, at) => (n ? 1 - byCar[at]! / all[at]! : 1));
}

/**
 * Which part of the new jobs at each street would be taken, if these people came too and more of the others than usual
 * looked for another job. It moves nobody.
 */
export function comersFor(
  rules: Rules,
  { net, trips }: Layout,
  { open, looking, crowd }: Traffic,
  jobs: Float32Array,
  movers: Float32Array,
) {
  const { onFoot, byCar, taken } = trips.work;
  const { wouldLook } = rules.trips;
  const room = open.work.map((n, at) => n + jobs[at]! + taken[at]! * wouldLook);
  const goers = noGoers(room.length);
  const look = {
    onFoot: looking.work.onFoot.map((n, at) => n + onFoot[at]! * wouldLook),
    byCar: looking.work.byCar.map((n, at) => n + byCar[at]! * wouldLook + movers[at]!),
    room,
    size: crowd.size.work.map((n, at) => n + jobs[at]!),
    limit: limitOf(rules, "work"),
    full: fullOf(rules, wouldLook),
  };
  sendAll(net, rules, look, goers, crowd.people, 1, true);
  // All jobs of a street are alike, so its new ones get their part of all who come.
  return jobs.map((n, at) => {
    if (!n) return 0;
    const others = open.work[at]! + taken[at]! * wouldLook;
    return goers.taken[at]! / (n + others);
  });
}

/** Why drivers find no work: no job is open, no way leads to one, or what makes the way too long. */
export const WORK_PROBLEMS = ["noJobs", "noWay", "tooFar", "bridgeFull", "streetsFull"] as const;
export type WorkProblem = (typeof WORK_PROBLEMS)[number];
interface Reach {
  byBridge: Uint16Array;
  empty: Uint16Array;
  ever: Uint16Array;
}
// Three searches of the whole map, so they are made only when somebody asks, and kept as long as the traffic.
const reaches = new WeakMap<Traffic, Reach>();
function reachOf(city: City, rules: Rules, { net }: Layout, traffic: Traffic): Reach {
  let reach = reaches.get(traffic);
  if (reach) return reach;
  const limit = limitOf(rules, "work");
  const look = (now: Uint16Array, most: number) =>
    timesTo(net, traffic.open.work, 1, most, true, now);
  const onBridge = (at: number) => {
    const tile = tileOf(net.nodeAt[at]!);
    return isWater(city, tile) && isRoad(city, tile);
  };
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
  if (traffic.left.work < 1) return "noJobs";
  if (isJobNear(layout, traffic, street)) return null;
  const { byBridge, empty, ever } = reachOf(city, rules, layout, traffic);
  const door = footOf(layout.net, street);
  if (byBridge[door]! < FAR) return "bridgeFull";
  if (empty[door]! < FAR) return "streetsFull";
  return ever[door]! < FAR ? "tooFar" : "noWay";
}
