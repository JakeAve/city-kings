// What is inside a city's `.kings` files. Text in, text out: reading and writing them is folder.ts's job.

import { newCity, type City } from "./city";

const GAME = "city-kings";
/** The major version. Nothing is converted between these. */
const VERSION = 1;
/** Add one in any release that adds a field or a file, so an older page never drops what it doesn't know. */
const FORMAT = 1;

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

export function toFiles({ name, seed, width, height }: City): Files {
  return { "city.kings": write({ name, seed, width, height }) };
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
  } = all["city.kings"] ?? {};
  if (
    typeof name !== "string" ||
    !isWhole(seed, 0, 2 ** 32 - 1) ||
    !isWhole(width, 1, 1000) ||
    !isWhole(height, 1, 1000)
  )
    throw unreadable("city.kings");
  return { name, seed, width, height };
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
