// What is inside a city's `.kings` files. Text in, text out: reading and writing them is folder.ts's job.

import { BIGGEST, FIRE_DAYS, FIRE_MOST, HOLDS, MOST_TAX } from "./balance";
import {
  bigBuildings,
  emptyLand,
  isZone,
  newCity,
  newMoney,
  noBuildings,
  type Bill,
  type City,
  type Counts,
  type Land,
  type Money,
} from "./city";
import { helpFor } from "./money";
import { fundsForPower } from "./power";
import { demand } from "./simulate";

const GAME = "city-kings";
/** The major version. Nothing is converted between these. */
const VERSION = 1;
/** Add one in any release that adds a field or a file, so an older page never drops what it doesn't know. */
const FORMAT = 8;

/** The first formats with parks, with power, and with stations and fires in them. */
const PARKS_FROM = 5;
const POWER_FROM = 6;
const STATIONS_FROM = 7;

/** Holds a whole save while it is being written. See `writeFiles`. */
export const SAVE = "save.kings";

/** File names and what is in them. */
export type Files = Record<string, string>;

/** A file this release must not open or write over. The message is for the player. */
export class Refused extends Error {
  /** The major version that made it, if that isn't this one. */
  readonly version: number | undefined;
  constructor(message: string, version?: number) {
    super(message);
    this.version = version;
  }
}

type Fields = Record<string, unknown>;

const write = (fields: Fields) =>
  JSON.stringify({ game: GAME, version: VERSION, format: FORMAT, ...fields }, null, 2) + "\n";

const isWhole = (value: unknown, low: number, high: number): value is number =>
  Number.isInteger(value) && (value as number) >= low && (value as number) <= high;

const isFields = (value: unknown): value is Fields =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function read(file: string, text: string): Fields {
  let fields: unknown;
  try {
    fields = JSON.parse(text);
  } catch {
    throw unreadable(file);
  }
  if (!isFields(fields) || fields.game !== GAME) throw unreadable(file);
  const { version, format } = fields;
  if (!isWhole(version, 1, Infinity)) throw unreadable(file);
  if (version !== VERSION) throw new Refused(`Made with City Kings ${version}.`, version);
  if (!isWhole(format, 1, Infinity)) throw unreadable(file);
  if (format > FORMAT) throw new Refused("Made with a newer release. Reload the page to update.");
  return fields;
}

const unreadable = (file: string) => new Refused(`${file} can't be read.`);

const MAP = "map.kings";

/** How `map.kings` writes each tile. Once released, a letter never changes its meaning. */
const LETTERS: Record<Land, string> = {
  empty: ".",
  road: "#",
  main: "M",
  homes: "H",
  shops: "S",
  works: "W",
  park: "P",
  coal: "C",
  solar: "L",
  police: "G",
  fire: "F",
};
const LANDS = new Map(Object.entries(LETTERS).map(([land, letter]) => [letter, land as Land]));

const BUILDINGS = "buildings.kings";
/** How `buildings.kings` writes each size: "0" for no building. */
const SIZES = new Map(Array.from({ length: BIGGEST + 1 }, (_, size) => [`${size}`, size]));

const MONEY = "money.kings";
const COUNTS = [
  "homes",
  "shops",
  "works",
  "roads",
  "parks",
  "power",
  "stations",
  "building",
] as const;
const LINES = [
  "homes",
  "shops",
  "works",
  "grant",
  "roads",
  "parks",
  "power",
  "stations",
  "building",
  "letOff",
] as const;

/** Refuses anything missing or wrong, because a guess would be saved over the real one. */
function fromMoney({ format, funds, tax, ...rest }: Fields): Money {
  // Nobody could build a plant before there was power, so an older city still has its free one.
  const freePlant = (format as number) < POWER_FROM || rest.freePlant;
  // Before there were parks, power or stations, no month could have any.
  const none = {
    ...((format as number) < PARKS_FROM && { parks: 0 }),
    ...((format as number) < POWER_FROM && { power: 0 }),
    ...((format as number) < STATIONS_FROM && { stations: 0 }),
  };
  const old = (value: unknown) => (isFields(value) ? { ...value, ...none } : value);
  const [month, last] = [old(rest.month), old(rest.last)];
  const whole = (value: unknown) => isWhole(value, -Infinity, Infinity);
  const has = (value: unknown, names: readonly string[]): value is Fields =>
    isFields(value) && names.every((name) => whole(value[name]));
  if (
    !whole(funds) ||
    !isWhole(tax, 0, MOST_TAX) ||
    typeof freePlant !== "boolean" ||
    !has(month, COUNTS) ||
    !(last === null || has(last, LINES))
  )
    throw unreadable(MONEY);
  return {
    funds: funds as number,
    tax,
    freePlant,
    month: month as Counts,
    last: last as Bill | null,
  };
}

