import type { Rules } from "../balance";
import { type Route, SIZE } from "./city";

/** Every tile has one node on each layer: the node of tile `i` is `layer * SIZE + i`, so saved routes stay right when the network changes. */
export const Layer = {
  Car: 0,
  TrainAcross: 1,
  TrainDown: 2,
  BusAcross: 3,
  BusDown: 4,
  Foot: 5,
  /** The way a ferry sails from this dock, so that ferries from one dock are apart. */
  FerryRight: 6,
  FerryLeft: 7,
  FerryDown: 8,
  FerryUp: 9,
} as const;
export type Layer = (typeof Layer)[keyof typeof Layer];
export const LAYERS = Object.keys(Layer).length;
/** What people pay a fare for. */
export const RIDES = {
  metro: [Layer.TrainAcross, Layer.TrainDown],
  bus: [Layer.BusAcross, Layer.BusDown],
  ferry: [Layer.FerryRight, Layer.FerryLeft, Layer.FerryDown, Layer.FerryUp],
} as const;
export type Ride = keyof typeof RIDES;
const RIDE_OF = Object.values(Layer).map(
  (layer) =>
    (Object.keys(RIDES) as Ride[]).find((ride) =>
      (RIDES[ride] as readonly Layer[]).includes(layer),
    ) ?? null,
);
export const node = (layer: Layer, tile: number) => layer * SIZE + tile;
export const layerOf = (at: number): Layer => Math.floor(at / SIZE) as Layer;
export const tileOf = (at: number) => at % SIZE;
/** What people ride at this node, or null on foot and by car. */
export const rideAt = (at: number): Ride | null => RIDE_OF[layerOf(at)]!;

/** The network counts twelfths of a minute, so that every kind of road has a whole number. */
export const MINUTE = 12;
/** Seconds as the network counts them. */
export const timeOf = (seconds: number) => Math.round((seconds * MINUTE) / 60);
/** The same for seconds that grow with distance. */
export const travelTime = (rules: Rules, seconds: number) => timeOf(seconds * rules.trips.slower);

/** Two nodes people can go between, and the time that takes on top of the nodes themselves. */
export interface Link {
  /** With `needsCar`, where the car is, and `b` is where people are on foot. */
  a: number;
  b: number;
  time: number;
  needsCar: boolean;
}

/** What people can go through. The arrays with one value a node are for everyone, and `compact` is for searches. */
export interface Network {
  /** Time to cross each node when empty, and now. */
  time: Uint16Array;
  now: Uint16Array;
  room: Float64Array;
  /** People a day. */
  load: Float64Array;
  jam: Rules["trips"]["jam"];
  compact: Compact;
}
/**
 * Only the nodes that have links, one after the other. That is about one in twenty, and a search that finds all it needs
 * close together in memory is several times faster.
 */
interface Compact {
  /** The place here of each node, or -1, and the node at each place. */
  placeOf: Int32Array;
  nodeAt: Int32Array;
  /** The links of place `n` are at `first[n]` up to `first[n + 1]`. Each is two numbers: where it leads, and the time that takes, with `CAR`. */
  first: Int32Array;
  links: Int32Array;
  /** The links to trains and ferries come first, up to `ridesTo[n]`. */
  ridesTo: Int32Array;
  /** Where people park who are at this place on foot, or -2. */
  parkedAt: Int32Array;
  /**
   * Roads without a choice: the tiles before and after this one, or -1 at a crossing, a ramp or an end. A driver goes on
   * along these at once. `foot` is where one gets out here, or -1, `parking` the time that takes, and `rides` is 1 where a
   * station or dock is near.
   */
  before: Int32Array;
  after: Int32Array;
  foot: Int32Array;
  parking: Uint16Array;
  rides: Uint8Array;
  now: Uint16Array;
}
/** The time a link takes, this bit if it needs a car, and this one too where people park and no train or ferry is near. */
const CAR = 1 << 16;
const NO_RIDE = 1 << 17;

