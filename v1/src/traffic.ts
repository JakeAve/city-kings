// Who travels where, and how full that makes the roads. No DOM, no canvas, no Svelte. Worked out from what is on the map each
// time and never saved, so it can't disagree with it, and the map answers as soon as something is built.

import {
  HOLDS,
  JAM_POWER,
  MAIN_ROAD,
  ROAD_CARRIES,
  ROAD_REACH,
  SLOWEST_ROAD,
  TO_SHOPS,
  TRIP_PARTS,
  TRIPS_PER_JOB,
  TRIPS_SPARE,
} from "./balance";
import { isRoad, isZone, type City, type Zone } from "./city";

/** How a lot is joined to the rest: no road near it, roads that don't lead to where its people go or come from, or fine. */
export const [NO_ROAD, NO_WAY, JOINED] = [0, 1, 2];

export type Traffic = {
  /** For each lot of road, how many trips a day go over it to Shops, and to Works. */
  toShops: Float64Array;
  toWorks: Float64Array;
  /** For each lot of road, the part of what it carries that is in use. Above 1 it is jammed. */
  full: Float64Array;
  /** For each zoned lot, one of the three above. */
  reach: Uint8Array;
  /** How many lots of each zone have a road near enough. */
  near: Record<Zone, number>;
  /** How long a trip from a Homes lot takes, or one to a Shops or Works lot, on average. 0 if nobody makes one. */
  minutes: Float64Array;
  /** The same trips if the roads were empty. */
  empty: Float64Array;
  /** For each lot, 1 if it is Homes with people whose trips go over this lot of road. */
  usersOf: (road: number) => Uint8Array;
};

/** Every lot a road can be on for it to reach the lot in the middle, nearest first, as columns and rows from it. */
const AROUND = Int32Array.from(
  Array.from({ length: (2 * ROAD_REACH + 1) ** 2 }, (_, at) => {
    const across = 2 * ROAD_REACH + 1;
    return [(at % across) - ROAD_REACH, Math.floor(at / across) - ROAD_REACH] as const;
  })
    .sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2 || a[1] - b[1] || a[0] - b[0])
    .flat(),
);

/** Times are whole tenths of a minute while routes are being found. */
const TENTHS = 10;
/** Further than any road can be from another. */
const UNREACHED = 2 ** 30;
/** More than the slowest road takes, in tenths, and a power of 2. */
const BUCKETS = 256;
/** Which bit says that a joined up part of the roads has people near it, or Shops, or Works. */
const PEOPLE = 1;
const JOBS = [2, 4] as const;

/** What part of the people in Homes go to Shops, and to Works. */
const PART_TO = [TO_SHOPS, 1 - TO_SHOPS] as const;

/** One part of the trips to one kind of place, as they went. Roads are numbered, and `order` has those nearest to it first. */
type Run = {
  order: Int32Array;
  reached: number;
  /** For each road, the next one on the way, or -1 where the trip ends. */
  next: Int32Array;
  /** How many trips begin at each road. */
  begin: Float64Array;
};

/**
 * Some of the people in Homes travel to Shops and the rest to Works, by the quickest roads to the nearest with room. They set
 * out in a few equal parts, and each part sees how full the ones before it left the roads and the places. So they share roads
 * that are about as quick instead of all taking one.
 *
 * It walks outwards from all the places at once, as power does from its plants, and then adds up the trips from the
 * farthest road inwards. That takes the same time however many people there are.
 */
