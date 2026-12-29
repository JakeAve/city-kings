import type { Rules } from "../balance";
import { type At, type City, inside, tileAt, Use, xOf, yOf } from "./city";
import type { Undoes } from "./undo";

/** What an action would do. `quote` reads it and `act` applies it, so they never disagree. */
export interface Plan {
  price: number;
  /** Change in dollars a year. */
  upkeep: number;
  why: string | null;
  /** What will stand on the land, or how a ferry or bus will run. */
  fits?: string;
  /** It has a stop, and the first one in a city needs the player's choice of a fare. */
  isStop?: boolean;
  undoes?: Undoes;
  apply: () => void;
}
export const refuse = (why: string): Plan => ({ price: 0, upkeep: 0, why, apply: () => {} });
export const free = (apply: () => void): Plan => ({ price: 0, upkeep: 0, why: null, apply });

const isTile = ([x, y]: At) => Number.isInteger(x) && Number.isInteger(y) && inside(x, y);

/** The tiles of a straight line, or null if it isn't straight or leaves the map. */
export function line(from: At, to: At): number[] | null {
  if (!isTile(from) || !isTile(to) || (from[0] !== to[0] && from[1] !== to[1])) return null;
  return area(from, to);
}
/** The tiles between two corners, or null if it leaves the map. */
export function area(from: At, to: At): number[] | null {
  if (!isTile(from) || !isTile(to)) return null;
  const tiles: number[] = [];
  const stepX = to[0] < from[0] ? -1 : 1;
  const stepY = to[1] < from[1] ? -1 : 1;
  for (let y = from[1]; y !== to[1] + stepY; y += stepY)
    for (let x = from[0]; x !== to[0] + stepX; x += stepX) tiles.push(tileAt(x, y));
  return tiles;
}

/** Marked land that costs money by the tile. */
const FIELDS = {
  [Use.Farm]: "farm",
  [Use.Park]: "park",
  [Use.Airport]: "airport",
  [Use.Seaport]: "seaport",
} as const;
export type Field = (typeof FIELDS)[keyof typeof FIELDS];
export const fieldOn = (city: City, i: number): Field | undefined =>
  FIELDS[city.use[i] as keyof typeof FIELDS];
/** Upkeep of a field, which goes when something else is built there. */
export function fieldUpkeep(city: City, rules: Rules, i: number): number {
  const field = fieldOn(city, i);
  return field ? rules.land[field].upkeep : 0;
}

/** Why the first heritage site on these tiles is in the way, or null. It is also there when nobody is in it. */
export function heritageIn(city: City, tiles: readonly number[]): string | null {
  const at = tiles.find((i) => city.heritage[i]);
  if (at === undefined) return null;
  return `A heritage site is in the way at ${xOf(at)}, ${yOf(at)}. Make it an ordinary building first`;
}

/** What keeps a road or rail off a tile that has no road yet, or null. */
export function inTheWay(city: City, i: number): string | null {
  const place = `is in the way at ${xOf(i)}, ${yOf(i)}`;
  const heritage = heritageIn(city, [i]);
  if (heritage) return heritage;
  if (city.use[i] !== Use.Empty && city.level[i]! > 0) return `A building ${place}`;
  if (city.use[i]! >= Use.Park) return `Something ${place}`;
  if (city.ferries.some((ferry) => ferry.from === i || ferry.to === i))
    return `A ferry dock ${place}`;
  return null;
}

/** Takes away what stands on a tile, but not its tracks. */
export function wipe(city: City, i: number) {
  city.use[i] = Use.Empty;
  city.kind[i] = 0;
  city.level[i] = 0;
  city.income[i] = 0;
  city.natural[i] = 0;
  city.hardship[i] = 0;
  city.outage[i] = 0;
  city.office[i] = 0;
}
