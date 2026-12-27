import type { Rules } from "../balance";
import { type City, SIZE, type Trip, Use, xOf, yOf } from "./city";
import { type Plan, refuse } from "./plan";
import { WEEKS_A_MONTH } from "./step";

/** Bytes that describe one thing together, so they come back together. */
const SURFACE = ["use", "kind", "level", "income", "natural", "office"];
/** These change every week, also on empty lots, so a change in them doesn't matter. */
const DRIFTS = ["income", "natural"];

/** Tiles of one of the city's arrays. */
interface Patch {
  name: string;
  tiles: number[];
  before: Uint8Array;
  after: Uint8Array;
}
/** Buildings or ferries. */
interface List {
  name: string;
  before: unknown[];
  after: unknown[];
}
type Trips = Record<"work" | "shop", Map<number, Trip>>;
/** What one action changed. */
interface Entry {
  week: number;
  /** Funds before and after it. */
  funds: [number, number];
  price: number;
  /** Dollars a year. */
  upkeep: number;
  patches: Patch[];
  lists: List[];
  /** Trips that ended because of it. */
  trips: Trips;
}

// Never saved: an opened city has nothing to undo. Not part of the caches in `world.ts`, which may be forgotten any time.
const histories = new WeakMap<City, Entry[]>();

// Arrays are found by their type, so that a new one can be undone without a change here.
function* arraysOf(city: City): Generator<[string, Uint8Array]> {
  for (const [name, value] of Object.entries(city))
    if (value instanceof Uint8Array) yield [name, value];
}
function* listsOf(city: City): Generator<[string, unknown[]]> {
  for (const [name, value] of Object.entries(city)) if (Array.isArray(value)) yield [name, value];
}
const isSame = (a: unknown[], b: unknown[]) =>
  a.length === b.length && a.every((x, i) => x === b[i]);

const words = (bytes: Uint8Array) => new Uint32Array(bytes.buffer, bytes.byteOffset, SIZE / 4);

/** Call it before an action, and what it gives after the action. That remembers what the action changed. */
export function watch(city: City, { price, upkeep }: Plan, rules: Rules): () => void {
  const { funds } = city;
  const arrays = new Map([...arraysOf(city)].map(([name, bytes]) => [name, bytes.slice()]));
  const lists = new Map([...listsOf(city)].map(([name, list]) => [name, [...list]]));
  // The routes in a trip are replaced when one closes, never changed.
  const copy = (trips: Map<number, Trip>) => new Map([...trips].map(([key, t]) => [key, { ...t }]));
  const trips: Trips = { work: copy(city.work), shop: copy(city.shop) };

  return () => {
    const entry: Entry = {
      week: city.week,
      funds: [funds, city.funds],
      price,
      upkeep,
      patches: [],
      lists: [],
      trips,
    };
    const differs = (name: string, now: Uint8Array) => {
      const was = arrays.get(name)!;
      const tiles: number[] = [];
      // Four tiles at a time, as most are the same and every action compares every array.
      const [a, b] = [words(was), words(now)];
      for (let word = 0; word < a.length; word++)
        if (a[word] !== b[word])
          for (let i = 4 * word; i < 4 * word + 4; i++) if (was[i] !== now[i]) tiles.push(i);
      return tiles;
    };
    const now = new Map(arraysOf(city));
    const surface = [...new Set(SURFACE.flatMap((name) => differs(name, now.get(name)!)))];
    for (const [name, bytes] of now) {
      const tiles = SURFACE.includes(name) ? surface : differs(name, bytes);
      if (!tiles.length) continue;
      const pick = (from: Uint8Array) => Uint8Array.from(tiles, (i) => from[i]!);
      entry.patches.push({ name, tiles, before: pick(arrays.get(name)!), after: pick(bytes) });
    }
    for (const [name, list] of listsOf(city)) {
      const before = lists.get(name)!;
      if (!isSame(before, list)) entry.lists.push({ name, before, after: [...list] });
    }
    if (!entry.patches.length && !entry.lists.length) return;
    for (const kind of ["work", "shop"] as const)
      for (const [key, { routes }] of trips[kind])
        if (city[kind].get(key)?.routes === routes) trips[kind].delete(key);

    const history = histories.get(city) ?? [];
    histories.set(city, history);
    // People have found other ways since, so older trips only take up memory.
    for (const old of history)
      if (old.week !== city.week) old.trips = { work: new Map(), shop: new Map() };
    history.push(entry);
    if (history.length > rules.undo.most) history.shift();
  };
}

