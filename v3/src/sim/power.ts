import type { Rules } from "../balance";
import { type At, type BuildingType, type City, isWater, roadKind, Use, xOf, yOf } from "./city";
import { type Gap, gapsOf, type Grid, gridOf, type Shares, shareOut, supplyOf } from "./grid";
import { line, type Plan, refuse } from "./plan";
import { isRoad, isStreet, type Streets } from "./roads";
import type { Layout, Life } from "./world";

const isPlant = (rules: Rules, type: BuildingType) =>
  type in rules.power.makes || type === "waste" || type === "biogas";
const plantsOf = (city: City, rules: Rules) =>
  city.buildings.filter(({ type }) => isPlant(rules, type));
const isPaved = (city: City, i: number) => isRoad(city, i) && roadKind(city, i) !== "dirt";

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
    layout.streets.lots,
    (i) => rules.power.uses[city.level[i]!]!,
  );

/** What a building makes now, or undefined if it is no plant. */
export function powerFrom(city: City, rules: Rules, life: Life, at: { x: number; y: number }) {
  const n = plantsOf(city, rules).findIndex(({ x, y }) => x === at.x && y === at.y);
  return n < 0 ? undefined : madeBy(city, rules, life)[n]!;
}

/** Why a network has too little power, and where to mend it. */
export interface Lack {
  why: string | null;
  /** The first tile that is missing between it and a network with a plant. */
  breakAt: At | null;
  /** How many tiles of road or power line are missing. */
  missing: number;
}
/** Where a power line can go: also over fields, roads and water. */
const isOpen = (city: City, i: number) =>
  city.use[i] === Use.Farm ||
  (city.use[i] !== Use.Building && city.use[i] !== Use.Park && city.level[i] === 0);

/** Answers for every network of the city what it lacks. */
export function lacksOf(city: City, grid: Grid, { nets }: Shares): (net: number) => Lack {
  let gaps: Map<number, Gap> | undefined;
  const say = (why: string | null, gap?: Gap): Lack => ({
    why,
    breakAt: gap ? [xOf(gap.at), yOf(gap.at)] : null,
    missing: gap?.missing ?? 0,
  });
  return (net) => {
    if (net < 0) return say("No paved road in reach");
    const { makes, uses } = nets[net]!;
    if (net < grid.fed)
      return say(uses > makes ? `It needs ${uses} and its plants make ${Math.floor(makes)}` : null);
    if (!grid.fed) return say("The city has no power plant");
    gaps ??= gapsOf(grid, (i) => isOpen(city, i));
    const gap = gaps.get(net);
    if (!gap) return say("Not joined to a power plant, and there is no free way to one");
    const tiles = gap.missing === 1 ? "a tile" : `${gap.missing} tiles`;
    const place = `${xOf(gap.at)}, ${yOf(gap.at)}`;
    return say(`Not joined to a power plant: ${tiles} of road or line missing at ${place}`, gap);
  };
}

/** One joined part of the city. */
export interface PowerNetwork {
  /** Lots without power, and lots that lack only power to grow. */
  dark: number;
  waiting: number;
  /** The dark lot in the middle of the others, or else a place on the network. */
  at: At;
  makes: number;
  uses: number;
  plants: BuildingType[];
  lack: Lack;
}
export interface PowerReport {
  makes: number;
  uses: number;
  dark: number;
  waiting: number;
  /** The parts with a plant, or with lots that need one. The most dark lots first. */
  networks: PowerNetwork[];
}

/** `waiting` holds the lots that lack only power to grow. */
export function reportPower(
  city: City,
  rules: Rules,
  { power: grid, streets }: Layout,
  shares: Shares,
  waiting: readonly number[],
): PowerReport {
  const lackOf = lacksOf(city, grid, shares);
  const plants = plantsOf(city, rules);
  const groups = new Map<number, { dark: number[]; waiting: number }>();
  const groupOf = (net: number) => {
    const group = groups.get(net) ?? { dark: [], waiting: 0 };
    groups.set(net, group);
    return group;
  };
  for (const net of grid.sources) groupOf(net);
  for (const i of streets.lots) if (shares.dark[i]) groupOf(grid.uses[i]!).dark.push(i);
  for (const i of waiting) groupOf(grid.uses[i]!).waiting++;

  const networks = [...groups].map(([net, { dark, waiting: count }]): PowerNetwork => {
    const own = plants.filter((_, n) => grid.sources[n] === net);
    const at = dark.length ? middleOf(dark) : own.length ? null : grid.net.indexOf(net);
    return {
      dark: dark.length,
      waiting: count,
      at: at === null ? [own[0]!.x, own[0]!.y] : [xOf(at), yOf(at)],
      makes: shares.nets[net]?.makes ?? 0,
      uses: shares.nets[net]?.uses ?? dark.length,
      plants: own.map(({ type }) => type),
      lack: lackOf(net),
    };
  });
  networks.sort((a, b) => b.dark - a.dark || b.waiting - a.waiting || b.uses - a.uses);
  const sum = (key: "makes" | "uses" | "dark" | "waiting") =>
    networks.reduce((all, each) => all + each[key], 0);
  return {
    makes: sum("makes"),
    uses: sum("uses"),
    dark: sum("dark"),
    waiting: sum("waiting"),
    networks,
  };
}
function middleOf(tiles: readonly number[]): number {
  const mean = (of: (i: number) => number) =>
    tiles.reduce((sum, i) => sum + of(i), 0) / tiles.length;
  const [x, y] = [mean(xOf), mean(yOf)];
  const away = (i: number) => Math.hypot(xOf(i) - x, yOf(i) - y);
  return tiles.reduce((best, i) => (away(i) < away(best) ? i : best));
}

/** Everything about the power of one tile. */
export interface PowerHere {
  /** False for a lot that goes without, or a network without power. */
  on: boolean;
  /** What the whole network makes and uses. */
  makes: number;
  uses: number;
  lack: Lack;
}
export function powerAt(city: City, layout: Layout, shares: Shares, i: number): PowerHere {
  const { power: grid } = layout;
  const isLot = city.use[i]! >= Use.Homes && city.use[i]! <= Use.Farm;
  const net = isLot ? grid.uses[i]! : grid.net[i]!;
  const { makes, uses } = isLot ? supplyOf(grid, shares, i) : (shares.nets[net] ?? NONE);
  return {
    on: makes > 0 && !shares.dark[i],
    makes,
    uses,
    lack: lacksOf(city, grid, shares)(net),
  };
}
const NONE = { makes: 0, uses: 0 };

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
  if (taken !== undefined) return refuse(`Something is in the way at ${xOf(taken)}, ${yOf(taken)}`);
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