/** Collects what each system adds to the network. */
export class Links {
  readonly links: Link[] = [];
  /** Nodes that one vehicle goes between, so people stay in it. They make the lines: see `lines.ts`. */
  readonly rides: [number, number][] = [];
  /** Where people walk from one stop to another without paying again. */
  readonly changes: [number, number][] = [];
  readonly time = new Uint16Array(SIZE * LAYERS);
  readonly room = new Float64Array(SIZE * LAYERS).fill(Infinity);
  join(a: number, b: number, time = 0, needsCar = false) {
    this.links.push({ a, b, time, needsCar });
  }
  ride(a: number, b: number) {
    this.join(a, b);
    this.rides.push([a, b]);
  }
  change(a: number, b: number, time: number) {
    this.join(a, b, time);
    this.changes.push([a, b]);
  }
  cross(at: number, time: number, room = Infinity) {
    this.time[at] = time;
    this.room[at] = room;
  }
}

export function buildNetwork({ links, time, room }: Links, jam: Network["jam"]): Network {
  const count = new Int32Array(SIZE * LAYERS);
  for (const { a, b } of links) {
    count[a]!++;
    count[b]!++;
  }
  const placeOf = new Int32Array(SIZE * LAYERS).fill(NONE);
  const nodes: number[] = [];
  // Tile by tile, so that the nodes of one place on the map are near each other.
  for (let i = 0; i < SIZE; i++)
    for (let at = i; at < SIZE * LAYERS; at += SIZE)
      if (count[at]) placeOf[at] = nodes.push(at) - 1;
  const nodeAt = Int32Array.from(nodes);
  const first = new Int32Array(nodeAt.length + 1);
  nodeAt.forEach((at, n) => (first[n + 1] = first[n]! + 2 * count[at]!));
  const next = first.slice();
  const pairs = new Int32Array(first.at(-1)!);
  const add = (a: number, b: number, cost: number) => {
    const at = next[placeOf[a]!]!;
    next[placeOf[a]!] = at + 2;
    pairs[at] = placeOf[b]!;
    pairs[at + 1] = cost;
  };
  /** Who parks goes on by train or ferry. To a bus people walk from home: in no city did anybody drive to one. */
  const isParkAndRide = ({ a, b }: Link) =>
    [a, b].some((at) => rideAt(at) === "metro" || rideAt(at) === "ferry");
  for (const link of links) {
    if (link.time >= CAR) throw new Error("A way in the network takes too long");
    if (!isParkAndRide(link)) continue;
    add(link.a, link.b, link.time);
    add(link.b, link.a, link.time);
  }
  const ridesTo = next.slice(0, nodeAt.length);
  const parkedAt = new Int32Array(nodeAt.length).fill(-2);
  for (const link of links) {
    if (isParkAndRide(link)) continue;
    const { a, b, time, needsCar } = link;
    if (needsCar) {
      // From the car at `a` to the street at `b`.
      const foot = placeOf[b]!;
      parkedAt[foot] = placeOf[a]!;
      add(a, b, time | CAR | (ridesTo[foot] === first[foot] ? NO_RIDE : 0));
    } else add(a, b, time);
    add(b, a, time | (needsCar ? CAR : 0));
  }
  const load = new Float64Array(SIZE * LAYERS);
  const before = new Int32Array(nodeAt.length).fill(NONE);
  const after = before.slice();
  const foot = before.slice();
  const parking = new Uint16Array(nodeAt.length);
  const rides = new Uint8Array(nodeAt.length);
  nodeAt.forEach((at, n) => {
    if (layerOf(at) !== Layer.Car) return;
    const roads: number[] = [];
    let isPlain = true;
    for (let e = first[n]!; e < first[n + 1]!; e += 2) {
      const [other, cost] = [pairs[e]!, pairs[e + 1]!];
      if (cost < CAR) {
        roads.push(other);
        // Under a highway.
        if (cost) isPlain = false;
        continue;
      }
      foot[n] = other;
      parking[n] = cost & (CAR - 1);
      rides[n] = cost < NO_RIDE ? 1 : 0;
    }
    if (isPlain && roads.length === 2) [before[n], after[n]] = [roads[0]!, roads[1]!];
  });
  const ways = { ridesTo, parkedAt, before, after, foot, parking, rides };
  const compact = { placeOf, nodeAt, first, links: pairs, ...ways, now: nowOf(nodeAt, time) };
  return { time, now: Uint16Array.from(time), room, load, jam, compact };
}
function nowOf(nodeAt: Int32Array, now: Uint16Array) {
  const own = new Uint16Array(nodeAt.length);
  nodeAt.forEach((at, n) => (own[n] = now[at]!));
  return own;
}
/** The same network with other times to cross each node. */
export const withTimes = (net: Network, now: Uint16Array): Network => ({
  ...net,
  now,
  compact: { ...net.compact, now: nowOf(net.compact.nodeAt, now) },
});
/** The same network, where each link between two nodes takes this much longer. */
export function withLonger(net: Network, more: (a: number, b: number) => number): Network {
  const { nodeAt, first } = net.compact;
  const links = net.compact.links.slice();
  nodeAt.forEach((at, n) => {
    for (let e = first[n]!; e < first[n + 1]!; e += 2)
      links[e + 1]! += more(at, nodeAt[links[e]!]!);
  });
  return { ...net, compact: { ...net.compact, links } };
}
/** The nodes that people can go to from this one. */
export function nextNodes({ compact }: Network, at: number, hasCar = true): number[] {
  const { placeOf, nodeAt, first, links } = compact;
  const found: number[] = [];
  const here = placeOf[at]!;
  if (here < 0) return found;
  for (let e = first[here]!; e < first[here + 1]!; e += 2)
    if (hasCar || links[e + 1]! < CAR) found.push(nodeAt[links[e]!]!);
  return found;
}

