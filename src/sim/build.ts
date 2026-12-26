import { CLEARING_PRICE, HEIGHT, PRICES, SIDES, WATER_PRICES, WIDTH } from "../balance";
import {
  at,
  type City,
  CIVIC_TILES,
  conducts,
  dice,
  Ground,
  hasRail,
  hasRoad,
  hasWire,
  inside,
  isCivic,
  isZone,
  place,
  plotTiles,
  Tile,
  wreck,
  xOf,
  yOf,
  ZONE_TILES,
} from "./city";

export type Tool = keyof typeof PRICES;
type LineTool = keyof typeof WATER_PRICES;
type ZoneTool = keyof typeof ZONE_TILES;
type CivicTool = Exclude<Tool, LineTool | ZoneTool | "bulldoze">;

/** What a drag from one tile to another would do, before it is done. */
export type Plan = {
  tool: Tool;
  from: number;
  to: number;
  /** Tiles it would change. With a problem, the tiles it was tried on. */
  tiles: number[];
  cost: number;
  /** Why it can't be done, for the player. Null if it can. */
  problem: string | null;
};

const isLine = (tool: Tool): tool is LineTool => tool in WATER_PRICES;
const isZoning = (tool: Tool): tool is ZoneTool => tool in ZONE_TILES;

/** Whether a drag with it makes a line, fills a rectangle, or only moves the one thing it places. */
export const toolShape = (tool: Tool): "line" | "area" | "one" =>
  isLine(tool) ? "line" : isZoning(tool) || tool === "bulldoze" ? "area" : "one";
/** How many tiles wide and high the thing it places is. */
export const toolSide = (tool: Tool): number =>
  toolShape(tool) === "one" ? SIDES[tool as CivicTool] : 1;
/** For a tile of a line or a zone, for a plot cleared, or for a whole building. */
export const priceOf = (tool: Tool, onWater = false): number =>
  onWater && isLine(tool) ? WATER_PRICES[tool] : PRICES[tool];

const CARRIES = { road: hasRoad, rail: hasRail, wire: hasWire } as const;
const LINE_TILES = { road: Tile.Road, rail: Tile.Rail, wire: Tile.Wire } as const;
const CROSSINGS: Record<LineTool, Partial<Record<number, Tile>>> = {
  road: { [Tile.Rail]: Tile.RoadRail, [Tile.Wire]: Tile.RoadWire },
  rail: { [Tile.Road]: Tile.RoadRail, [Tile.Wire]: Tile.RailWire },
  wire: { [Tile.Road]: Tile.RoadWire, [Tile.Rail]: Tile.RailWire },
};

const isWater = (city: City, i: number) => city.ground[i] === Ground.Water;
const dollars = (n: number) => `$${Math.floor(n).toLocaleString("en-US")}`;

/** Whether building here first clears what is there. False if that is not possible, or the player clears by hand. */
function gives(city: City, i: number, tool: Tool): boolean {
  const tile = city.tiles[i]!;
  if (!city.autoBulldoze) return false;
  if (tile === Tile.Trees || tile === Tile.Rubble) return true;
  if (isZoning(tool) || tool === "wire") return false;
  if (isZone(tile)) return city.level[i] === 0 && city.side[city.plot[i]!] === 1;
  return tile === Tile.Wire && !isLine(tool);
}

function inTheWay(tile: number): string {
  if (tile === Tile.Fire) return "It's on fire.";
  if (tile === Tile.Flood) return "It's flooded. Wait for the water to go.";
  if (tile === Tile.Radiation) return "The ground is radioactive. Nothing can be built here.";
  if (tile === Tile.Trees) return "Trees are in the way. Clear them first.";
  if (tile === Tile.Rubble) return "Rubble is in the way. Clear it first.";
  return "Something is in the way. Clear it first.";
}

/** One tile of a line, and the way the line runs there: 1 or `WIDTH`, or 0 at its corner. */
type Stop = { i: number; way: number };

/** The ways to get there: along one side and then the other. The longer side goes first. */
function routes(from: number, to: number): Stop[][] {
  const [x0, y0, x1, y1] = [xOf(from), yOf(from), xOf(to), yOf(to)];
  const between = (a: number, b: number) =>
    Array.from({ length: Math.abs(b - a) + 1 }, (_, n) => a + n * Math.sign(b - a));
  const [xs, ys] = [between(x0, x1), between(y0, y1)];
  const across = (y: number) => xs.map((x) => ({ i: at(x, y), way: 1 }));
  const down = (x: number) => ys.map((y) => ({ i: at(x, y), way: WIDTH }));
  if (from === to) return [across(y0), down(x0)];
  if (y0 === y1) return [across(y0)];
  if (x0 === x1) return [down(x0)];
  const corner = (x: number, y: number) => ({ i: at(x, y), way: 0 });
  const wideFirst = [...across(y0).slice(0, -1), corner(x1, y0), ...down(x1).slice(1)];
  const highFirst = [...down(x0).slice(0, -1), corner(x0, y1), ...across(y1).slice(1)];
  return xs.length >= ys.length ? [wideFirst, highFirst] : [highFirst, wideFirst];
}

