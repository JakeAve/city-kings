// What is inside a city's `.kings` files. Text in, text out: reading and writing them is folder.ts's job.

import { BIGGEST } from "./balance";
import { emptyLand, isZone, newCity, noBuildings, type City, type Land } from "./city";

const GAME = "city-kings";
/** The major version. Nothing is converted between these. */
const VERSION = 1;
/** Add one in any release that adds a field or a file, so an older page never drops what it doesn't know. */
const FORMAT = 3;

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
const LETTERS: Record<Land, string> = { empty: ".", road: "#", homes: "H", shops: "S", works: "W" };
const LANDS = new Map(Object.entries(LETTERS).map(([land, letter]) => [letter, land as Land]));

const BUILDINGS = "buildings.kings";
/** How `buildings.kings` writes each size: "0" for no building. */
const SIZES = new Map(Array.from({ length: BIGGEST + 1 }, (_, size) => [`${size}`, size]));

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
  const { name, seed, width, height, day, tiles, sizes } = city;
  return {
    "city.kings": write({ name, seed, width, height, day }),
    [MAP]: write({ tiles: toRows(city, tiles.map((land) => LETTERS[land]).join("")) }),
    [BUILDINGS]: write({ sizes: toRows(city, sizes.join("")) }),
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

  const buildings = all[BUILDINGS];
  if (!buildings && format >= 3) throw new Refused(`${BUILDINGS} is missing.`);
  const sizes = buildings
    ? fromRows(BUILDINGS, buildings.sizes, width, height, SIZES)
    : noBuildings(width, height);
  if (sizes.some((size, at) => size > 0 && !isZone(tiles[at]!))) throw unreadable(BUILDINGS);
  return { name, seed, width, height, tiles, sizes, day };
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