/** Refuses anything that no fire can be. */
function fromFire(fire: unknown, lots: number): City["fire"] {
  if (fire === null) return null;
  if (!isFields(fire) || !isWhole(fire.left, 1, FIRE_DAYS) || !Array.isArray(fire.lots))
    throw unreadable(BUILDINGS);
  const on = fire.lots as unknown[];
  if (!on.length || on.length > FIRE_MOST || new Set(on).size < on.length)
    throw unreadable(BUILDINGS);
  if (!on.every((at) => isWhole(at, 0, lots - 1))) throw unreadable(BUILDINGS);
  return { left: fire.left, lots: on as number[] };
}

/** One line of text for each row of the map, a letter a tile. */
const toRows = ({ width, height }: City, letters: string): string[] =>
  Array.from({ length: height }, (_, row) => letters.slice(row * width, (row + 1) * width));

/** Refuses anything that isn't exactly this size, because a guess would be saved over the real one. */
function fromRows<T>(
  file: string,
  rows: unknown,
  width: number,
  height: number,
  meanings: Map<string, T>,
): T[] {
  if (!Array.isArray(rows) || rows.length !== height) throw unreadable(file);
  const values: T[] = [];
  for (const row of rows as unknown[]) {
    if (typeof row !== "string" || row.length !== width) throw unreadable(file);
    for (const letter of row) {
      const value = meanings.get(letter);
      if (value === undefined) throw unreadable(file);
      values.push(value);
    }
  }
  return values;
}

export function toFiles(city: City): Files {
  const { name, seed, width, height, day, tiles, sizes, money, fire } = city;
  return {
    "city.kings": write({ name, seed, width, height, day }),
    [MAP]: write({ tiles: toRows(city, tiles.map((land) => LETTERS[land]).join("")) }),
    [BUILDINGS]: write({ sizes: toRows(city, sizes.join("")), fire }),
    [MONEY]: write(money),
  };
}

/** Anything missing gets a default, so cities from older releases open. Anything wrong is refused. */
export function fromFiles(files: Files, folder: string): City {
  const all: Record<string, Fields> = {};
  for (const [file, text] of Object.entries(files)) all[file] = read(file, text);

  const usual = { ...newCity(folder), seed: 0 };
  const {
    name = usual.name,
    seed = usual.seed,
    width = usual.width,
    height = usual.height,
    day = usual.day,
  } = all["city.kings"] ?? {};
  if (
    typeof name !== "string" ||
    !isWhole(seed, 0, 2 ** 32 - 1) ||
    !isWhole(width, 1, 1000) ||
    !isWhole(height, 1, 1000) ||
    !isWhole(day, 0, 2 ** 31 - 1)
  )
    throw unreadable("city.kings");

  // Every save writes all the files of its format. One that isn't there was lost, and a default would hide that.
  const format = Math.max(...Object.values(all).map((fields) => fields.format as number));
  const map = all[MAP];
  if (!map && format >= 2) throw new Refused(`${MAP} is missing.`);
  const tiles = map ? fromRows(MAP, map.tiles, width, height, LANDS) : emptyLand(width, height);
  if (!bigBuildings({ tiles, width, height })) throw unreadable(MAP);

  const buildings = all[BUILDINGS];
  if (!buildings && format >= 3) throw new Refused(`${BUILDINGS} is missing.`);
  const sizes = buildings
    ? fromRows(BUILDINGS, buildings.sizes, width, height, SIZES)
    : noBuildings(width, height);
  const fits = (size: number, land: Land) => size === 0 || (isZone(land) && size in HOLDS[land]);
  if (!sizes.every((size, at) => fits(size, tiles[at]!))) throw unreadable(BUILDINGS);

  // Before there were fires, nothing could be burning.
  const older = !buildings || (buildings.format as number) < STATIONS_FROM;
  const fire = older ? null : fromFire(buildings.fire, tiles.length);

  const saved = all[MONEY];
  if (!saved && format >= 4) throw new Refused(`${MONEY} is missing.`);
  const money = saved ? fromMoney(saved) : newMoney();
  const city = { name, seed, width, height, tiles, sizes, day, money, fire };
  if (!saved) money.funds += helpFor(city, demand(city));
  if (format < POWER_FROM) money.funds = fundsForPower(city);
  return city;
}

export const toSave = (files: Files): string => write({ files });

/** The files an interrupted save still has to write, or null if it was cut off before it held them all. */
export function fromSave(text: string): Files | null {
  try {
    JSON.parse(text);
  } catch {
    return null;
  }
  const { files } = read(SAVE, text);
  if (!isFields(files)) throw unreadable(SAVE);
  for (const [file, body] of Object.entries(files))
    if (!isKings(file) || file === SAVE || typeof body !== "string") throw unreadable(SAVE);
  return files as Files;
}

/** Some drives add a hidden `._city.kings` beside every file. Those aren't ours. */
export const isKings = (file: string) => file.endsWith(".kings") && !file.startsWith(".");
