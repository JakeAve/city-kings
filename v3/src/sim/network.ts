import type { Rules } from "../balance";
import { HEIGHT, SIZE, WIDTH } from "./city";
import type { Stretches } from "./stretches";

/** Every tile has one node on each layer: the node of tile `i` is `layer * SIZE + i`, so what is saved stays right when the network changes. */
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

/** What people stream over: the places of a network, or its stretches in a big city. See `stretches.ts`. */
export interface Ways {
  /** The node at each place. */
  nodeAt: Int32Array;
  /** The links of place `n` are at `first[n]` up to `first[n + 1]`. Each is two numbers: where it leads, and the time that takes, with `CAR`. */
  first: Int32Array;
  links: Int32Array;
  /** The links to trains and ferries come first, up to `ridesTo[n]`. Who parks goes on by one of these, or stays. */
  ridesTo: Int32Array;
  /** All places on foot, which is where homes and jobs are. */
  feet: Int32Array;
  /**
   * On a street by car: its place on foot, or -1, and the time to park. On foot: the place by car, or -1. A long stretch
   * has more than one place on foot: from each `nextFoot` gives the next one, or -1.
   */
  foot: Int32Array;
  nextFoot: Int32Array;
  car: Int32Array;
  parking: Uint16Array;
  /** What people can ride without changing, by its number, or -1. See `lines.ts`. */
  line: Int32Array;
  /** All places with a line. */
  rides: Int32Array;
  /** Time to cross each place now. */
  now: Uint16Array;
  /** How much of that people save on average who begin or end there. 0 for one tile, and near half for a long stretch. */
  slack: Uint16Array;
  mostSlack: number;
}
/** What people can go through. Only nodes with links have a place in it, one after the other: about one in twenty. */
export interface Network extends Ways {
  /** The place of each node, or -1. */
  placeOf: Int32Array;
  /** Time to cross each place when empty. */
  time: Uint16Array;
  /** People a day: how many it has room for, and how many come. */
  room: Float32Array;
  load: Float32Array;
  jam: Rules["trips"]["jam"];
  /** A number that is another one when anything about the ways has changed. */
  mark: number;
  /** Only where people stream over stretches. */
  stretches?: Stretches;
}
/** The time a link takes, and this bit if it needs a car. */
export const CAR = 1 << 16;

/** Collects what each system adds to the network. */
export class Links {
  /** Three numbers each: two nodes, and the time that takes on top of the nodes themselves. With `CAR`, the first is where the car is. */
  readonly links: number[] = [];
  /** Nodes that one vehicle goes between, so people stay in it. They make the lines: see `lines.ts`. */
  readonly rides: [number, number][] = [];
  /** Where people walk from one stop to another without paying again. */
  readonly changes: [number, number][] = [];
  /** Three numbers each: a node, the time to cross it, and its room. */
  readonly crossed: number[] = [];
  join(a: number, b: number, time = 0, needsCar = false) {
    if (time >= CAR) throw new Error("A way in the network takes too long");
    this.links.push(a, b, needsCar ? time | CAR : time);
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
    this.crossed.push(at, time, room);
  }
}

