import { type City, type Route, SIZE, type Trip, type MapSize, sizeProblem } from "./city";
import { newCity } from "./new";
import { forget, rulesOf } from "./world";

/** Goes up whenever older files can't be read any more. There are no migrations. */
export const FORMAT = "city-kings-3/8";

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
] as const;

function toText(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
const toBytes = (text: string) => Uint8Array.from(atob(text), (each) => each.charCodeAt(0));

/** Whole numbers in as few bytes as they need. Most are small. */
class Writer {
  readonly bytes: number[] = [];
  readonly name: string;
  constructor(name: string) {
    this.name = name;
  }
  put(n: number) {
    // Infinity would never end here, and NaN would be written as 0.
    if (!Number.isFinite(n)) throw broken(this.name);
    for (; n >= 128; n = Math.floor(n / 128)) this.bytes.push((n % 128) + 128);
    this.bytes.push(n);
  }
}
class Reader {
  at = 0;
  readonly bytes: Uint8Array;
  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }
  get(): number {
    let [n, times] = [0, 1];
    for (;;) {
      const byte = this.bytes[this.at++];
      if (byte === undefined) throw new Error("the trips end too soon");
      n += (byte % 128) * times;
      if (byte < 128) return n;
      times *= 128;
    }
  }
}

function packTrips(name: "work" | "shop", trips: Map<number, Trip>): string {
  const out = new Writer(name);
  out.put(trips.size);
  for (const [key, { count, left, routes }] of [...trips].sort((a, b) => a[0] - b[0])) {
    for (const n of [key, count, left, routes.length]) out.put(n);
    for (const route of routes) {
      for (const n of [route.count, route.time, route.path.length]) out.put(n);
      // Each node is close to the one before, so the step between them is small. Its sign goes in the last bit.
      let before = 0;
      for (const at of route.path) {
        const by = at - before;
        out.put(by < 0 ? -by * 2 - 1 : by * 2);
        before = at;
      }
    }
  }
  return toText(Uint8Array.from(out.bytes));
}
function unpackTrips(text: string): Map<number, Trip> {
  const from = new Reader(toBytes(text));
  const trips = new Map<number, Trip>();
  for (let n = from.get(); n > 0; n--) {
    const [key, count, left, size] = [from.get(), from.get(), from.get(), from.get()];
    const routes: Route[] = [];
    for (let r = 0; r < size; r++) {
      const route: Route = { count: from.get(), time: from.get(), path: [] };
      let at = 0;
      for (let steps = from.get(); steps > 0; steps--) {
        const by = from.get();
        at += by % 2 ? -(by + 1) / 2 : by / 2;
        route.path.push(at);
      }
      routes.push(route);
    }
    trips.set(key, { count, left, routes });
  }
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
  body.work = packTrips("work", city.work);
  body.shop = packTrips("shop", city.shop);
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
  city.work = unpackTrips(body.work as string);
  city.shop = unpackTrips(body.shop as string);
  if ([...BYTES, "value" as const].some((key) => city[key].length !== SIZE))
    throw new Error("This file is damaged");
  // The empty city it began as had the usual rules.
  forget(city);
  rulesOf(city);
  return city;
}
