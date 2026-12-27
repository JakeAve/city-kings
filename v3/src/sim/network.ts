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
const RIDE_OF = new Map<Layer, Ride>(
  (Object.keys(RIDES) as Ride[]).flatMap((ride) => RIDES[ride].map((layer) => [layer, ride])),
);
export const node = (layer: Layer, tile: number) => layer * SIZE + tile;
export const layerOf = (at: number): Layer => Math.floor(at / SIZE) as Layer;
export const tileOf = (at: number) => at % SIZE;
/** What people ride at this node, or null on foot and by car. */
export const rideAt = (at: number): Ride | null => RIDE_OF.get(layerOf(at)) ?? null;

/** The network counts twelfths of a minute, so that every kind of road has a whole number. */
export const MINUTE = 12;
/** Seconds as the network counts them. */
export const timeOf = (seconds: number) => Math.round((seconds * MINUTE) / 60);
/** The same for seconds that grow with distance. */
export const travelTime = (rules: Rules, seconds: number) => timeOf(seconds * rules.trips.slower);

/** Two nodes people can go between, and the time that takes on top of the nodes themselves. */
export interface Link {
  a: number;
  b: number;
  time: number;
  needsCar: boolean;
}

export interface Network {
  /** The links of node `n` are at `first[n]` up to `first[n + 1]`. */
  first: Int32Array;
  to: Int32Array;
  extra: Uint16Array;
  needsCar: Uint8Array;
  /** Time to cross each node when empty, and now. */
  time: Uint16Array;
  now: Uint16Array;
  room: Float64Array;
  /** People a day. */
  load: Float64Array;
  jam: Rules["trips"]["jam"];
}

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
  const first = new Int32Array(SIZE * LAYERS + 1);
  for (const { a, b } of links) {
    first[a + 1]!++;
    first[b + 1]!++;
  }
  for (let n = 0; n < SIZE * LAYERS; n++) first[n + 1]! += first[n]!;
  const next = first.slice();
  const to = new Int32Array(links.length * 2);
  const extra = new Uint16Array(to.length);
  const needsCar = new Uint8Array(to.length);
  const add = (a: number, b: number, link: Link) => {
    const at = next[a]!++;
    to[at] = b;
    extra[at] = link.time;
    needsCar[at] = link.needsCar ? 1 : 0;
  };
  for (const link of links) {
    add(link.a, link.b, link);
    add(link.b, link.a, link);
  }
  const load = new Float64Array(SIZE * LAYERS);
  return { first, to, extra, needsCar, time, now: Uint16Array.from(time), room, load, jam };
}