/** The time to cross a node with the people who are on it. It follows from the loads alone, never from their order. */
function slow({ now, time, load, room, jam, compact }: Network, at: number) {
  const over = Math.max(0, load[at]! / room[at]! - jam.from);
  now[at] = Math.round(time[at]! * Math.min(jam.most, 1 + jam.slope * over));
  // A bus waits as long as the cars around it.
  if (at >= Layer.BusAcross * SIZE && at < (Layer.BusDown + 1) * SIZE)
    now[at]! += now[tileOf(at)]! - time[tileOf(at)]!;
  compact.now[compact.placeOf[at]!] = now[at]!;
}

/** Puts the people of some routes on their way, or takes them off with -1. */
export function travel(net: Network, routes: Route[], sign: 1 | -1) {
  for (const { count, path } of routes)
    for (const at of path) {
      net.load[at]! += sign * count;
      slow(net, at);
      if (at >= SIZE) continue;
      const [across, down] = [node(Layer.BusAcross, at), node(Layer.BusDown, at)];
      if (net.time[across]) slow(net, across);
      if (net.time[down]) slow(net, down);
    }
}

/** True if every step of the path is still there. */
export function isOpen({ compact }: Network, path: number[], hasCar: boolean): boolean {
  const { placeOf, first, links } = compact;
  let here = placeOf[path[0]!]!;
  for (let n = 1; n < path.length; n++) {
    const next = placeOf[path[n]!]!;
    if (here < 0 || next < 0) return false;
    let e = first[here]!;
    const end = first[here + 1]!;
    while (e < end && (links[e] !== next || (!hasCar && links[e + 1]! >= CAR))) e += 2;
    if (e === end) return false;
    here = next;
  }
  return true;
}

