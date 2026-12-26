// A city as one file: a line of JSON that says whose it is and what the list of cities shows, then the city itself, deflated.
// Inside, four bytes say how long its JSON is, then comes the JSON, then every typed array one after another.
// No DOM and no files here.

import { HEIGHT, STEPS_IN_YEAR, WIDTH } from "../balance";
import {
  ACTORS,
  Ground,
  isBuilding,
  newCity,
  SIZE,
  stepOf,
  Tile,
  type City,
  type News,
  type Reading,
} from "../sim/city";

export const ENDING = ".city";
const GAME = "City Kings";
/** Go up only when an old file can't be read any more. A new field of a city needs nothing: old files get its first value. */
const VERSION = 2;
/** Far more than any city needs. Stops a file made to fill the memory. */
const MOST_BYTES = 32 * 2 ** 20;
const MOST_HEAD = 4096;
export const LONGEST_NAME = 40;

/** Why a file can't be used, in words for the player. */
export class Refused extends Error {}
const wrong = () =>
  new Refused("Something in this city went wrong, so its last good save was kept.");
const damaged = () => new Refused("This city's file is damaged.");

/** What the list of cities shows without reading the whole file. */
export type Head = { name: string; people: number; funds: number; year: number };

type Raw = Record<string, unknown>;
type Bytes = Uint8Array<ArrayBuffer>;

// ---- What every city must be

