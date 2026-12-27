import type { Rules } from "../balance";
import { type City, SIZE, Stop, Track, Use, xOf, yOf } from "./city";
import { Layer, layerOf, node, tileOf } from "./network";
import { streetsNear, trackUpkeep } from "./transit";
import { sizeOf } from "./trips";
import type { Layout, Life } from "./world";

/** What you can ride without changing. */
export interface Line {
  /** For people, from where it runs. Only a second line in the same row or column can change it, so it is no key. */
  name: string;
  rail: number;
  subway: number;
  stations: number;
  /** The lines people can change to at its stations. */
  changes: string[];
  /** People a day, to work and to Shops. Someone who changes counts on both lines. */
  riders: number;
  /** Dollars a month: the fares of those whose trip begins here, and upkeep. What two lines share is paid by the first. */
  brings: number;
  costs: number;
  /** Why nobody rides it, or null. */
  why: string | null;
}
export interface BusyStation {
  x: number;
  y: number;
  lines: string[];
  /** People a day who get on, get off or change. */
  users: number;
}
/** Who can walk to a station, or could if it were built. */
export interface Serves {
  /** Streets in reach. The people and jobs are those of the lots at these streets. */
  streets: number;
  lots: number;
  people: number;
  jobs: number;
}
interface Lines {
  lines: Line[];
  /** By node of the network: its line, or -1. */
  lineAt: Int16Array;
  /** By tile. */
  users: Float64Array;
}

const NONE = -1;
/** Of the busiest stations, this many are in the report. */
const BUSIEST = 5;
const hasStation = (city: City, i: number) => (city.stops[i]! & Stop.Station) !== 0;

/** The nodes of each line: everything that one ride after another connects. */
function findLines(rides: Layout["rides"]): number[][] {
  const next = new Map<number, number[]>();
  for (const [a, b] of rides) {
    next.set(a, [...(next.get(a) ?? []), b]);
    next.set(b, [...(next.get(b) ?? []), a]);
  }
  const seen = new Set<number>();
  const found: number[][] = [];
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    seen.add(start);
    const line = [start];
    // The list grows while it is read.
    for (const at of line)
      for (const to of next.get(at)!)
        if (!seen.has(to)) {
          seen.add(to);
          line.push(to);
        }
    found.push(line);
  }
  return found;
}

/** The row or column that a line follows most. */
function nameOf(tiles: number[]): string {
  const counts = new Map<string, number>();
  for (const i of tiles)
    for (const name of [`Metro row ${yOf(i)}`, `Metro column ${xOf(i)}`])
      counts.set(name, (counts.get(name) ?? 0) + 1);
  let [best, most] = ["", 0];
  for (const [name, count] of counts) if (count > most) [best, most] = [name, count];
  return best;
}

function whyEmpty(city: City, rules: Rules, stations: number[]): string | null {
  if (!stations.length) return "It has no station, so nobody can get on";
  if (stations.length === 1) return "It has only one station, so there is nowhere to go";
  const open = stations.filter((i) => streetsNear(city, i, rules.transit.station.reach).length);
  if (open.length < 2)
    return `Fewer than two of its stations have a street within ${rules.transit.station.reach} tiles`;
  return null;
}

// Only made when somebody asks, and kept as long as the traffic it comes from.
const known = new WeakMap<Life["traffic"], Lines>();