/** The time to cross a node with the people who are on it. It follows from the loads alone, never from their order. */
function slow({ now, time, load, room, jam }: Network, at: number) {
  const over = Math.max(0, load[at]! / room[at]! - jam.from);
  now[at] = Math.round(time[at]! * Math.min(jam.most, 1 + jam.slope * over));
  // A bus waits as long as the cars around it.
  if (at >= Layer.BusAcross * SIZE && at < (Layer.BusDown + 1) * SIZE)
    now[at]! += now[tileOf(at)]! - time[tileOf(at)]!;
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
export function isOpen(net: Network, path: number[], hasCar: boolean): boolean {
  for (let n = 1; n < path.length; n++) {
    const [a, b] = [path[n - 1]!, path[n]!];
    let e = net.first[a]!;
    const end = net.first[a + 1]!;
    while (e < end && (net.to[e] !== b || (!hasCar && net.needsCar[e]))) e++;
    if (e === end) return false;
  }
  return true;
}

/** Room for people at each node: jobs, or places in Shops. It can be below 0 when a building shrank under its people. */
export class Places {
  readonly room = new Float64Array(SIZE * LAYERS);
  /** All the room there is, so that nobody searches a full city. */
  open = 0;
  add(at: number, people: number) {
    const before = this.room[at]!;
    this.room[at] = before + people;
    this.open += Math.max(0, before + people) - Math.max(0, before);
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
let best = new Uint16Array(0);
let back = new Int32Array(0);
// Nodes to visit, as one chain for each time of arrival, first come first served. Kept between searches, because there are thousands each week.
let queued = new Int32Array(1 << 14);
let following = new Int32Array(1 << 14);
let size = 0;
let head = new Int32Array(0);
let tail = new Int32Array(0);

function begin(limit: number) {
  size = 0;
  if (best.length !== SIZE * LAYERS) {
    best = new Uint16Array(SIZE * LAYERS).fill(FAR);
    back = new Int32Array(SIZE * LAYERS);
  }
  if (head.length <= limit) {
    head = new Int32Array(limit + 1);
    tail = new Int32Array(limit + 1);
  }
  // One search without a limit makes it long for good.
  head.fill(NONE, 0, limit + 1);
}
function arrive(at: number, time: number, from: number) {
  if (size === queued.length) {
    const longer = (list: Int32Array) => {
      const more = new Int32Array(list.length * 2);
      more.set(list);
      return more;
    };
    queued = longer(queued);
    following = longer(following);
  }
  best[at] = time;
  back[at] = from;
  queued[size] = at;
  following[size] = NONE;
  if (head[time] === NONE) head[time] = size;
  else following[tail[time]!] = size;
  tail[time] = size++;
}
function finish() {
  for (let entry = 0; entry < size; entry++) best[queued[entry]!] = FAR;
}

/** Looks outward from `door` until `count` people found a place with room, and gives their routes. It changes nothing. */
export function seek(
  net: Network,
  places: Places,
  door: number,
  count: number,
  hasCar: boolean,
  limit: number,
): { routes: Route[]; left: number } {
  const { first, to, extra, needsCar, now } = net;
  const routes: Route[] = [];
  let left = count;
  let open = places.open;
  if (!open) return { routes, left };
  begin(limit);
  arrive(door, 0, NONE);
  search: for (let time = 0; time <= limit; time++)
    for (let entry = head[time]!; entry !== NONE; entry = following[entry]!) {
      const at = queued[entry]!;
      if (best[at] !== time) continue;
      const room = places.room[at]!;
      if (room > 0) {
        const path: number[] = [];
        for (let n = at; n !== NONE; n = back[n]!) path.push(n);
        const going = Math.min(left, room);
        routes.push({ count: going, time, path: path.reverse() });
        left -= going;
        open -= room;
        if (!left || !open) break search;
      }
      const leaves = time + now[at]!;
      if (leaves > limit) continue;
      for (let e = first[at]!, end = first[at + 1]!; e < end; e++) {
        if (!hasCar && needsCar[e]) continue;
        const arrives = leaves + extra[e]!;
        const other = to[e]!;
        if (arrives <= limit && arrives < best[other]!) arrive(other, arrives, at);
      }
    }
  finish();
  return { routes, left };
}

/** 1 for every node from which people can reach some place with room. It looks from all places at once, backward. */
export function withinReach(
  net: Network,
  places: Places,
  limit: number,
  hasCar = true,
  /** Only places with this much room. */
  least = Number.MIN_VALUE,
): Uint8Array {
  const { first, to, extra, needsCar, now } = net;
  const reach = new Uint8Array(SIZE * LAYERS);
  begin(limit);
  for (let at = 0; at < reach.length; at++) if (places.room[at]! >= least) arrive(at, 0, NONE);
  for (let time = 0; time <= limit; time++)
    for (let entry = head[time]!; entry !== NONE; entry = following[entry]!) {
      const at = queued[entry]!;
      if (best[at] !== time) continue;
      reach[at] = 1;
      for (let e = first[at]!, end = first[at + 1]!; e < end; e++) {
        if (!hasCar && needsCar[e]) continue;
        const other = to[e]!;
        const sooner = time + extra[e]! + now[other]!;
        if (sooner <= limit && sooner < best[other]!) arrive(other, sooner, at);
      }
    }
  finish();
  return reach;
}

/**
 * How many people would come to `door`, as far as `enough`. `come` says how many of those at a node would, if it takes them
 * this long. It looks backward from the door, and changes nothing.
 */
export function comersTo(
  net: Network,
  door: number,
  hasCar: boolean,
  limit: number,
  enough: number,
  come: (at: number, time: number) => number,
): number {
  const { first, to, extra, needsCar, now } = net;
  let comers = 0;
  begin(limit);
  arrive(door, 0, NONE);
  search: for (let time = 0; time <= limit; time++)
    for (let entry = head[time]!; entry !== NONE; entry = following[entry]!) {
      const at = queued[entry]!;
      if (best[at] !== time) continue;
      comers += come(at, time);
      if (comers >= enough) break search;
      for (let e = first[at]!, end = first[at + 1]!; e < end; e++) {
        if (!hasCar && needsCar[e]) continue;
        const other = to[e]!;
        const sooner = time + extra[e]! + now[other]!;
        if (sooner <= limit && sooner < best[other]!) arrive(other, sooner, at);
      }
    }
  finish();
  return comers;
}
