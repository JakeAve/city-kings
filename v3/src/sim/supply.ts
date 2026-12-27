import {
  type At,
  type Building,
  type BuildingType,
  type City,
  roadKind,
  Use,
  xOf,
  yOf,
} from "./city";
import { type Gap, gapsOf, type Grid, type Shares, supplyOf } from "./grid";
import { isRoad } from "./roads";

// What the city says about power and water: who goes without, and where to mend it.

/** Every road but dirt carries power and water. */
export const isPaved = (city: City, i: number) => isRoad(city, i) && roadKind(city, i) !== "dirt";

/** Power or water. */
export interface Kind {
  /** What makes it: one, and many. */
  source: string;
  sources: string;
  /** What a missing tile should become. */
  way: string;
  /** Where that can be built. */
  isOpen: (city: City, i: number) => boolean;
  /** Where it can't turn, such as a bridge over water. */
  isStraight?: (city: City, i: number) => boolean;
}

/** Why a network has too little, and where to mend it. */
export interface Lack {
  why: string | null;
  /** The first tile that is missing between it and a network with a source. */
  breakAt: At | null;
  /** How many tiles are missing. */
  missing: number;
}
const reaches = (grid: Grid, net: number) => grid.order.some((lot) => grid.uses[lot] === net);

/** Answers for every network of the city what it lacks. */
export function lacksOf(
  city: City,
  kind: Kind,
  grid: Grid,
  { nets }: Shares,
): (net: number) => Lack {
  let gaps: Map<number, Gap> | undefined;
  const say = (why: string | null, gap?: Gap): Lack => ({
    why,
    breakAt: gap ? [xOf(gap.at), yOf(gap.at)] : null,
    missing: gap?.missing ?? 0,
  });
  return (net) => {
    if (net < 0) return say("No paved road in reach");
    const { makes, uses } = nets[net]!;
    if (net < grid.fed) {
      if (!reaches(grid, net)) return say("No lots are joined to it");
      if (uses <= makes) return say(null);
      return say(`It needs ${uses} and its ${kind.sources} make ${Math.floor(makes)}`);
    }
    if (!grid.fed) return say(`The city has no ${kind.source}`);
    gaps ??= gapsOf(
      grid,
      (i) => kind.isOpen(city, i),
      (i) => kind.isStraight?.(city, i) ?? false,
    );
    const gap = gaps.get(net);
    const apart = `Not joined to a ${kind.source}`;
    if (!gap) return say(`${apart}, and there is no free way to one`);
    const tiles = gap.missing === 1 ? "a tile" : `${gap.missing} tiles`;
    return say(`${apart}: ${tiles} of ${kind.way} missing at ${xOf(gap.at)}, ${yOf(gap.at)}`, gap);
  };
}

/** One joined part of the city. */
export interface SupplyNetwork {
  /** Lots that go without, and lots that lack only this to grow. */
  dark: number;
  waiting: number;
  /** The dark lot in the middle of the others, or else a place on the network. */
  at: At;
  makes: number;
  uses: number;
  sources: BuildingType[];
  lack: Lack;
}
export interface SupplyReport {
  /** What is made for somebody. */
  makes: number;
  /** What is made on networks without a lot. */
  idle: number;
  uses: number;
  dark: number;
  waiting: number;
  /** The parts with a source, or with lots that need one. The most dark lots first. */
  networks: SupplyNetwork[];
}

/** `sources` are in the order of the grid's own. `waiting` holds the lots that lack only this to grow. */
export function reportSupply(
  city: City,
  kind: Kind,
  grid: Grid,
  shares: Shares,
  sources: readonly Building[],
  lots: readonly number[],
  waiting: readonly number[],
): SupplyReport {
  const lackOf = lacksOf(city, kind, grid, shares);
  const groups = new Map<number, { dark: number[]; waiting: number }>();
  const groupOf = (net: number) => {
    const group = groups.get(net) ?? { dark: [], waiting: 0 };
    groups.set(net, group);
    return group;
  };
  for (const net of grid.sources) groupOf(net);
  for (const i of lots) if (shares.dark[i]) groupOf(grid.uses[i]!).dark.push(i);
  for (const i of waiting) groupOf(grid.uses[i]!).waiting++;

  let idle = 0;
  const networks = [...groups].map(([net, { dark, waiting: count }]): SupplyNetwork => {
    const own = sources.filter((_, n) => grid.sources[n] === net);
    const at = dark.length ? middleOf(dark) : own.length ? null : grid.net.indexOf(net);
    const makes = shares.nets[net]?.makes ?? 0;
    if (own.length && !reaches(grid, net)) idle += makes;
    return {
      dark: dark.length,
      waiting: count,
      at: at === null ? [own[0]!.x, own[0]!.y] : [xOf(at), yOf(at)],
      makes,
      uses: shares.nets[net]?.uses ?? dark.length,
      sources: own.map(({ type }) => type),
      lack: lackOf(net),
    };
  });
  networks.sort((a, b) => b.dark - a.dark || b.waiting - a.waiting || b.uses - a.uses);
  const sum = (key: "makes" | "uses" | "dark" | "waiting") =>
    networks.reduce((all, each) => all + each[key], 0);
  return {
    makes: sum("makes") - idle,
    idle,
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

/** The power or water of one tile. */
export interface SupplyHere {
  /** False for a lot that goes without, or a network that has none. */
  on: boolean;
  /** What the whole network makes and uses. */
  makes: number;
  uses: number;
  lack: Lack;
}
/** Undefined for a tile that neither carries nor uses it. */
export function supplyAt(
  city: City,
  kind: Kind,
  grid: Grid,
  shares: Shares,
  i: number,
): SupplyHere | undefined {
  const isLot = city.use[i]! >= Use.Homes && city.use[i]! <= Use.Farm;
  const net = isLot ? grid.uses[i]! : grid.net[i]!;
  if (!isLot && net < 0) return undefined;
  const { makes, uses } = isLot ? supplyOf(grid, shares, i) : shares.nets[net]!;
  return {
    on: makes > 0 && !shares.dark[i],
    makes,
    uses,
    lack: lacksOf(city, kind, grid, shares)(net),
  };
}

/** For a map: 1 where there is some. A half where a road, line or lot goes without. */
export function supplyLayer({ net, uses }: Grid, { nets, dark }: Shares, i: number): number {
  const at = Math.max(net[i]!, uses[i]!);
  if (at < 0) return dark[i]! / 2;
  return nets[at]!.makes > 0 && !dark[i] ? 1 : 0.5;
}