export function trafficOf(city: City): Traffic {
  const { width, height, tiles, sizes } = city;
  const lots = tiles.length;

  // Only roads matter from here on, so they get numbers of their own.
  const numbers = new Int32Array(lots).fill(-1);
  const places = new Int32Array(lots);
  let roads = 0;
  for (let at = 0; at < lots; at++)
    if (isRoad(tiles[at]!)) {
      numbers[at] = roads;
      places[roads++] = at;
    }
  /** The four roads beside each one, or -1. */
  const beside = new Int32Array(roads * 4).fill(-1);
  const carries = new Float64Array(roads);
  for (let road = 0; road < roads; road++) {
    const at = places[road]!;
    const col = at % width;
    carries[road] = ROAD_CARRIES * (tiles[at] === "main" ? MAIN_ROAD : 1);
    if (col > 0) beside[road * 4] = numbers[at - 1]!;
    if (col < width - 1) beside[road * 4 + 1] = numbers[at + 1]!;
    if (at >= width) beside[road * 4 + 2] = numbers[at - width]!;
    if (at < lots - width) beside[road * 4 + 3] = numbers[at + width]!;
  }

  /** Which joined up part of the roads each one is in. */
  const parts = new Int32Array(roads).fill(-1);
  const queue = new Int32Array(roads);
  let partCount = 0;
  for (let first = 0; first < roads; first++) {
    if (parts[first] !== -1) continue;
    let [from, to] = [0, 1];
    queue[0] = first;
    parts[first] = partCount;
    while (from < to) {
      const road = queue[from++]!;
      for (let side = road * 4; side < road * 4 + 4; side++) {
        const other = beside[side]!;
        if (other < 0 || parts[other] !== -1) continue;
        parts[other] = partCount;
        queue[to++] = other;
      }
    }
    partCount++;
  }

  /** The road at the lot that is this far into `AROUND` from a lot, or -1. */
  const roadAt = (col: number, row: number, step: number) => {
    const x = col + AROUND[step]!;
    const y = row + AROUND[step + 1]!;
    return x < 0 || y < 0 || x >= width || y >= height ? -1 : numbers[y * width + x]!;
  };

  // What each part has near it. With one part everything there is near it.
  const has = new Uint8Array(partCount);
  let anywhere = 0;
  if (partCount > 1)
    for (let at = 0; at < lots; at++) {
      if (!sizes[at]) continue;
      const bit = tiles[at] === "homes" ? PEOPLE : JOBS[tiles[at] === "shops" ? 0 : 1];
      const col = at % width;
      const row = (at - col) / width;
      for (let step = 0; step < AROUND.length; step += 2) {
        const road = roadAt(col, row, step);
        if (road < 0) continue;
        has[parts[road]!]! |= bit;
        anywhere |= bit;
      }
    }

  /** The nearest road of each part near a lot that has any of these. */
  const doorsOf = (col: number, row: number, bit: number) => {
    const found: number[] = [];
    for (let step = 0; step < AROUND.length; step += 2) {
      const road = roadAt(col, row, step);
      if (road < 0 || !(has[parts[road]!]! & bit)) continue;
      if (!found.some((each) => parts[each] === parts[road])) found.push(road);
    }
    return found;
  };

  // Each lot uses the nearest road, but one that leads somewhere before one that doesn't.
  const doors = new Int32Array(lots).fill(-1);
  /** The same for Homes, for trips to Shops and to Works. These differ only where one road leads to no Shops, or no Works. */
  const ways = [new Int32Array(lots), new Int32Array(lots)] as const;
  const reach = new Uint8Array(lots);
  const near = { homes: 0, shops: 0, works: 0 };
  /** For Shops, then Works: the trips still to be made from each road, and how many more its jobs have room for. */
  const waiting = [new Float64Array(roads), new Float64Array(roads)] as const;
  const room = [new Float64Array(roads), new Float64Array(roads)] as const;
  /** The trips to Shops and to Works, and the room there, by joined up part of the roads. */
  const going = [new Float64Array(partCount), new Float64Array(partCount)] as const;
  const jobs = [new Float64Array(partCount), new Float64Array(partCount)] as const;
  for (let at = 0; at < lots; at++) {
    const zone = tiles[at]!;
    if (!isZone(zone)) continue;
    const col = at % width;
    const row = (at - col) / width;
    const other = zone === "homes" ? JOBS[0] | JOBS[1] : PEOPLE;
    // If there are none in the whole city, a road isn't what is missing.
    const needs = anywhere & other;
    let door = -1;
    for (let step = 0; step < AROUND.length; step += 2) {
      const road = roadAt(col, row, step);
      if (road < 0) continue;
      if (door < 0) door = road;
      if (needs && !(has[parts[road]!]! & other)) continue;
      door = road;
      reach[at] = JOINED;
      break;
    }
    if (door < 0) continue;
    near[zone]++;
    doors[at] = door;
    if (!reach[at]) {
      reach[at] = NO_WAY;
      continue;
    }
    const holds = HOLDS[zone][sizes[at]!]!;
    if (zone === "homes") {
      for (const kind of [0, 1] as const) {
        const way = (needs ? doorsOf(col, row, JOBS[kind])[0] : undefined) ?? door;
        const many = holds * PART_TO[kind];
        ways[kind][at] = way;
        waiting[kind][way]! += many;
        going[kind][parts[way]!]! += many;
      }
    } else {
      const kind = zone === "shops" ? 0 : 1;
      // Homes on every road near enough count on it, also where those roads don't join.
      const all = needs && holds ? doorsOf(col, row, other) : [door];
      for (const each of all) {
        const share = (holds * TRIPS_PER_JOB) / all.length;
        room[kind][each]! += share;
        jobs[kind][parts[each]!]! += share;
      }
    }
  }
  /** Where the trips to each kind can end. Where a joined up part of the roads is short of jobs, each takes more people. */
  const ends = room.map((spaces, kind) => {
    const found: number[] = [];
    for (let road = 0; road < roads; road++) {
      if (!spaces[road]) continue;
      const part = parts[road]!;
      spaces[road]! *= Math.max(1, (going[kind]![part]! / jobs[kind]![part]!) * TRIPS_SPARE);
      found.push(road);
    }
    return found;
  });

  const trips = [new Float64Array(roads), new Float64Array(roads)] as const;
  /** How long each road takes now, in tenths of a minute. */
  const slow = new Int32Array(roads);
  const slowDown = () => {
    for (let road = 0; road < roads; road++) {
      const full = (trips[0][road]! + trips[1][road]!) / carries[road]!;
      slow[road] = Math.round(TENTHS * Math.min(SLOWEST_ROAD, 1 + full ** JAM_POWER));
    }
  };

  // Used by every walk, because making them anew would take a big map a lot of time.
  const far = new Int32Array(roads);
  const end = new Int32Array(roads);
  const passing = new Float64Array(roads);
  // Roads by how far they are, in a ring of lists that each road can leave from the middle of.
  const heads = new Int32Array(BUCKETS);
  const after = new Int32Array(roads);
  const before = new Int32Array(roads);

  function send(kind: 0 | 1, part: number): Run {
    const order = new Int32Array(roads);
    const next = new Int32Array(roads);
    const begin = new Float64Array(roads);
    const [left, spaces, over] = [waiting[kind], room[kind], trips[kind]];
    far.fill(UNREACHED);
    heads.fill(-1);
    let queued = 0;
    const put = (road: number, time: number, to: number) => {
      const ahead = before[road]!;
      const behind = after[road]!;
      if (far[road] === UNREACHED) queued++;
      else {
        if (ahead >= 0) after[ahead] = behind;
        else heads[far[road]! % BUCKETS] = behind;
        if (behind >= 0) before[behind] = ahead;
      }
      far[road] = time;
      next[road] = to;
      const head = heads[time % BUCKETS]!;
      after[road] = head;
      before[road] = -1;
      if (head >= 0) before[head] = road;
      heads[time % BUCKETS] = road;
    };
    // Where everywhere they can get to is full they go to the nearest anyway, so everyone arrives somewhere.
    const open = new Uint8Array(partCount);
    for (const road of ends[kind]!) if (spaces[road]! >= 1) open[parts[road]!] = 1;
    for (const road of ends[kind]!)
      if (spaces[road]! >= 1 || !open[parts[road]!]) put(road, slow[road]!, -1);
    let reached = 0;
    for (let time = 0; queued; time++)
      for (let road = heads[time % BUCKETS]!; road >= 0; road = heads[time % BUCKETS]!) {
        const behind = after[road]!;
        heads[time % BUCKETS] = behind;
        if (behind >= 0) before[behind] = -1;
        queued--;
        order[reached++] = road;
        for (let side = road * 4; side < road * 4 + 4; side++) {
          const other = beside[side]!;
          if (other >= 0 && time + slow[other]! < far[other]!)
            put(other, time + slow[other]!, road);
        }
      }

    passing.fill(0);
    for (let at = reached - 1; at >= 0; at--) {
      const road = order[at]!;
      begin[road] = left[road]! / (TRIP_PARTS - part);
      left[road]! -= begin[road]!;
      passing[road]! += begin[road]!;
      over[road]! += passing[road]!;
      if (next[road]! >= 0) passing[next[road]!]! += passing[road]!;
      // A place can get more than it has room for, and then the next part goes elsewhere.
      else spaces[road] = Math.max(0, spaces[road]! - passing[road]!);
    }
    return { order, reached, next, begin };
  }

  const runs: Run[] = [];
  for (let part = 0; part < TRIP_PARTS; part++)
    for (const kind of [0, 1] as const) {
      slowDown();
      runs.push(send(kind, part));
    }
  slowDown();

  // How long the trips to Shops and those to Works took once everyone was on the road: added up by where they begin, and by
  // where they end.
  const sums = () =>
    [0, 1].map(() => ({
      count: new Float64Array(roads),
      spent: new Float64Array(roads),
      walked: new Float64Array(roads),
    }));
  const [from, to] = [sums(), sums()];
  /** The time and the steps from each road, now those of the last part to Shops and to Works. 0 where there is no way. */
  const times = [new Float64Array(roads), new Float64Array(roads)];
  const steps = [new Float64Array(roads), new Float64Array(roads)];
  runs.forEach(({ order, reached, next, begin }, which) => {
    const kind = which % 2;
    const [time, step] = [times[kind]!, steps[kind]!];
    for (let at = 0; at < reached; at++) {
      const road = order[at]!;
      const on = next[road]!;
      time[road] = slow[road]! / TENTHS + (on < 0 ? 0 : time[on]!);
      step[road] = 1 + (on < 0 ? 0 : step[on]!);
      const place = (end[road] = on < 0 ? road : end[on]!);
      const many = begin[road]!;
      if (!many) continue;
      for (const [sum, where] of [
        [from[kind]!, road],
        [to[kind]!, place],
      ] as const) {
        sum.count[where]! += many;
        sum.spent[where]! += many * time[road]!;
        sum.walked[where]! += many * step[road]!;
      }
    }
  });
  const minutes = new Float64Array(lots);
  const empty = new Float64Array(lots);
  for (let at = 0; at < lots; at++) {
    if (reach[at] !== JOINED) continue;
    if (tiles[at] !== "homes") {
      const { count, spent, walked } = to[tiles[at] === "shops" ? 0 : 1]!;
      const many = count[doors[at]!]!;
      if (!many) continue;
      minutes[at] = spent[doors[at]!]! / many;
      empty[at] = walked[doors[at]!]! / many;
      continue;
    }
    let share = 0;
    for (const kind of [0, 1] as const) {
      const way = ways[kind][at]!;
      if (!steps[kind]![way]) continue;
      const { count, spent, walked } = from[kind]!;
      // Where nobody lives yet, it is how long their trips would take.
      const many = count[way]!;
      share += PART_TO[kind];
      minutes[at]! += PART_TO[kind] * (many ? spent[way]! / many : times[kind]![way]!);
      empty[at]! += PART_TO[kind] * (many ? walked[way]! / many : steps[kind]![way]!);
    }
    if (!share) continue;
    minutes[at]! /= share;
    empty[at]! /= share;
  }

  const [toShops, toWorks, full] = [0, 0, 0].map(() => new Float64Array(lots)) as [
    Float64Array,
    Float64Array,
    Float64Array,
  ];
  for (let road = 0; road < roads; road++) {
    const at = places[road]!;
    toShops[at] = trips[0][road]!;
    toWorks[at] = trips[1][road]!;
    full[at] = (toShops[at]! + toWorks[at]!) / carries[road]!;
  }

  const usersOf = (road: number) => {
    const used = [new Uint8Array(roads), new Uint8Array(roads)] as const;
    runs.forEach(({ order, reached, next, begin }, which) => {
      const over = new Uint8Array(roads);
      for (let at = 0; at < reached; at++) {
        const from = order[at]!;
        over[from] = places[from] === road || (next[from]! >= 0 && over[next[from]!]) ? 1 : 0;
        if (over[from] && begin[from]) used[which % 2]![from] = 1;
      }
    });
    return Uint8Array.from(tiles, (land, at) =>
      land === "homes" &&
      sizes[at] &&
      reach[at] === JOINED &&
      (used[0][ways[0][at]!] || used[1][ways[1][at]!])
        ? 1
        : 0,
    );
  };
  return { toShops, toWorks, full, reach, near, minutes, empty, usersOf };
}