const isGround = ({ name }: Patch) => name === "ground";
/** The action only took things away. A stop is one bit of its byte. */
const onlyCleared = ({ patches, lists }: Entry) =>
  !patches.some(isGround) &&
  patches.every(({ name, before, after }) =>
    after.every((n, k) => n === before[k] || n === 0 || (name === "stops" && !(n & ~before[k]!))),
  ) &&
  lists.every(({ before, after }) => after.every((each) => before.includes(each)));

/** The action only marked land on which nothing has been built. */
const onlyMarked = ({ patches, lists }: Entry) =>
  !lists.length &&
  patches.every(({ name, after }) => {
    if (name === "use") return after.every((use) => use >= Use.Homes && use <= Use.Farm);
    // Making a site heritage has no price, so it can always be taken back.
    if (name === "heritage") return true;
    return name === "level" ? after.every((level) => level === 0) : SURFACE.includes(name);
  });

/** Takes back the last action that changed the map. */
export function planUndo(city: City, rules: Rules): Plan {
  const history = histories.get(city);
  const last = history?.at(-1);
  if (!history || !last) return refuse("There is nothing to undo");
  const weeks = city.week - last.week;
  if (weeks > rules.undo.weeks) return refuse("The last change was too long ago to undo");

  const bytes = new Map(arraysOf(city));
  for (const { name, tiles, before, after } of last.patches) {
    if (DRIFTS.includes(name)) continue;
    // A building that has grown since it was ordinary again is too big for the size it kept.
    const grew = (i: number, kept: number) => name === "heritage" && kept && city.level[i]! > kept;
    const at = tiles.find((i, k) => bytes.get(name)![i] !== after[k] || grew(i, before[k]!));
    if (at !== undefined)
      return refuse(`The city has changed at ${xOf(at)}, ${yOf(at)} since, so it can't be undone`);
  }
  const lists = new Map(listsOf(city));
  for (const { name, before, after } of last.lists)
    if (after.some((each) => !before.includes(each) && !lists.get(name)!.includes(each)))
      return refuse("What was built is gone, so it can't be undone");

  // A plant that ran for a week let homes grow, and they stay. With its price back it would have been free.
  const isCleared = onlyCleared(last);
  if (weeks && !isCleared && !onlyMarked(last))
    return refuse(
      last.patches.some(isGround)
        ? "The ground has been like this for a week or more. Dredge it or fill it again"
        : "It has been in use for a week or more, so it can only be cleared",
    );
  // What was cleared comes back as if it had been there all the time, so its upkeep is still owed.
  const owed = isCleared ? (Math.max(0, -last.upkeep) * weeks) / (12 * WEEKS_A_MONTH) : 0;

  return {
    price: owed - last.price,
    upkeep: 0 - last.upkeep,
    why: null,
    apply: () => {
      history.pop();
      for (const { name, tiles, before } of last.patches)
        tiles.forEach((i, k) => (bytes.get(name)![i] = before[k]!));
      for (const { name, before, after } of last.lists) {
        const now = lists.get(name)!;
        const others = now.filter((each) => !before.includes(each) && !after.includes(each));
        const old = before.filter((each) => now.includes(each) || !after.includes(each));
        now.splice(0, now.length, ...old, ...others);
      }
      if (weeks) return;
      for (const kind of ["work", "shop"] as const)
        for (const [key, trip] of last.trips[kind]) city[kind].set(key, trip);
      // Adding and taking off a price can leave a tiny part of a cent.
      if (city.funds === last.funds[1] - (owed - last.price)) city.funds = last.funds[0];
    },
  };
}