export function linesOf(city: City, rules: Rules, { rides }: Layout, { traffic }: Life): Lines {
  const before = known.get(traffic);
  if (before) return before;
  const lineAt = new Int16Array(SIZE * Object.keys(Layer).length).fill(NONE);
  const users = new Float64Array(SIZE);
  const names = new Map<string, number>();
  const isPaid = new Set<number>();
  const lines = findLines(rides).map((nodes, n): Line => {
    for (const at of nodes) lineAt[at] = n;
    const tiles = [...new Set(nodes.map(tileOf))];
    const stations = tiles.filter((i) => hasStation(city, i));
    const base = nameOf(tiles);
    const same = (names.get(base) ?? 0) + 1;
    names.set(base, same);
    const own = tiles.filter((i) => !isPaid.has(i));
    for (const i of own) isPaid.add(i);
    return {
      name: same > 1 ? `${base}, ${same}` : base,
      rail: tiles.filter((i) => city.track[i] === Track.Rail).length,
      subway: tiles.filter((i) => city.track[i] === Track.Subway).length,
      stations: stations.length,
      changes: [],
      riders: 0,
      brings: 0,
      costs: own.reduce((sum, i) => sum + trackUpkeep(city, rules, i), 0) / 12,
      why: whyEmpty(city, rules, stations),
    };
  });
  for (let i = 0; i < SIZE; i++) {
    if (!hasStation(city, i)) continue;
    const here = linesAt(lineAt, i);
    for (const a of here)
      for (const b of here)
        if (a !== b && !lines[a]!.changes.includes(lines[b]!.name))
          lines[a]!.changes.push(lines[b]!.name);
  }

  for (const trips of [city.work, city.shop])
    for (const { routes } of trips.values())
      for (const { count, path } of routes) {
        let on = NONE;
        let hasPaid = false;
        const ridden: number[] = [];
        for (let n = 0; n < path.length; n++) {
          const at = path[n]!;
          const line = lineAt[at]!;
          const layer = layerOf(at);
          if (!hasPaid && layer !== Layer.Car && layer !== Layer.Foot) {
            hasPaid = true;
            if (line !== NONE) lines[line]!.brings += ((count / 1000) * city.fare) / 12;
          }
          if (line === on) continue;
          // Getting off happens at the last tile of the ride, and the others at the first.
          users[tileOf(line === NONE ? path[n - 1]! : at)]! += count;
          on = line;
          if (line === NONE || ridden.includes(line)) continue;
          ridden.push(line);
          lines[line]!.riders += count;
        }
      }
  for (const line of lines)
    if (!line.riders) line.why ??= "Nobody gets anywhere sooner with it than another way";
    else line.why = null;
  const found = { lines, lineAt, users };
  known.set(traffic, found);
  return found;
}

/** The lines on a tile. The first of all pays for it. */
export function linesAt(lineAt: Int16Array, i: number): number[] {
  const all = [Layer.TrainAcross, Layer.TrainDown].map((layer) => lineAt[node(layer, i)]!);
  return [...new Set(all)].filter((line) => line !== NONE);
}

export function busiestOf(city: City, { lines, lineAt, users }: Lines): BusyStation[] {
  return [...users.keys()]
    .filter((i) => hasStation(city, i) && users[i]! > 0)
    .sort((a, b) => users[b]! - users[a]! || a - b)
    .slice(0, BUSIEST)
    .map((i) => ({
      x: xOf(i),
      y: yOf(i),
      lines: linesAt(lineAt, i).map((n) => lines[n]!.name),
      users: users[i]!,
    }));
}

/** Who can walk to a station on this tile. */
export function servesOf(city: City, rules: Rules, layout: Layout, i: number): Serves {
  const near = new Set(streetsNear(city, i, rules.transit.station.reach).map(({ tile }) => tile));
  const serves: Serves = { streets: near.size, lots: 0, people: 0, jobs: 0 };
  for (const lot of layout.streets.lots) {
    if (!near.has(layout.streets.door[lot]!)) continue;
    serves.lots++;
    serves[city.use[lot] === Use.Homes ? "people" : "jobs"] += sizeOf(city, rules, lot);
  }
  for (const { door, jobs } of layout.firms) if (near.has(door)) serves.jobs += jobs;
  return serves;
}

/** The metro on one tile. */
export interface TrackInfo {
  lines: string[];
  /** People a day who ride over it. */
  riders: number;
  /** Why nobody rides or changes here, or null. */
  why: string | null;
  station: ({ users: number } & Serves) | null;
}
export function trackAt(
  city: City,
  rules: Rules,
  layout: Layout,
  life: Life,
  i: number,
): TrackInfo | null {
  if (city.track[i] === Track.None) return null;
  const { lines, lineAt, users } = linesOf(city, rules, layout, life);
  const here = linesAt(lineAt, i).map((n) => lines[n]!);
  const station = hasStation(city, i) ? servesOf(city, rules, layout, i) : null;
  const [across, down] = [Layer.TrainAcross, Layer.TrainDown].map(
    (layer) => layout.net.load[node(layer, i)]!,
  ) as [number, number];
  const why =
    here.length > 1 && !station
      ? "Lines cross here without a station, so nobody can change"
      : station && !station.streets
        ? `There is no street within ${rules.transit.station.reach} tiles, so nobody can get in`
        : (here.find((line) => line.why)?.why ?? null);
  return {
    lines: here.map(({ name }) => name),
    // In a bend the same people pass both nodes. Where lines cross they are other people.
    riders: here.length > 1 ? across + down : Math.max(across, down),
    why,
    station: station && { users: users[i]!, ...station },
  };
}
