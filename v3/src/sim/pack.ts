import { type City, type MapSize, SIZE, sizeProblem } from "./city";
import { AT_STREETS, GOERS, ON_THE_WAY } from "./flow";
import { layerOf, Layer, rideAt } from "./network";
import { newCity } from "./new";
import { KINDS, noTrips, type Trips } from "./trips";
import type { Turns } from "./turns";
import { forget, rulesOf } from "./world";

/** Goes up whenever older files can't be read any more. There are no migrations. */
export const FORMAT = "city-kings-3/10";

const BYTES = [
  "ground",
  "use",
  "kind",
  "level",
  "heritage",
  "income",
  "natural",
  "office",
  "track",
  "powerLine",
  "bus",
  "stops",
] as const;
const PLAIN = [
  "name",
  "width",
  "height",
  "seed",
  "dice",
  "week",
  "funds",
  "monthSoFar",
  "lastMonth",
  "rules",
  "taxes",
  "fare",
  "prices",
  "buildings",
  "ferries",
  "counting",
] as const;

function toText(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
const toBytes = (text: string) => Uint8Array.from(atob(text), (each) => each.charCodeAt(0));

/** Numbers go in as they are, and nodes as steps, which are small. Empty lists, as of ferries in a city without, take nothing. */
const floats = (all: Float32Array) =>
  all.some(Boolean) ? toText(new Uint8Array(all.buffer, all.byteOffset, all.byteLength)) : "";
const fromFloats = (text: string, size: number) =>
  text ? new Float32Array(toBytes(text).buffer) : new Float32Array(size);

/** What is known by street is only written for the places on foot, and rides only for those of lines. */
function packTrips(trips: Trips) {
  const { nodes, mark, news } = trips;
  const steps = Int32Array.from(nodes, (at, n) => at - (nodes[n - 1] ?? 0));
  const [feet, rides] = placesOf(nodes);
  const kinds = KINDS.map((kind) => {
    for (const name of GOERS)
      if (!trips[kind][name].every(Number.isFinite)) throw broken(`trips.${kind}.${name}`);
    const part = (name: (typeof GOERS)[number], places: Int32Array) =>
      floats(Float32Array.from(places, (n) => trips[kind][name][n]!));
    return {
      load: floats(trips[kind].load),
      streets: AT_STREETS.map((name) => part(name, feet)),
      rides: ON_RIDES.map((name) => part(name, rides)),
    };
  });
  return { nodes: toText(new Uint8Array(steps.buffer)), mark, news, kinds };
}
const ON_RIDES = ON_THE_WAY.filter((name) => name !== "load");
const placesOf = (nodes: Int32Array) =>
  [
    Int32Array.from(nodes.keys()).filter((n) => layerOf(nodes[n]!) === Layer.Foot),
    Int32Array.from(nodes.keys()).filter((n) => rideAt(nodes[n]!)),
  ] as const;

function unpackTrips({ nodes: text, mark, news, kinds }: ReturnType<typeof packTrips>): Trips {
  const nodes = new Int32Array(toBytes(text).buffer);
  for (let n = 1; n < nodes.length; n++) nodes[n]! += nodes[n - 1]!;
  const trips = noTrips(nodes, mark, news);
  const [feet, rides] = placesOf(nodes);
  KINDS.forEach((kind, k) => {
    const { load, streets, rides: riding } = kinds[k]!;
    trips[kind].load = fromFloats(load, nodes.length);
    const fill = (name: (typeof GOERS)[number], places: Int32Array, all: string) => {
      const from = fromFloats(all, places.length);
      places.forEach((n, m) => (trips[kind][name][n] = from[m]!));
    };
    AT_STREETS.forEach((name, m) => fill(name, feet, streets[m]!));
    ON_RIDES.forEach((name, m) => fill(name, rides, riding[m]!));
  });
  return trips;
}

function checksum(text: string): number {
  let sum = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) sum = Math.imul(sum ^ text.charCodeAt(i), 0x01000193);
  return sum >>> 0;
}

const broken = (name: string) =>
  new Error(`A number in the city is broken (${name}), so it wasn't saved.`);

/** JSON writes NaN and Infinity as null, which would ruin the file. */
function checkNumbers(value: unknown, name: string) {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw broken(name);
  } else if (value && typeof value === "object") {
    for (const [key, each] of Object.entries(value)) checkNumbers(each, `${name}.${key}`);
  }
}

/** The city as the text of a file. Throws, with the reason, if a number in it is broken. */
export function pack(city: City): string {
  const body: Record<string, unknown> = {};
  for (const key of PLAIN) {
    body[key] = city[key as keyof City];
    checkNumbers(body[key], key);
  }
  // The other arrays hold bytes, which are always whole numbers.
  if (!city.value.every(Number.isFinite)) throw broken("value");
  for (const key of BYTES) body[key] = toText(city[key]);
  body.value = toText(new Uint8Array(city.value.buffer));
  body.trips = packTrips(city.trips);
  if (city.turns) {
    body.turns = { ...city.turns, waits: toText(city.turns.waits) };
    checkNumbers(body.turns, "turns");
  }
  return JSON.stringify({ format: FORMAT, checksum: checksum(JSON.stringify(body)), city: body });
}

/** The city in a file. Throws, with the reason, if it isn't one or is damaged. */
export function unpack(text: string): City {
  let file: { format?: unknown; checksum?: unknown; city?: Record<string, unknown> } | null;
  try {
    file = JSON.parse(text);
  } catch {
    throw new Error("This isn't a City Kings file, or it is damaged");
  }
  if (typeof file?.format !== "string" || !file.format.startsWith("city-kings-3/"))
    throw new Error("This isn't a City Kings 3 file");
  if (file.format !== FORMAT)
    throw new Error(`This city is from another version (${file.format}, now ${FORMAT})`);
  const body = file.city;
  if (!body || checksum(JSON.stringify(body)) !== file.checksum)
    throw new Error("This file is damaged");
  const size = { width: body.width, height: body.height } as MapSize;
  const problem = sizeProblem(size);
  if (problem) throw new Error(problem);
  const city = newCity({ name: "", seed: 0, map: "empty", size });
  for (const key of PLAIN) Object.assign(city, { [key]: body[key] });
  for (const key of BYTES) city[key] = toBytes(body[key] as string);
  city.value = new Float32Array(toBytes(body.value as string).buffer);
  city.trips = unpackTrips(body.trips as ReturnType<typeof packTrips>);
  const turns = body.turns as (Omit<Turns, "waits"> & { waits: string }) | undefined;
  if (turns) city.turns = { ...turns, waits: toBytes(turns.waits) };
  const arrays = [
    ...BYTES.map((key) => city[key]),
    city.value,
    ...(city.turns?.waits ? [city.turns.waits] : []),
  ];
  if (arrays.some(({ length }) => length !== SIZE)) throw new Error("This file is damaged");
  // The empty city it began as had the usual rules.
  forget(city);
  rulesOf(city);
  return city;
}
