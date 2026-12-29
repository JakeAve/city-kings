import type { Rules } from "../balance";
import { type City, density, hash, incomeOf, Use } from "./city";

/** The highest level of a lot. */
export const topOf = (city: City, { land }: Rules, i: number) =>
  city.heritage[i] || land[density(city, i)].top;

/** The level a lot has after it grows, which can be above its highest. An empty one opens at the lowest its density allows. */
export function levelUp(city: City, { land }: Rules, i: number): number {
  const from = city.heritage[i] ? 1 : land[density(city, i)].from;
  return Math.max(city.level[i]! + 1, from);
}
/** The level a lot has after it shrinks. Below the lowest its density allows, nobody stays. */
export function levelDown(city: City, { land }: Rules, i: number): number {
  const from = city.heritage[i] ? 1 : land[density(city, i)].from;
  return city.level[i]! > from ? city.level[i]! - 1 : 0;
}

/** A whole number, up or down by chance so that many together keep their sum. Always the same for the same lot. */
export const wholeAt = (city: City, i: number, n: number, about: number) =>
  Number.isInteger(n) ? n : Math.floor(n + hash(city.seed, i, about));

/** People or jobs on a lot at this level. */
export function headsAt(city: City, { land }: Rules, i: number, level: number): number {
  if (!level) return 0;
  switch (city.use[i]) {
    case Use.Homes: {
      const all = land.holds.homes[level]!;
      const zone = density(city, i);
      const part =
        zone === "light" || zone === "ultralight" ? land.roomy[zone][incomeOf(city, i)] : 1;
      // Somebody lives in every house.
      return Math.max(1, wholeAt(city, i, all * part, 2));
    }
    case Use.Shops:
      return Math.round(land.holds.shops[level]!);
    case Use.Works:
      return Math.round(land.holds.works[level]!);
    case Use.Farm:
      return Math.round(land.holds.farm[level]!);
    default:
      return 0;
  }
}
