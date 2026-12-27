import { type At, type City, SIZE, Use, xOf, yOf } from "./city";
import { area, free, type Plan, refuse } from "./plan";

const LOTS = { [Use.Homes]: "homes", [Use.Shops]: "shops", [Use.Works]: "works" } as const;
type Lot = keyof typeof LOTS;

/** Why the first heritage site on these tiles is in the way, or null. It is also there when nobody is in it. */
export function heritageIn(city: City, tiles: readonly number[]): string | null {
  const at = tiles.find((i) => city.heritage[i]);
  if (at === undefined) return null;
  return `A heritage site is in the way at ${xOf(at)}, ${yOf(at)}. Make it an ordinary building first`;
}

/** Makes buildings heritage sites, or ordinary again. Tiles where that means nothing are left out. */
export function planHeritage(city: City, isOn: boolean, from: At, to: At): Plan {
  const all = area(from, to);
  if (!all) return refuse("That is off the map");
  const tiles = all.filter((i) =>
    isOn ? city.use[i]! in LOTS && city.level[i] && !city.heritage[i] : city.heritage[i],
  );
  if (!tiles.length)
    return refuse(
      isOn
        ? "There are no homes, Shops or Works here that could become heritage"
        : "There is no heritage site here",
    );
  return free(() => {
    for (const i of tiles) city.heritage[i] = isOn ? city.level[i]! : 0;
  });
}

export interface HeritageSite {
  x: number;
  y: number;
  is: (typeof LOTS)[Lot];
  /** The size it keeps, and how much of it is in use: 0 when it stands empty. */
  level: number;
  used: number;
}
export function heritageSites(city: City): HeritageSite[] {
  const found: HeritageSite[] = [];
  for (let i = 0; i < SIZE; i++)
    if (city.heritage[i])
      found.push({
        x: xOf(i),
        y: yOf(i),
        is: LOTS[city.use[i] as Lot],
        level: city.heritage[i]!,
        used: city.level[i]!,
      });
  return found;
}