/** The tiles on both sides of `i`, along `way` (1 or `WIDTH`), without going over the edge of the map. */
function beside(i: number, way: number): number[] {
  const [x, y] = [xOf(i), yOf(i)];
  const [dx, dy] = way === 1 ? [1, 0] : [0, 1];
  return [
    [x - dx, y - dy],
    [x + dx, y + dy],
  ]
    .filter(([a, b]) => inside(a!, b!))
    .map(([a, b]) => at(a!, b!));
}
const turned = (way: number) => (way === 1 ? WIDTH : 1);

const APART = "Bridges can't touch each other over water.";
/** Why a line can't cross the water here, or null. Bridges run straight from bank to bank and never meet. */
function bridgeProblem(city: City, tool: LineTool, { i, way }: Stop, line: Set<number>) {
  const carries = (each: number) => CARRIES[tool](city.tiles[each]!);
  if (way === 0) return "A bridge can't turn over water.";
  const mine = carries(i);
  if (!mine && city.tiles[i] !== Tile.Empty) return "Bridges can't cross each other.";
  if (beside(i, turned(way)).some((each) => isWater(city, each) && carries(each))) return APART;
  // Where the line ends, there must be land or a bridge to join.
  const ends = beside(i, way);
  if (ends.length < 2) return "A bridge has to reach land on both sides.";
  for (const end of ends) {
    if (line.has(end) || !isWater(city, end)) continue;
    if (!carries(end)) return "A bridge has to reach land on both sides.";
    if (beside(end, turned(way)).some((each) => isWater(city, each) && carries(each))) return APART;
  }
  return null;
}

/** Why a line can't cross the other line that is already on this tile, or null. */
function crossingProblem(city: City, tool: LineTool, { i, way }: Stop) {
  const others = (["road", "rail", "wire"] as const).filter(
    (kind) => kind !== tool && CARRIES[kind](city.tiles[i]!),
  );
  const along = way === 0 ? [...beside(i, 1), ...beside(i, WIDTH)] : beside(i, way);
  const straight =
    way !== 0 && !others.some((kind) => along.some((each) => CARRIES[kind](city.tiles[each]!)));
  return others.length === 0 || straight
    ? null
    : "Roads, rail and power lines can only cross straight over each other.";
}

/** What a line leaves on a tile: null if it needs nothing there. */
function lineTile(city: City, tool: LineTool, i: number): Tile | null {
  const tile = city.tiles[i]!;
  // Buildings and lots carry power themselves, so a wire can start and end in them.
  if (CARRIES[tool](tile) || (tool === "wire" && !hasWire(tile) && conducts(tile))) return null;
  return CROSSINGS[tool][tile] ?? LINE_TILES[tool];
}

type Draft = Omit<Plan, "tool" | "from" | "to">;

function planLine(city: City, tool: LineTool, stops: Stop[]): Draft {
  const line = new Set(stops.map((stop) => stop.i));
  const tiles: number[] = [];
  let cost = 0;
  let problem: string | null = null;
  for (const stop of stops) {
    const { i } = stop;
    const tile = city.tiles[i]!;
    const water = isWater(city, i);
    if (tile === Tile.Flood || tile === Tile.Fire) problem ??= inTheWay(tile);
    else if (water) problem ??= bridgeProblem(city, tool, stop, line);
    else problem ??= crossingProblem(city, tool, stop);
    if (lineTile(city, tool, i) === null) continue;
    tiles.push(i);
    cost += priceOf(tool, water);
    if (tile === Tile.Empty || CROSSINGS[tool][tile]) continue;
    if (gives(city, i, tool)) cost += CLEARING_PRICE;
    else problem ??= inTheWay(tile);
  }
  if (!tiles.length) problem ??= "It's already here.";
  return { tiles, cost, problem };
}

function rectangle(from: number, to: number): number[] {
  const [x0, x1] = [xOf(from), xOf(to)].sort((a, b) => a - b) as [number, number];
  const [y0, y1] = [yOf(from), yOf(to)].sort((a, b) => a - b) as [number, number];
  const tiles: number[] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) tiles.push(at(x, y));
  return tiles;
}

function planZone(city: City, tool: ZoneTool, area: number[]): Draft {
  const tiles = area.filter(
    (i) => !isWater(city, i) && (city.tiles[i] === Tile.Empty || gives(city, i, tool)),
  );
  const cleared = tiles.filter((i) => city.tiles[i] !== Tile.Empty).length;
  const cost = tiles.length * priceOf(tool) + cleared * CLEARING_PRICE;
  return tiles.length
    ? { tiles, cost, problem: null }
    : { tiles: area, cost, problem: "There is no clear land here." };
}

