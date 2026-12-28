import type { Rules } from "../balance";
import { type At, type BuildingType, type City, isWater, Use, xOf, yOf } from "./city";
import { type Grid, gridOf, type Shares, shareOut } from "./grid";
import { heritageIn, line, type Plan, refuse } from "./plan";
import { isStreet, type Streets } from "./roads";
import { isPaved, type Kind, reportSupply, type SupplyReport } from "./supply";
import type { Layout, Life } from "./world";

const isPlant = (rules: Rules, type: BuildingType) =>
  type in rules.power.makes || type === "waste" || type === "biogas";
const plantsOf = (city: City, rules: Rules) =>
  city.buildings.filter(({ type }) => isPlant(rules, type));

/** Which roads and power lines are joined, and to which plants. */
export const powerGridOf = (city: City, rules: Rules, { lots, door }: Streets): Grid =>
  gridOf({
    carries: (i) => city.powerLine[i] === 1 || isPaved(city, i),
    sources: plantsOf(city, rules).map(({ type, x, y }) => ({
      x,
      y,
      size: rules.buildings[type].size,
    })),
    lots,
    door,
    serves: (i) => isStreet(city, i) && isPaved(city, i),
    reach: rules.power.reach,
  });

/** What each plant makes now, in the order of the grid's sources. */
function madeBy(city: City, rules: Rules, { traffic }: Life): number[] {
  const { makes, waste, biogas } = rules.power;
  const plants = plantsOf(city, rules);
  const count = (type: BuildingType) => plants.filter((each) => each.type === type).length;
  const farms = count("biogas")
    ? city.use.reduce((sum, use) => sum + (use === Use.Farm ? 1 : 0), 0)
    : 0;
  const each = {
    ...makes,
    waste: Math.min(waste.most, traffic.people / waste.peopleEach / count("waste")),
    biogas: Math.min(biogas.most, farms / biogas.farmsEach / count("biogas")),
  };
  return plants.map(({ type }) => each[type as keyof typeof each]);
}

export const powerOf = (city: City, rules: Rules, layout: Layout, life: Life): Shares =>
  shareOut(
    layout.power,
    madeBy(city, rules, life),
    layout.streets.inRows,
    (i) => rules.power.uses[city.level[i]!]!,
  );

/** What a building makes now, or undefined if it is no plant. */
export function powerFrom(city: City, rules: Rules, life: Life, at: { x: number; y: number }) {
  const n = plantsOf(city, rules).findIndex(({ x, y }) => x === at.x && y === at.y);
  return n < 0 ? undefined : madeBy(city, rules, life)[n]!;
}

/** Where a power line can go: also over fields, roads and water. */
const isOpen = (city: City, i: number) =>
  city.use[i] === Use.Farm ||
  (city.use[i] !== Use.Building &&
    city.use[i] !== Use.Park &&
    city.level[i] === 0 &&
    !city.heritage[i]);

export const POWER: Kind = {
  source: "power plant",
  sources: "plants",
  way: "road or line",
  isOpen,
};

/** `waiting` holds the lots that lack only power to grow. */
export const reportPower = (
  city: City,
  rules: Rules,
  { power, streets }: Layout,
  shares: Shares,
  waiting: readonly number[],
): SupplyReport =>
  reportSupply(city, POWER, power, shares, plantsOf(city, rules), streets.lots, waiting);

export const lineUpkeep = (city: City, rules: Rules, i: number) =>
  city.powerLine[i]
    ? rules.power.line.upkeep * (isWater(city, i) ? rules.power.line.overWater : 1)
    : 0;

/** A straight power line. It stays below whatever is built there later. Tiles that carry power already are left out. */
export function planPowerLine(city: City, rules: Rules, from: At, to: At): Plan {
  const all = line(from, to);
  if (!all) return refuse("Power lines are drawn in a straight line on the map");
  const tiles = all.filter((i) => !city.powerLine[i] && !isPaved(city, i));
  if (!tiles.length) return refuse("Power runs here already");
  const taken = tiles.find((i) => !isOpen(city, i));
  if (taken !== undefined)
    return refuse(
      heritageIn(city, [taken]) ?? `Something is in the way at ${xOf(taken)}, ${yOf(taken)}`,
    );
  const { price, upkeep, overWater } = rules.power.line;
  const times = tiles.reduce((sum, i) => sum + (isWater(city, i) ? overWater : 1), 0);
  return {
    price: price * times,
    upkeep: upkeep * times,
    why: null,
    apply: () => {
      for (const i of tiles) city.powerLine[i] = 1;
    },
  };
}
