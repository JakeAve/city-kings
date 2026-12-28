import type { Rules } from "../balance";
import { WIDTH, xOf, yOf } from "./city";
import { CAR, layerOf, Layer, MINUTE, type Network, rideAt, tileOf } from "./network";

// How many people or jobs are in reach of a place is a sum over half a city, and thousands of places ask. So streets that
// hang together within a few tiles are one area, and these sums are made between areas. They are right within a few minutes.
// An area has roads of one speed only, or an avenue would be as slow as the side streets around it.

export interface Areas {
  /** The area of each place of the network, or -1. Trains, buses and ferries have areas of their own. */
  of: Int32Array;
  count: number;
  /** The ways from area `a` are at `first[a]` up to `first[a + 1]`: where to, how many tiles, and time on top. */
  first: Int32Array;
  to: Int32Array;
  tiles: Float32Array;
  extra: Uint16Array;
  isRide: Uint8Array;
  /** The block of each area. */
  block: Int32Array;
}

export function areasOf(net: Network, rules: Rules): Areas {
  const { area: across } = rules.trips;
  const { nodeAt, first: links, links: pairs, foot, line, car, time } = net;
  const size = nodeAt.length;
  const of = new Int32Array(size).fill(-1);
  const queue = new Int32Array(size);
  const blockAcross = Math.ceil(WIDTH / across);
  const blockOf = (n: number) => {
    const tile = tileOf(nodeAt[n]!);
    return Math.floor(yOf(tile) / across) * blockAcross + Math.floor(xOf(tile) / across);
  };
  const isCar = (n: number) => layerOf(nodeAt[n]!) === Layer.Car;
  const starts: number[] = [];
  const [midX, midY, blocks]: number[][] = [[], [], []];
  let end = 0;
  for (let n = 0; n < size; n++) {
    if (of[n] !== -1 || (!isCar(n) && line[n]! < 0)) continue;
    const area = starts.push(end) - 1;
    const [block, mine] = [blockOf(n), line[n]!];
    blocks!.push(block);
    let [x, y] = [0, 0];
    of[n] = area;
    queue[end++] = n;
    // The queue grows while it is read.
    for (let k = starts[area]!; k < end; k++) {
      const at = queue[k]!;
      const tile = tileOf(nodeAt[at]!);
      x += xOf(tile);
      y += yOf(tile);
      for (let e = links[at]!; e < links[at + 1]!; e += 2) {
        const to = pairs[e]!;
        if (pairs[e + 1]! >= CAR || of[to] !== -1 || line[to] !== mine) continue;
        if (mine < 0 && (!isCar(to) || time[to] !== time[n])) continue;
        if (blockOf(to) !== block) continue;
        of[to] = area;
        queue[end++] = to;
      }
    }
    midX!.push(x / (end - starts[area]!));
    midY!.push(y / (end - starts[area]!));
  }
  const count = starts.length;
  starts.push(end);
  for (const at of net.feet) if (car[at]! >= 0) of[at] = of[car[at]!]!;

  const first = new Int32Array(count + 1);
  const [to, tiles, extra]: number[][] = [[], [], []];
  const seen = new Int32Array(count).fill(-1);
  const isRide = new Uint8Array(count);
  for (let area = 0; area < count; area++) {
    const begin = to!.length;
    first[area] = begin;
    const look = (at: number) => {
      for (let e = links[at]!; e < links[at + 1]!; e += 2) {
        const other = of[pairs[e]!]!;
        if (other < 0 || other === area || pairs[e + 1]! >= CAR) continue;
        // People walk between two streets that cars don't connect, but not for long.
        if (line[at]! < 0 && line[pairs[e]!]! < 0 && !isCar(at)) continue;
        if (seen[other]! >= begin) {
          const known = seen[other]!;
          extra![known] = Math.min(extra![known]!, pairs[e + 1]!);
          continue;
        }
        const isApart = isRide[area]! !== (line[pairs[e]!]! >= 0 ? 1 : 0);
        const isFerry = rideAt(nodeAt[at]!) === "ferry";
        seen[other] = to!.length;
        to!.push(other);
        // A ferry crosses all its water at once.
        tiles!.push(
          isApart
            ? 0
            : isFerry
              ? 1
              : Math.abs(midX![area]! - midX![other]!) + Math.abs(midY![area]! - midY![other]!),
        );
        extra!.push(pairs[e + 1]!);
      }
    };
    isRide[area] = line[queue[starts[area]!]!]! >= 0 ? 1 : 0;
    for (let k = starts[area]!; k < starts[area + 1]!; k++) {
      look(queue[k]!);
      const street = foot[queue[k]!]!;
      if (street >= 0) look(street);
    }
  }
  first[count] = to!.length;
  return {
    of,
    count,
    first,
    to: Int32Array.from(to!),
    tiles: Float32Array.from(tiles!),
    extra: Uint16Array.from(extra!),
    isRide,
    block: Int32Array.from(blocks!),
  };
}

