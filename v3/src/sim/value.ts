import type { Rules } from "../balance";
import { type City, density, isWater, roadKind, SIZE, Use } from "./city";
import { safetyPoints } from "./crime";
import { type Area, spread, spreadFrom } from "./fields";
import { groupsOf, parkReach } from "./sites";
import type { Layout, Life } from "./world";

/** What only the map decides about a place. It is only worked out where something is built. */
export interface Scenery {
  parks: Float32Array;
  water: Float32Array;
  highways: Float32Array;
}
/** Every park tile counts 1 where it is, and less farther away. A bigger park is felt farther. */
function parksOf(city: City, rules: Rules, built: Area[]): Float32Array {
  const byReach = new Map<number, Float32Array>();
  for (const park of groupsOf((i) => city.use[i] === Use.Park)) {
    const reach = parkReach(rules, park.length);
    const sources = byReach.get(reach) ?? new Float32Array(SIZE);
    for (const i of park) sources[i] = 1 / (reach + 1);
    byReach.set(reach, sources);
  }
  const all = new Float32Array(SIZE);
  for (const [reach, sources] of byReach)
    spread(sources, reach, built).forEach((n, i) => (all[i]! += n));
  return all;
}
export function sceneryOf(city: City, rules: Rules, built: Area[]): Scenery {
  const { water, highway } = rules.value;
  const isHighway = (i: number) => city.use[i] === Use.Road && roadKind(city, i) === "highway";
  return {
    parks: parksOf(city, rules, built),
    water: spreadFrom((i) => isWater(city, i), water.reach, built),
    highways: spreadFrom(isHighway, highway.reach, built),
  };
}

/**
 * How good a place is to live in style, from 0 to 1: because it is quiet, or because it is busy, green and safe with many
 * Shops. Pollution and highways end both.
 */
export function quietOf(
  rules: Rules,
  layout: Layout,
  life: Pick<Life, "surroundings">,
  i: number,
): number {
  const { quiet, prestige } = rules.value;
  const { crowd, pollution, shops, crime } = life.surroundings;
  if (layout.scenery.highways[i]) return 0;
  const { parks, water } = greenOf(rules, layout, i);
  const green = Math.min(1, (parks + water) / rules.income.at.green);
  const safe = Math.max(0, 1 - crime[i]! / rules.income.at.crime);
  const liked = (prestige.most * (Math.min(1, shops[i]! / prestige.shops) + green) * safe) / 2;
  return (
    Math.max(0, 1 - crowd[i]! / quiet.crowd, liked) *
    Math.max(0, 1 - pollution[i]! / quiet.pollution)
  );
}

export type ValueParts = Record<
  | ("base" | "parks" | "water" | "shopsAround" | "pollution" | "safety" | "highway")
  | ("quiet" | "dirtRoad" | "commute" | "shopping"),
  number
>;

/** The points for the parks and the water near a lot. */
export const greenOf = ({ value }: Rules, { scenery }: Layout, i: number) => ({
  parks: Math.min(value.parks.most, scenery.parks[i]! * value.parks.each),
  water: Math.min(value.water.most, scenery.water[i]! * value.water.each),
});

/** The points that make up the land value of a lot. */
export function valueParts(
  city: City,
  rules: Rules,
  layout: Layout,
  life: Omit<Life, "harvests">,
  i: number,
): ValueParts {
  const { value } = rules;
  const { scenery, streets } = layout;
  const { surroundings, traffic } = life;
  const isHome = city.use[i] === Use.Homes;
  const isEstate = isHome && density(city, i) === "ultralight";
  const isLivedIn = isHome && city.level[i]! > 0;
  const door = streets.door[i]!;
  const { best, worst, jobless, empty } = value.commute;
  const { all, none } = value.shopping;
  const { parks, water } = greenOf(rules, layout, i);
  return {
    base: value.base,
    parks,
    water,
    shopsAround: Math.min(value.shopsAround.most, surroundings.shops[i]! * value.shopsAround.each),
    pollution: -surroundings.pollution[i]!,
    safety: safetyPoints(rules, surroundings.crime[i]!),
    highway: scenery.highways[i] ? value.highway.points : 0,
    quiet: isHome
      ? (isEstate ? value.quiet.estate : value.quiet.most) * quietOf(rules, layout, life, i)
      : 0,
    dirtRoad: door >= 0 && roadKind(city, door) === "dirt" && !isEstate ? value.dirtRoad : 0,
    commute: isLivedIn
      ? Math.max(worst, best - traffic.minutes[i]!) - traffic.jobless[i]! * jobless
      : isHome
        ? empty
        : 0,
    shopping: isLivedIn ? all + (none - all) * traffic.shopless[i]! : 0,
  };
}
/** The land value these points lead to. Written out, because every lot asks and a list for each would be slow. */
export function valueOf({ value }: Rules, p: ValueParts): number {
  const around = p.base + p.parks + p.water + p.shopsAround + p.pollution + p.safety + p.highway;
  const sum = around + p.quiet + p.dirtRoad + p.commute + p.shopping;
  return Math.max(value.least, Math.min(value.most, sum));
}