/** Room for people at each node: jobs, or places in Shops. It can be below 0 when a building shrank under its people. */
export class Places {
  /** By place in the compact network. */
  readonly room: Float64Array;
  /** All the room there is, so that nobody searches a full city. */
  open = 0;
  readonly #placeOf: Int32Array;
  constructor({ compact }: Network) {
    this.room = new Float64Array(compact.nodeAt.length);
    this.#placeOf = compact.placeOf;
  }
  add(at: number, people: number) {
    const place = this.#placeOf[at]!;
    const before = this.room[place]!;
    this.room[place] = before + people;
    this.open += Math.max(0, before + people) - Math.max(0, before);
  }
  at(at: number): number {
    return this.room[this.#placeOf[at]!]!;
  }
  /** People take the places at the end of their routes. */
  take(routes: Route[]) {
    for (const { path, count } of routes) this.add(path.at(-1)!, -count);
  }
  giveBack(routes: Route[]) {
    for (const { path, count } of routes) this.add(path.at(-1)!, count);
  }
}

/** No time is this long. */
export const FAR = 65_535;
const NONE = -1;
// Kept between searches, because there are thousands each week. `best` and `back` are by place: the time of arrival, and from where.
let best = new Uint16Array(0);
let back = new Int32Array(0);
// Places to visit, as one chain for each time of arrival, first come first served.
let queued = new Int32Array(0);
let following = new Int32Array(0);
let head = new Int32Array(0);
let tail = new Int32Array(0);

function begin({ nodeAt, links }: Compact, limit: number) {
  if (best.length < nodeAt.length) {
    best = new Uint16Array(nodeAt.length).fill(FAR);
    back = new Int32Array(nodeAt.length);
  }
  // Each place goes on from its best time only, so each link brings somebody once at most. Drivers pass a tile from both ends.
  const most = 5 * nodeAt.length + links.length / 2 + 1;
  if (queued.length < most) {
    queued = new Int32Array(most);
    following = new Int32Array(most);
  }
  if (head.length <= limit) {
    head = new Int32Array(limit + 1);
    tail = new Int32Array(limit + 1);
  }
  // One search without a limit makes it long for good.
  head.fill(NONE, 0, limit + 1);
}

/**
 * Looks outward from some places, nearest first, and calls `visit` once for each place it reaches in time, until that says
 * true. `isBackward` looks for who can come to them, and not where people get to from them.
 */
function explore(
  { first, links, now }: Compact,
  starts: ArrayLike<number>,
  hasCar: boolean,
  limit: number,
  isBackward: boolean,
  visit: (place: number, time: number) => boolean | void,
) {
  const [times, from, line, after, heads, tails] = [best, back, queued, following, head, tail];
  const most = hasCar ? Infinity : CAR;
  let size = 0;
  for (let n = 0; n < starts.length; n++) {
    const place = starts[n]!;
    times[place] = 0;
    from[place] = NONE;
    line[size] = place;
    after[size] = n + 1 < starts.length ? size + 1 : NONE;
    size++;
  }
  if (size) heads[0] = 0;
  tails[0] = size - 1;
  search: for (let time = 0; time <= limit; time++)
    for (let entry = heads[time]!; entry !== NONE; entry = after[entry]!) {
      const at = line[entry]!;
      if (times[at] !== time) continue;
      if (visit(at, time)) break search;
      const leaves = isBackward ? time : time + now[at]!;
      if (leaves > limit) continue;
      for (let e = first[at]!, end = first[at + 1]!; e < end; e += 2) {
        const cost = links[e + 1]!;
        if (cost >= most) continue;
        const other = links[e]!;
        const arrives = leaves + (cost & (CAR - 1)) + (isBackward ? now[other]! : 0);
        if (arrives > limit || arrives >= times[other]!) continue;
        times[other] = arrives;
        from[other] = at;
        line[size] = other;
        after[size] = NONE;
        if (heads[arrives] === NONE) heads[arrives] = size;
        else after[tails[arrives]!] = size;
        tails[arrives] = size++;
      }
    }
  for (let entry = 0; entry < size; entry++) times[line[entry]!] = FAR;
}

/** People who look for places with room. */
export interface Want {
  places: Places;
  count: number;
  limit: number;
}
/** Where they found some, nearest first, and how many found none. */
export interface Found {
  routes: Route[];
  left: number;
}
/**
 * Looks outward from `door` for one kind of place or two at once, and gives everyone's routes. It changes nothing. Most of a
 * week is spent here, so it has a loop of its own and not that of `explore`: a call for each place would double its time.
 */
export function seek({ compact }: Network, door: number, hasCar: boolean, wants: Want[]): Found[] {
  const found = wants.map(({ count }): Found => ({ routes: [], left: count }));
  const open = wants.map(({ places }) => places.open);
  let limit = NONE;
  /** How far those who still look go. */
  const lookOn = () => {
    limit = NONE;
    wants.forEach((want, n) => {
      if (found[n]!.left && open[n]) limit = Math.max(limit, want.limit);
    });
  };
  lookOn();
  const start = compact.placeOf[door]!;
  if (limit < 0 || start < 0) return found;
  begin(compact, limit);
  const { nodeAt, first, links, ridesTo, parkedAt, now } = compact;
  const { before, after: beyond, foot, parking, rides } = compact;
  const [times, from, line, after, heads, tails] = [best, back, queued, following, head, tail];
  const [a, b] = [wants[0]!.places.room, wants.at(-1)!.places.room];

  const settle = (at: number, time: number) =>
    wants.forEach(({ places, limit }, n) => {
      const each = found[n]!;
      const room = places.room[at]!;
      if (room <= 0 || time > limit || !each.left || !open[n]) return;
      const path: number[] = [];
      for (let back = at; back !== NONE; back = from[back]!) path.push(nodeAt[back]!);
      const count = Math.min(each.left, room);
      each.routes.push({ count, time, path: path.reverse() });
      each.left -= count;
      open[n]! -= room;
    });

  times[start] = 0;
  from[start] = NONE;
  line[0] = start;
  after[0] = NONE;
  heads[0] = tails[0] = 0;
  let size = 1;
  const arrive = (at: number, time: number, by: number) => {
    times[at] = time;
    from[at] = by;
    line[size] = at;
    after[size] = NONE;
    if (heads[time] === NONE) heads[time] = size;
    else after[tails[time]!] = size;
    tails[time] = size++;
  };
  for (let time = 0; time <= limit; time++)
    for (let entry = heads[time]!; entry !== NONE; entry = after[entry]!) {
      const at = line[entry]!;
      if (times[at] !== time) continue;
      if (a[at]! > 0 || b[at]! > 0) {
        settle(at, time);
        lookOn();
        if (time > limit) break;
      }
      const leaves = time + now[at]!;
      if (leaves > limit) continue;
      // Who has just parked could have driven on, so they stay here or go on by train or ferry.
      const end = from[at] === parkedAt[at] ? ridesTo[at]! : first[at + 1]!;
      for (let e = first[at]!; e < end; e += 2) {
        const cost = links[e + 1]!;
        const other = links[e]!;
        if (cost >= CAR && (!hasCar || (cost >= NO_RIDE && a[other]! <= 0 && b[other]! <= 0)))
          continue;
        const arrives = leaves + (cost & (CAR - 1));
        if (arrives > limit || arrives >= times[other]!) continue;
        if (before[other] !== at && beyond[other] !== at) {
          arrive(other, arrives, at);
          continue;
        }
        // Along a road without a choice to its end, or until somebody was sooner. Somebody who comes later can still be
        // sooner here: then they go on from here too, and what this one found is never looked at.
        let [last, here, soon] = [at, other, arrives];
        while (soon <= limit && soon < times[here]!) {
          if (before[here]! < 0) {
            arrive(here, soon, last);
            break;
          }
          times[here] = soon;
          from[here] = last;
          // Only so that its time is forgotten at the end.
          line[size++] = here;
          soon += now[here]!;
          const out = foot[here]!;
          if (out >= 0 && (rides[here] || a[out]! > 0 || b[out]! > 0)) {
            const parked = soon + parking[here]!;
            if (parked <= limit && parked < times[out]!) arrive(out, parked, here);
          }
          const next = before[here] === last ? beyond[here]! : before[here]!;
          [last, here] = [here, next];
        }
      }
    }
  // What doesn't fit is lost without a word, and would spoil every later search.
  if (size > line.length) throw new Error("A search visited more places than it has room for");
  for (let entry = 0; entry < size; entry++) times[line[entry]!] = FAR;
  return found;
}

/** 1 for every node from which people can reach some place with room. It looks from all places at once, backward. */
export function withinReach(
  { compact }: Network,
  places: Places,
  limit: number,
  hasCar = true,
  /** Only places with this much room. */
  least = Number.MIN_VALUE,
): Uint8Array {
  const reach = new Uint8Array(SIZE * LAYERS);
  begin(compact, limit);
  const starts: number[] = [];
  places.room.forEach((room, at) => {
    if (room >= least) starts.push(at);
  });
  explore(compact, starts, hasCar, limit, true, (at) => void (reach[compact.nodeAt[at]!] = 1));
  return reach;
}

/**
 * How many people would come to `door`, as far as `enough`. `come` says how many of those at a node would, if it takes them
 * this long. It looks backward from the door, and changes nothing.
 */
export function comersTo(
  { compact }: Network,
  door: number,
  hasCar: boolean,
  limit: number,
  enough: number,
  come: (at: number, time: number) => number,
): number {
  let comers = 0;
  begin(compact, limit);
  explore(compact, [compact.placeOf[door]!], hasCar, limit, true, (at, time) => {
    comers += come(compact.nodeAt[at]!, time);
    return comers >= enough;
  });
  return comers;
}
