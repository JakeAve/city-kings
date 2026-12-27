import type { Rules } from "../balance";
import type { Action } from "./act";
import { type City, density, SIZE, type Trip, Use, xOf, yOf } from "./city";
import { isLot } from "./growth";
import { type Plan, refuse } from "./plan";
import { groupsOf } from "./sites";
import { WEEKS_A_MONTH } from "./step";
import { lookForWork, sizeOf } from "./trips";
import { changed, layoutOf } from "./world";

/** Bytes that describe one thing together, so they come back together. */
const SURFACE = ["use", "kind", "level", "income", "natural", "office"];
/** These change by themselves every week. Everything else is as the last action left it. */
const DRIFTS = ["level", "income", "natural", "office"];

/** Tiles of one of the city's arrays. */
interface Patch {
  name: string;
  tiles: Uint16Array;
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
  action: Action;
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
/** What undo takes back. */
export interface Undoes {
  action: Action;
  /** Weeks since then. */
  weeks: number;
  /** What was built on the land since, and goes with it: homes, Shops and Works, and the people in them. */
  lots: number;
  people: number;
  /** Dollars of upkeep for what comes back, as if it had been there all the time. It is in the price. */
  owed: number;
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
export function watch(
  city: City,
  action: Action,
  { price, upkeep }: Plan,
  rules: Rules,
): () => void {
  const { funds } = city;
  const arrays = new Map([...arraysOf(city)].map(([name, bytes]) => [name, bytes.slice()]));
  const lists = new Map([...listsOf(city)].map(([name, list]) => [name, [...list]]));
  // The routes in a trip are replaced when one closes, never changed.
  const copy = (trips: Map<number, Trip>) => new Map([...trips].map(([key, t]) => [key, { ...t }]));
  const trips: Trips = { work: copy(city.work), shop: copy(city.shop) };

  return () => {
    const entry: Entry = {
      action,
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
    const surface = Uint16Array.from(
      new Set(SURFACE.flatMap((name) => differs(name, now.get(name)!))),
    );
    for (const [name, bytes] of now) {
      const tiles = SURFACE.includes(name) ? surface : Uint16Array.from(differs(name, bytes));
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
    if (history.length && history.at(-1)!.week !== city.week)
      for (const { trips } of history) for (const old of Object.values(trips)) old.clear();
    history.push(entry);
    while (history.length > rules.undo.most || history[0]!.week < city.week - rules.undo.weeks)
      history.shift();
  };
}

/**
 * Takes back the last action that changed the map. The newest goes first, so what the player made is again exactly as it was
 * before, and that was a sound city. Only what people did since has to be made to fit.
 */
export function planUndo(city: City, rules: Rules): Plan {
  const history = histories.get(city);
  const last = history?.at(-1);
  if (!history || !last) return refuse("There is nothing to undo");
  const weeks = city.week - last.week;
  if (weeks > rules.undo.weeks) return refuse("The last change was too long ago to undo");

  const bytes = new Map(arraysOf(city));
  for (const { name, tiles, after } of last.patches) {
    if (DRIFTS.includes(name)) continue;
    const at = tiles.find((i, k) => bytes.get(name)![i] !== after[k]);
    if (at !== undefined)
      return refuse(`The city has changed at ${xOf(at)}, ${yOf(at)} since, so it can't be undone`);
  }
  const lists = new Map(listsOf(city));
  if (last.lists.some(({ name, after }) => !isSame(lists.get(name)!, after)))
    return refuse("What was built is gone, so it can't be undone");

  const use = last.patches.find(({ name }) => name === "use");
  /** The land gets another use, so what stands on it goes. Otherwise only its density changes. */
  const turns = (k: number) => use!.before[k] !== use!.after[k];
  const built = [...(use?.tiles ?? [])].filter(
    (i, k) => turns(k) && city.level[i] && isLot(city.use[i]),
  );
  const people = built
    .filter((i) => city.use[i] === Use.Homes)
    .reduce((sum, i) => sum + sizeOf(city, rules, i), 0);
  // What comes back is as if it had been there all the time, so its upkeep is still owed.
  const owed = (Math.max(0, -last.upkeep) * weeks) / (12 * WEEKS_A_MONTH);

  return {
    price: owed - last.price,
    upkeep: 0 - last.upkeep,
    why: null,
    undoes: { action: last.action, weeks, lots: built.length, people, owed },
    apply: () => {
      history.pop();
      for (const { name, tiles, before } of last.patches)
        tiles.forEach((i, k) => {
          if (!DRIFTS.includes(name) || turns(k)) bytes.get(name)![i] = before[k]!;
        });
      for (const { name, before } of last.lists) {
        const now = lists.get(name)!;
        now.splice(0, now.length, ...before);
      }
      if (weeks) return settleIn(city, rules, last);
      for (const kind of ["work", "shop"] as const)
        for (const [key, trip] of last.trips[kind]) city[kind].set(key, trip);
      // Adding and taking off a price can leave a tiny part of a cent.
      if (city.funds === last.funds[1] - (owed - last.price)) city.funds = last.funds[0];
    },
  };
}

/** Buildings and people since the action fit what the land is again. */
function settleIn(city: City, rules: Rules, { patches }: Entry) {
  for (const { name, tiles } of patches)
    for (const i of tiles) {
      if (name === "heritage" && city.heritage[i])
        city.level[i] = Math.min(city.level[i]!, city.heritage[i]!);
      if (name === "kind" && isLot(city.use[i]))
        city.level[i] = Math.min(city.level[i]!, rules.land[density(city, i)].top);
    }
  // A farm is worked as a whole, and this may have put two parts together.
  for (const farm of groupsOf((i) => city.use[i] === Use.Farm))
    if (farm.some((i) => city.level[i])) for (const i of farm) city.level[i] = 1;
  // People who are back, have less room or lost their job with this don't wait a week to look for work and Shops.
  changed(city, "map");
  lookForWork(city, rules, layoutOf(city), true);
}
