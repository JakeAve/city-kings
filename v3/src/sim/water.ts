import type { Rules } from "../balance";
import { type Building, type City, isWater, Use } from "./city";
import { type Grid, gridOf, type Shares, shareOut } from "./grid";
import { plotOf } from "./land";
import { isStreet, type Streets } from "./roads";
import { isPaved, type Kind, reportSupply, type SupplyNetwork, type SupplyReport } from "./supply";
import { type Layout, type Life, lifeOf } from "./world";

const sourcesOf = (city: City, rules: Rules) =>
  city.buildings.filter(({ type }) => type in rules.water.makes);

/** Which roads are joined, and to which pumps and towers. */
export const waterGridOf = (city: City, rules: Rules, { lots, door }: Streets): Grid =>
  gridOf({
    carries: (i) => isPaved(city, i),
    sources: sourcesOf(city, rules).map(({ type, x, y }) => ({
      x,
      y,
      size: rules.buildings[type].size,
    })),
    lots,
    door,
    serves: (i) => isStreet(city, i) && isPaved(city, i),
    reach: rules.water.reach,
  });

/** What a pump or tower gives. */
export interface WaterFrom {
  makes: number;
  /** What it gives where the water is clean. */
  most: number;
  why: string | null;
}
/** Undefined for a building that gives no water. */
export function waterFrom(
  city: City,
  rules: Rules,
  { surroundings }: Pick<Life, "surroundings">,
  building: Building,
): WaterFrom | undefined {
  const { makes, dirt } = rules.water;
  if (!(building.type in makes)) return undefined;
  const most = makes[building.type as keyof typeof makes];
  const plot = plotOf(rules, building);
  const pollution = plot.reduce((sum, i) => sum + surroundings.pollution[i]!, 0) / plot.length;
  if (building.type !== "pump" || pollution <= dirt.clean) return { makes: most, most, why: null };
  const isNear = (other: Building) => {
    const gap = (axis: "x" | "y") => {
      const [first, last] = other[axis] < building[axis] ? [other, building] : [building, other];
      return last[axis] - first[axis] - rules.buildings[first.type].size + 1;
    };
    return Math.max(gap("x"), gap("y")) <= dirt.treats;
  };
  if (city.buildings.some((each) => each.type === "treatment" && isNear(each)))
    return { makes: most, most, why: null };
  // Changed rules can put `worst` below `clean`.
  const part = pollution >= dirt.worst ? 1 : (pollution - dirt.clean) / (dirt.worst - dirt.clean);
  return {
    makes: Math.round(most * (1 - part * (1 - dirt.least))),
    most,
    why: `Pollution here is ${Math.round(pollution)} and a pump works fully up to ${dirt.clean}. Clean up, move it, or build a treatment plant within ${dirt.treats} tiles`,
  };
}
/** The same for a building that isn't there yet, in a few words. */
export function giveAt(city: City, rules: Rules, building: Building): string {
  const { makes, most, why } = waterFrom(city, rules, lifeOf(city), building)!;
  return why ? `${makes} of ${most} water. ${why}` : `${makes} water`;
}

export const waterOf = (city: City, rules: Rules, layout: Layout, life: Life): Shares =>
  shareOut(
    layout.water,
    sourcesOf(city, rules).map((each) => waterFrom(city, rules, life, each)!.makes),
    layout.streets.inRows,
    (i) => rules.water.uses[city.level[i]!]!,
  );

export const WATER: Kind = {
  source: "pump or water tower",
  sources: "pumps and towers",
  way: "paved road",
  // A dirt road is in the way of nothing: it becomes a paved one.
  isOpen: (city, i) => city.use[i]! < Use.Park && city.level[i] === 0 && !city.heritage[i],
  isStraight: isWater,
};

/** As for power, but lots without water are dry. */
type Dry<T> = Omit<T, "dark"> & { dry: number };
export interface WaterReport extends Dry<Omit<SupplyReport, "networks">> {
  networks: Dry<SupplyNetwork>[];
  /** Pumps that pollution takes something from. */
  dirtyPumps: ({ x: number; y: number } & WaterFrom)[];
}
export function reportWater(
  city: City,
  rules: Rules,
  { water, streets }: Layout,
  life: Life,
  shares: Shares,
  waiting: readonly number[],
): WaterReport {
  const sources = sourcesOf(city, rules);
  const all = reportSupply(city, WATER, water, shares, sources, streets.lots, waiting);
  const { dark, networks, ...rest } = all;
  return {
    dry: dark,
    ...rest,
    networks: networks.map(({ dark: dry, ...each }) => ({ dry, ...each })),
    dirtyPumps: sources.flatMap((each) => {
      const from = waterFrom(city, rules, life, each)!;
      return from.why ? [{ x: each.x, y: each.y, ...from }] : [];
    }),
  };
}