const is = {
  text: (v: unknown): v is string => typeof v === "string" && v.length <= 2000,
  number: (v: unknown): v is number => typeof v === "number" && Number.isFinite(v),
  whole: (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0,
  within: (v: unknown, low: number, high: number) => is.number(v) && v >= low && v <= high,
  tile: (v: unknown) => is.whole(v) && v < SIZE,
  object: (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v),
};
const listOf = (each: (v: unknown) => boolean) => (v: unknown) => Array.isArray(v) && v.every(each);
const numbers = (keys: string[]) => (v: unknown) =>
  is.object(v) && keys.every((key) => is.number(v[key]));

const reading = numbers([
  "step",
  "homes",
  "shops",
  "works",
  "people",
  "funds",
  "crime",
  "pollution",
  "landValue",
  "traffic",
] satisfies (keyof Reading)[]);
const news = (v: unknown) =>
  is.object(v) &&
  is.whole(v.step) &&
  is.text(v.text) &&
  (["info", "good", "warn", "danger"] satisfies News["severity"][]).includes(v.severity as never) &&
  (v.at === undefined || is.tile(v.at));
const actor = (v: unknown) =>
  numbers(["id", "x", "y", "z", "fromX", "fromY", "heading", "age"])(v) &&
  ACTORS.includes((v as Raw).kind as never) &&
  listOf(is.number)((v as Raw).memo);
const report = (v: unknown) =>
  numbers(["score", "scoreChange", "approval", "assessed"])(v) &&
  listOf((p) => is.object(p) && is.text(p.problem) && is.number(p.share))((v as Raw).problems);

/** The fields that a new city can't show the shape of, because it has them empty. */
type Empty = {
  [K in keyof City]: null extends City[K] ? K : City[K] extends unknown[] ? K : never;
}[keyof City];
const SHAPES: Record<Empty, (v: unknown) => boolean> = {
  scenario: (v) => v === null || is.text(v),
  outcome: (v) => v === null || v === "won" || v === "lost",
  lastBudget: (v) => v === null || numbers(["tax", "roads", "police", "fire"])(v),
  report: (v) => v === null || report(v),
  months: listOf(reading),
  years: listOf(reading),
  news: listOf(news),
  actors: listOf(actor),
};

const RULES: Partial<Record<keyof City, (v: never) => boolean>> = {
  name: (v: string) => v.trim() !== "" && v.length <= LONGEST_NAME,
  seed: is.whole,
  dice: (v: number) => is.whole(v) && v < 2 ** 32,
  difficulty: (v: number) => v === 0 || v === 1 || v === 2,
  tick: is.whole,
  startYear: is.whole,
  nextActor: is.whole,
  taxRate: (v: number) => is.within(v, 0, 100),
  funding: (v: City["funding"]) => Object.values(v).every((each) => is.within(each, 0, 100)),
  effect: (v: City["effect"]) => Object.values(v).every((each) => is.within(each, 0, 1)),
  ground: (v: Uint8Array) => v.every((each) => each === Ground.Land || each === Ground.Water),
  tiles: (v: Uint8Array) => v.every((each) => TILES.has(each)),
};
const TILES = new Set<number>(Object.values(Tile));

/** Every tile must be in exactly one plot that is a whole square of one thing, or drawing and clearing would go wrong. */
function plotsFit({ tiles, plot, side }: City): boolean {
  let covered = 0;
  for (let first = 0; first < SIZE; first++) {
    if (plot[first] !== first) continue;
    const wide = side[first]!;
    if (!wide || (first % WIDTH) + wide > WIDTH || first + (wide - 1) * WIDTH >= WIDTH * HEIGHT)
      return false;
    if (wide > 1 && !isBuilding(tiles[first]!)) return false;
    for (let dy = 0; dy < wide; dy++)
      for (let dx = 0; dx < wide; dx++) {
        const each = first + dy * WIDTH + dx;
        if (plot[each] !== first || tiles[each] !== tiles[first]) return false;
      }
    covered += wide * wide;
  }
  return covered === SIZE;
}

// ---- Between a city and its bytes

type Packed = Uint8Array | Uint16Array;
const isPacked = (v: unknown): v is Packed => v instanceof Uint8Array || v instanceof Uint16Array;

/** The typed arrays of a city, always in the same order, each with where it is. */
function arraysOf(value: object, path = ""): [string, Packed][] {
  return Object.keys(value)
    .sort()
    .flatMap((key): [string, Packed][] => {
      const each = (value as Raw)[key];
      if (isPacked(each)) return [[path + key, each]];
      return is.object(each) ? arraysOf(each, `${path}${key}.`) : [];
    });
}

/** `template` with every value of `raw` that it has a place for, or an error if one is of another kind. */
function fill(template: Raw, raw: Raw, arrays: Map<string, Packed>, path = ""): Raw {
  return Object.fromEntries(
    Object.entries(template).map(([key, first]) => {
      const where = path + key;
      if (isPacked(first)) {
        const found = arrays.get(where);
        if (!found) return [key, first];
        if (found.constructor !== first.constructor || found.length !== first.length)
          throw damaged();
        return [key, found];
      }
      const value = raw[key];
      if (value === undefined) return [key, first];
      // Only a whole city's own fields can be empty, and `check` looks at those.
      if (first === null || Array.isArray(first)) return [key, value];
      if (is.object(first)) {
        if (!is.object(value)) throw damaged();
        // Numbers by names that come up as the city goes on.
        if (!Object.keys(first).length) {
          if (!Object.values(value).every(is.number)) throw damaged();
          return [key, value];
        }
        return [key, fill(first, value, arrays, `${where}.`)];
      }
      if (typeof value !== typeof first || (typeof value === "number" && !is.number(value)))
        throw damaged();
      return [key, value];
    }),
  );
}

function isSound(city: City): boolean {
  return (
    Object.entries({ ...SHAPES, ...RULES }).every(([key, fits]) =>
      (fits as (v: unknown) => boolean)(city[key as keyof City]),
    ) &&
    Object.entries(newCity("", 0).fields).every(([name, { cell, w, h }]) => {
      const field = city.fields[name as keyof City["fields"]];
      return field.cell === cell && field.w === w && field.h === h;
    }) &&
    plotsFit(city)
  );
}

const headOf = (city: City): Head => ({
  name: city.name,
  people: city.people,
  funds: city.funds,
  year: city.startYear + Math.floor(stepOf(city) / STEPS_IN_YEAR),
});

/** Reads the whole city before it first waits, so that time passing meanwhile can't tear it. */
export async function pack(city: City): Promise<Blob> {
  // A save that can't be opened again must never replace one that can.
  if (!isSound(city)) throw wrong();
  const arrays = arraysOf(city);
  const json = JSON.stringify(
    {
      ...city,
      // Where each array is and how big, so that a later version can add or drop one.
      arrays: arrays.map(([where, { length, BYTES_PER_ELEMENT }]) => [
        where,
        length,
        BYTES_PER_ELEMENT,
      ]),
    },
    (_, value: unknown) => {
      if (isPacked(value)) return undefined;
      if (typeof value === "number" && !Number.isFinite(value)) throw wrong();
      return value;
    },
  );
  const text = new TextEncoder().encode(json);
  const size = new DataView(new ArrayBuffer(4));
  size.setUint32(0, text.length, true);
  const body = new Blob([size.buffer, text, ...arrays.map(([, a]) => a.slice().buffer)]);
  const head = JSON.stringify({ game: GAME, version: VERSION, ...headOf(city) });
  const deflated = await new Response(
    body.stream().pipeThrough(new CompressionStream("deflate")),
  ).blob();
  return new Blob([head, "\n", deflated]);
}

async function split(file: Blob): Promise<{ head: Head; body: Blob }> {
  const start = new Uint8Array(await file.slice(0, MOST_HEAD).arrayBuffer());
  const end = start.indexOf(10);
  let head: unknown;
  try {
    head = JSON.parse(new TextDecoder().decode(start.subarray(0, Math.max(0, end))));
  } catch {
    head = null;
  }
  if (!is.object(head) || head.game !== GAME) throw new Refused("This isn't a City Kings 2 city.");
  if (is.number(head.version) && head.version > VERSION)
    throw new Refused("This city was saved by a newer City Kings. Reload the page to update.");
  const { name, people, funds, year } = head;
  if (head.version !== VERSION || !is.text(name) || ![people, funds, year].every(is.number))
    throw damaged();
  return { head: { name, people, funds, year } as Head, body: file.slice(end + 1) };
}

export const readHead = async (file: Blob) => (await split(file)).head;

async function inflate(body: Blob): Promise<Bytes> {
  const parts: Bytes[] = [];
  let size = 0;
  try {
    const reader = body.stream().pipeThrough(new DecompressionStream("deflate")).getReader();
    for (let next = await reader.read(); !next.done; next = await reader.read()) {
      size += next.value.length;
      if (size > MOST_BYTES) {
        await reader.cancel();
        throw damaged();
      }
      parts.push(next.value);
    }
  } catch {
    // It checks itself, so this also finds a file that is cut short or has a changed byte.
    throw damaged();
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

export async function unpack(file: Blob): Promise<City> {
  const bytes = await inflate((await split(file)).body);
  let raw: unknown;
  let from = 4;
  try {
    from += new DataView(bytes.buffer).getUint32(0, true);
    raw = JSON.parse(new TextDecoder().decode(bytes.subarray(4, from)));
  } catch {
    throw damaged();
  }
  if (!is.object(raw) || !Array.isArray(raw.arrays)) throw damaged();
  const arrays = new Map<string, Packed>();
  for (const each of raw.arrays as unknown[]) {
    if (!Array.isArray(each)) throw damaged();
    const [where, length, wide] = each as unknown[];
    if (!is.text(where) || !is.whole(length) || (wide !== 1 && wide !== 2)) throw damaged();
    const part = bytes.slice(from, (from += length * wide));
    if (part.length !== length * wide) throw damaged();
    arrays.set(where, wide === 1 ? part : new Uint16Array(part.buffer));
  }
  const city = fill(newCity("", 0), raw, arrays) as City;
  if (!isSound(city)) throw damaged();
  return city;
}