const FIXED: readonly number[] = [Tile.Empty, Tile.Radiation, Tile.Flood, Tile.Fire];
function planBulldoze(city: City, area: number[]): Draft {
  const plots = new Set(
    area.filter((i) => !FIXED.includes(city.tiles[i]!)).map((i) => city.plot[i]!),
  );
  if (plots.size)
    return {
      tiles: [...plots].flatMap((i) => plotTiles(city, i)),
      cost: plots.size * PRICES.bulldoze,
      problem: null,
    };
  const stuck = area.map((i) => city.tiles[i]!).find((tile) => tile !== Tile.Empty);
  const problem =
    stuck === Tile.Radiation
      ? "Radiation can't be cleared. It fades over the years."
      : stuck
        ? inTheWay(stuck)
        : "There is nothing to clear here.";
  return { tiles: area, cost: 0, problem };
}

function planCivic(city: City, tool: CivicTool, to: number): Draft {
  const side = SIDES[tool];
  // Near the edge of the map it moves over to fit. An even side has no middle tile, so `to` is the one up and left of it.
  const fit = (n: number, size: number) =>
    Math.max(0, Math.min(size - side, n - Math.floor((side - 1) / 2)));
  const [x, y] = [fit(xOf(to), WIDTH), fit(yOf(to), HEIGHT)];
  const tiles = rectangle(at(x, y), at(x + side - 1, y + side - 1));
  const blocked = tiles.find((i) => city.tiles[i] !== Tile.Empty && !gives(city, i, tool));
  const cleared = tiles.filter((i) => gives(city, i, tool)).length;
  const shore = tiles.some((i) =>
    [...beside(i, 1), ...beside(i, WIDTH)].some((each) => isWater(city, each)),
  );
  const problem = tiles.some((i) => isWater(city, i))
    ? "It can't stand on water."
    : blocked !== undefined
      ? inTheWay(city.tiles[blocked]!)
      : tool === "seaport" && !shore
        ? "A seaport has to touch water."
        : null;
  return { tiles, cost: priceOf(tool) + cleared * CLEARING_PRICE, problem };
}

/**
 * Lines for roads, rail and wire. Rectangles for zones and the bulldozer. One building otherwise, centered on `to`.
 * Changes nothing. A building's top left tile is the first in `tiles`.
 */
export function planBuild(city: City, tool: Tool, from: number, to: number): Plan {
  let draft: Draft;
  if (isLine(tool)) {
    const drafts = routes(from, to).map((stops) => planLine(city, tool, stops));
    // The second way is only for getting round a problem, not for doubling a line that is already there.
    draft = drafts.find((each) => !each.problem || !each.tiles.length) ?? drafts[0]!;
  } else if (isZoning(tool)) draft = planZone(city, tool, rectangle(from, to));
  else if (tool === "bulldoze") draft = planBulldoze(city, rectangle(from, to));
  else draft = planCivic(city, tool, to);
  if (!draft.problem && draft.cost > city.funds)
    draft.problem = `This costs ${dollars(draft.cost)}, and the city has ${dollars(Math.max(0, city.funds))}.`;
  return { tool, from, to, ...draft };
}

/** Which side of the building that starts at `first` has the most water beside it: 0 is south, then west, north and east. */
export function waterSide(city: City, first: number, side: number): number {
  const [x, y] = [xOf(first), yOf(first)];
  const wet = (at: (n: number) => [number, number]) =>
    Array.from({ length: side }, (_, n) => at(n)).filter(
      ([a, b]) => inside(a, b) && isWater(city, b * WIDTH + a),
    ).length;
  const sides = [
    wet((n) => [x + n, y + side]),
    wet((n) => [x - 1, y + n]),
    wet((n) => [x + n, y - 1]),
    wet((n) => [x + side, y + n]),
  ];
  return sides.indexOf(Math.max(...sides));
}

/** Does it and takes the money. False if it has a problem. The city may have changed since, so it is planned again first. */
export function build(city: City, { tool, from, to }: Plan): boolean {
  const { tiles, cost, problem } = planBuild(city, tool, from, to);
  if (problem) return false;
  city.funds -= cost;
  const look = () => dice(city, 256);
  if (isLine(tool)) for (const i of tiles) place(city, i, lineTile(city, tool, i)!, 1, look());
  else if (isZoning(tool)) for (const i of tiles) place(city, i, ZONE_TILES[tool], 1, look());
  else if (tool === "bulldoze")
    for (const i of new Set(tiles.map((each) => city.plot[each]!))) {
      const built = isCivic(city.tiles[i]!) || city.level[i]! > 0;
      wreck(city, i, built ? Tile.Rubble : Tile.Empty);
    }
  else {
    const [first, side] = [tiles[0]!, SIDES[tool]];
    // A seaport's look says where its water is, in its last two bits.
    const seen = tool === "seaport" ? (look() & ~3) | waterSide(city, first, side) : look();
    place(city, first, CIVIC_TILES[tool], side, seen);
  }
  return true;
}
