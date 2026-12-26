import type { Rules } from "../balance";
import { type Route, SIZE } from "./city";

/** Every tile has one node on each layer: the node of tile `i` is `layer * SIZE + i`, so saved routes stay right when the network changes. */
export const Layer = {
  Car: 0,
  TrainAcross: 1,
  TrainDown: 2,
  Bus: 3,
  Foot: 4,
  Ferry: 5,
} as const;
export type Layer = (typeof Layer)[keyof typeof Layer];
const LAYERS = 6;
export const node = (layer: Layer, tile: number) => layer * SIZE + tile;
export const layerOf = (at: number): Layer => Math.floor(at / SIZE) as Layer;
export const tileOf = (at: number) => at % SIZE;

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
  extra: Uint8Array;
  needsCar: Uint8Array;
  /** Time to cross each node when empty, and now. */
  time: Uint8Array;
  now: Uint16Array;
  room: Float64Array;
  /** People a day. */
  load: Float64Array;
  jam: Rules["trips"]["jam"];
}

/** Collects what each system adds to the network. */
export class Links {
  readonly links: Link[] = [];
  readonly time = new Uint8Array(SIZE * LAYERS);
  readonly room = new Float64Array(SIZE * LAYERS).fill(Infinity);
  join(a: number, b: number, time = 0, needsCar = false) {
    this.links.push({ a, b, time, needsCar });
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
  const extra = new Uint8Array(to.length);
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

/** Puts the people of some routes on their way, or takes them off with -1. */
export function travel(net: Network, routes: Route[], sign: 1 | -1) {
  for (const { count, path } of routes)
    for (const at of path) {
      const load = (net.load[at]! += sign * count);
      const over = Math.max(0, load / net.room[at]! - net.jam.from);
      net.now[at] = Math.round(net.time[at]! * Math.min(net.jam.most, 1 + net.jam.slope * over));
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

const FAR = 65_535;
const best = new Uint16Array(SIZE * LAYERS).fill(FAR);
const back = new Int32Array(SIZE * LAYERS);

/** Looks outward from `door` until `count` people found a place with room, and gives their routes. It changes nothing. */
export function seek(
  net: Network,
  places: Float64Array,
  door: number,
  count: number,
  hasCar: boolean,
  limit: number,
): { routes: Route[]; left: number } {
  const { first, to, extra, needsCar, now } = net;
  const seen = [door];
  // Nodes by the time it takes to get there. Each list is made when first needed.
  const buckets: (number[] | undefined)[] = [[door]];
  const routes: Route[] = [];
  let left = count;
  best[door] = 0;
  back[door] = -1;
  search: for (let time = 0; time <= limit; time++) {
    const bucket = buckets[time];
    if (!bucket) continue;
    for (const at of bucket) {
      if (best[at] !== time) continue;
      const room = places[at]!;
      if (room >= 1) {
        const path: number[] = [];
        for (let n = at; n >= 0; n = back[n]!) path.push(n);
        const going = Math.min(left, room);
        routes.push({ count: going, time, path: path.reverse() });
        left -= going;
        if (left <= 0) break search;
      }
      const leaves = time + now[at]!;
      if (leaves > limit) continue;
      for (let e = first[at]!, end = first[at + 1]!; e < end; e++) {
        if (!hasCar && needsCar[e]) continue;
        const other = to[e]!;
        const arrives = leaves + extra[e]!;
        if (arrives > limit || arrives >= best[other]!) continue;
        if (best[other] === FAR) seen.push(other);
        best[other] = arrives;
        back[other] = at;
        (buckets[arrives] ??= []).push(other);
      }
    }
  }
  for (const at of seen) best[at] = FAR;
  return { routes, left };
}