const NONE = -1;
const BLOCK = 8;
/** `lines` are the nodes of each line. */
export function buildNetwork(
  { links, crossed }: Links,
  jam: Network["jam"],
  lines: readonly number[][] = [],
): Network {
  const placeOf = new Int32Array(SIZE * LAYERS);
  for (let n = 0; n < links.length; n += 3) {
    placeOf[links[n]!]!++;
    placeOf[links[n + 1]!]!++;
  }
  // Block by block, so that places near each other on the map are also near each other in memory.
  const [nodes, counts]: number[][] = [[], []];
  const place = (i: number) => {
    for (let at = i; at < SIZE * LAYERS; at += SIZE) {
      const count = placeOf[at]!;
      placeOf[at] = count ? nodes!.push(at) - 1 : NONE;
      if (count) counts!.push(count);
    }
  };
  for (let top = 0; top < HEIGHT; top += BLOCK)
    for (let left = 0; left < WIDTH; left += BLOCK)
      for (let y = top; y < Math.min(HEIGHT, top + BLOCK); y++)
        for (let x = left; x < Math.min(WIDTH, left + BLOCK); x++) place(y * WIDTH + x);
  const nodeAt = Int32Array.from(nodes!);
  const size = nodeAt.length;
  const first = new Int32Array(size + 1);
  for (let n = 0; n < size; n++) first[n + 1] = first[n]! + 2 * counts![n]!;
  const next = first.slice();
  const pairs = new Int32Array(first[size]!);
  const add = (a: number, b: number, cost: number) => {
    const at = next[a]!;
    next[a] = at + 2;
    pairs[at] = b;
    pairs[at + 1] = cost;
  };
  const isFar = Uint8Array.from(nodeAt, (at) => {
    const ride = rideAt(at);
    return ride === "metro" || ride === "ferry" ? 1 : 0;
  });
  const [foot, car] = [new Int32Array(size).fill(NONE), new Int32Array(size).fill(NONE)];
  const parking = new Uint16Array(size);
  let ridesTo = next;
  // Who parks goes on by train or ferry, so those come first. To a bus people walk from home.
  for (const isFirst of [true, false]) {
    for (let n = 0; n < links.length; n += 3) {
      const [a, b, cost] = [placeOf[links[n]!]!, placeOf[links[n + 1]!]!, links[n + 2]!];
      if ((isFar[a] || isFar[b] ? true : false) !== isFirst) continue;
      add(a, b, cost);
      add(b, a, cost);
      if (cost < CAR) continue;
      [foot[a], car[b]] = [b, a];
      parking[a] = cost - CAR;
    }
    if (isFirst) ridesTo = next.slice(0, size);
  }
  const line = new Int32Array(size).fill(NONE);
  lines.forEach((all, n) => {
    for (const at of all) if (placeOf[at]! >= 0) line[placeOf[at]!] = n;
  });
  const time = new Uint16Array(size);
  const room = new Float32Array(size).fill(Infinity);
  for (let n = 0; n < crossed.length; n += 3) {
    const at = placeOf[crossed[n]!]!;
    if (at < 0) continue;
    time[at] = crossed[n + 1]!;
    room[at] = crossed[n + 2]!;
  }
  let mark = 1;
  for (const all of [nodeAt, pairs, time])
    for (let n = 0; n < all.length; n++) mark = (Math.imul(mark, 0x01000193) ^ all[n]!) >>> 0;
  return {
    mark,
    placeOf,
    nodeAt,
    first,
    links: pairs,
    ridesTo,
    feet: Int32Array.from(nodeAt.keys()).filter((n) => layerOf(nodeAt[n]!) === Layer.Foot),
    foot,
    nextFoot: new Int32Array(size).fill(NONE),
    car,
    parking,
    line,
    rides: Int32Array.from(line.keys()).filter((n) => line[n]! >= 0),
    time,
    now: time.slice(),
    slack: new Uint16Array(size),
    mostSlack: 0,
    room,
    load: new Float32Array(size),
    jam,
  };
}

/** The people at a node, and how many it has room for. */
export const loadAt = ({ placeOf, load }: Network, at: number) => load[placeOf[at]!] ?? 0;
export const roomAt = ({ placeOf, room }: Network, at: number) => room[placeOf[at]!] ?? Infinity;
/** The place on foot of a street. */
export const footOf = ({ placeOf }: Network, street: number) => placeOf[node(Layer.Foot, street)]!;

/** The time to cross each place with the people who are on it now. */
export function slowDown({ now, time, load, room, jam, nodeAt, placeOf, rides }: Network) {
  for (let n = 0; n < now.length; n++) {
    const over = load[n]! / room[n]! - jam.from;
    now[n] = over > 0 ? Math.round(time[n]! * Math.min(jam.most, 1 + jam.slope * over)) : time[n]!;
  }
  // A bus waits as long as the cars around it.
  for (const n of rides) {
    if (rideAt(nodeAt[n]!) !== "bus") continue;
    const cars = placeOf[tileOf(nodeAt[n]!)]!;
    if (cars >= 0) now[n]! += now[cars]! - time[cars]!;
  }
}

/** The same network, where each link between two nodes takes this much longer, but never less than no time. */
export function withLonger(net: Network, more: (a: number, b: number) => number): Network {
  const longer = <Net extends Ways>(net: Net): Net => ({ ...net, links: longerLinks(net, more) });
  const { stretches } = net;
  return {
    ...longer(net),
    ...(stretches && { stretches: { ...stretches, ways: longer(stretches.ways) } }),
  };
}
function longerLinks({ nodeAt, first, links: from }: Ways, more: (a: number, b: number) => number) {
  const links = from.slice();
  nodeAt.forEach((at, n) => {
    for (let e = first[n]!; e < first[n + 1]!; e += 2)
      links[e + 1] = Math.max(0, links[e + 1]! + more(at, nodeAt[links[e]!]!));
  });
  return links;
}
/** The nodes that people can go to from this one. */
export function nextNodes({ placeOf, nodeAt, first, links }: Network, at: number): number[] {
  const found: number[] = [];
  const here = placeOf[at]!;
  if (here < 0) return found;
  for (let e = first[here]!; e < first[here + 1]!; e += 2) found.push(nodeAt[links[e]!]!);
  return found;
}

/** No time is this long. */
export const FAR = 65_535;
