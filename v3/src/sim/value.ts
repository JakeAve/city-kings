import type { Rules } from "../balance";
import { type City, isWater, roadKind, Use } from "./city";
import { safetyPoints } from "./crime";
import { spreadFrom } from "./fields";
import type { Layout, Life } from "./world";

/** What only the map decides about a place. */
export interface Scenery {
  parks: Float32Array;
  water: Float32Array;
  highways: Float32Array;
}
export function sceneryOf(city: City, rules: Rules): Scenery {
  const { parks, water, highway } = rules.value;
  const isHighway = (i: number) => city.use[i] === Use.Road && roadKind(city, i) === "highway";
  return {
    parks: spreadFrom((i) => city.use[i] === Use.Park, parks.reach),
    water: spreadFrom((i) => isWater(city, i), water.reach),
    highways: spreadFrom(isHighway, highway.reach),
  };
}

/** How quiet a place is, from 0 to 1. Crowds, pollution and highways end it. */
export function quietOf(rules: Rules, layout: Layout, life: Life, i: number): number {
  const { quiet } = rules.value;
  const { crowd, pollution } = life.surroundings;
  if (layout.scenery.highways[i]) return 0;
  return (
    Math.max(0, 1 - crowd[i]! / quiet.crowd) * Math.max(0, 1 - pollution[i]! / quiet.pollution)
  );
}

export type ValueParts = Record<
  | ("base" | "parks" | "water" | "shopsAround" | "pollution" | "safety" | "highway")
  | ("quiet" | "dirtRoad" | "commute" | "shopping"),
  number
>;

/** The points that make up the land value of a lot. */
export function valueParts(
  city: City,
  rules: Rules,
  layout: Layout,
  life: Life,
  i: number,
): ValueParts {
  const { value } = rules;
  const { scenery, streets } = layout;
  const { surroundings, traffic } = life;
  const isHome = city.use[i] === Use.Homes;
  const isLivedIn = isHome && city.level[i]! > 0;
  const door = streets.door[i]!;
  const { best, worst, jobless, empty } = value.commute;
  const { all, none } = value.shopping;
  return {
    base: value.base,
    parks: Math.min(value.parks.most, scenery.parks[i]! * value.parks.each),
    water: Math.min(value.water.most, scenery.water[i]! * value.water.each),
    shopsAround: Math.min(value.shopsAround.most, surroundings.shops[i]! * value.shopsAround.each),
    pollution: -surroundings.pollution[i]!,
    safety: safetyPoints(rules, surroundings.crime[i]!),
    highway: scenery.highways[i] ? value.highway.points : 0,
    quiet: isHome ? value.quiet.most * quietOf(rules, layout, life, i) : 0,
    dirtRoad: door >= 0 && roadKind(city, door) === "dirt" ? value.dirtRoad : 0,
    commute: isLivedIn
      ? Math.max(worst, best - traffic.minutes[i]!) - traffic.jobless[i]! * jobless
      : isHome
        ? empty
        : 0,
    shopping: isLivedIn ? all + (none - all) * traffic.shopless[i]! : 0,
  };
}
/** The land value these points lead to. */
export const valueOf = (rules: Rules, parts: ValueParts) =>
  Math.max(
    rules.value.least,
    Math.min(
      rules.value.most,
      Object.values(parts).reduce((sum, n) => sum + n, 0),
    ),
  );