/** The sum of a number of each place over the places of each area. */
export function sumByArea({ of, count }: Areas, { feet }: Network, ...all: Float32Array[]) {
  const sums = new Float32Array(count);
  for (const at of feet) if (of[at]! >= 0) for (const each of all) sums[of[at]!]! += each[at]!;
  return sums;
}

/** Looks from one area after the other, with the traffic of now. */
export function lookAround(net: Network, areas: Areas, rules: Rules) {
  const { of, count, first, to, tiles, extra, isRide, block } = areas;
  const [pace, places, parking] = [1, 2, 3].map(() => new Float32Array(count)) as [
    Float32Array,
    Float32Array,
    Float32Array,
  ];
  for (let n = 0; n < of.length; n++) {
    const area = of[n]!;
    if (area < 0 || layerOf(net.nodeAt[n]!) === Layer.Foot) continue;
    pace[area]! += net.now[n]!;
    parking[area]! += net.parking[n]!;
    places[area]!++;
  }
  for (let area = 0; area < count; area++) {
    pace[area]! /= places[area]!;
    parking[area]! /= places[area]!;
  }
  /** The time from each area to the next, for each way in `to`. Every search uses all of them, so they are worked out once. */
  const takes = new Float64Array(to.length);
  for (let area = 0; area < count; area++)
    for (let e = first[area]!; e < first[area + 1]!; e++)
      takes[e] = Math.max(
        tiles[e]! ? 1 : 0,
        extra[e]! + (tiles[e]! * (pace[area]! + pace[to[e]!]!)) / 2,
      );
  const most = Math.round(rules.trips.workMinutes * MINUTE);
  const best = new Float32Array(count).fill(Infinity);
  const buckets: number[][] = Array.from({ length: most + 1 }, () => []);

  /** Calls `visit` for each area of streets within that time, with the time. */
  return (from: number, minutes: number, visit: (area: number, time: number) => void) => {
    const limit = Math.min(most, Math.round(minutes * MINUTE));
    const reached = [from];
    // Ways go from the middle of an area to the middle of the next. The first tile counts too.
    const start = Math.min(limit, Math.round(parking[from]! + pace[from]!));
    best[from] = start;
    buckets[start]!.push(from);
    for (let time = start; time <= limit; time++) {
      const bucket = buckets[time]!;
      for (const at of bucket) {
        if (Math.floor(best[at]!) !== time) continue;
        if (!isRide[at]) visit(at, time);
        for (let e = first[at]!; e < first[at + 1]!; e++) {
          const next = to[e]!;
          const arrives = time + takes[e]!;
          if (arrives > limit || arrives >= best[next]!) continue;
          // Nobody drives, rides and drives again. The other roads of the same block are near enough to walk.
          if (isRide[next] && !isRide[at] && block[at] !== block[from]) continue;
          if (best[next] === Infinity) reached.push(next);
          best[next] = arrives;
          buckets[Math.floor(arrives)]!.push(next);
        }
      }
      bucket.length = 0;
    }
    for (const at of reached) best[at] = Infinity;
  };
}
