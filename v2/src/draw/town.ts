// What stands on each tile right now, and what has changed since the last look.

import { modelFor } from "../art";
import { HEIGHT, WIDTH } from "../balance";
import { at, type City, Ground, isBuilding, SIZE, Tile, xOf, yOf } from "../sim/city";
import { CELLS, heightsOf } from "./heights";
import { hash, noise } from "./light";
import { EAST_WEST, isStraight, roadJoins, wireJoins } from "./net";
import { orderPlots } from "./order";
import { CINDERS, darkOf, LAMPS, type Piece, pieceOf, poleFor, RUBBLE, WOODS } from "./props";

/** One lantern in this many is on. */
const LANTERNS = 5;
/** Only some lanterns of a big park are on, or it would be one sheet of light. The first of any park always is. */
function isParkLit({ tiles }: City, i: number): boolean {
  const [x, y] = [xOf(i), yOf(i)];
  const goesOn = (x > 0 && tiles[i - 1] === Tile.Park) || (y > 0 && tiles[i - WIDTH] === Tile.Park);
  return !goesOn || (x + y * 2) % LANTERNS === 0;
}

/** What stands on a plot, by its top left tile. Null if there is nothing upright there. */
function pieceAt(city: City, i: number): Piece | null {
  if (city.plot[i] !== i) return null;
  const tile = city.tiles[i]!;
  if (isBuilding(tile)) {
    const model = modelFor(tile, city.side[i]!, city.level[i]!, city.look[i]!);
    const bright = city.powered[i] && (tile !== Tile.Park || isParkLit(city, i));
    return pieceOf(bright ? model : darkOf(model));
  }
  const n = Math.floor(hash(i, 3) * 1000);
  switch (tile) {
    case Tile.Trees: {
      // Pines keep together.
      const pines = noise(xOf(i) / 9, yOf(i) / 9, 4) > 0.62;
      return WOODS[pines ? 11 + (n % 5) : n % 11]!;
    }
    case Tile.Rubble:
      return RUBBLE[n % RUBBLE.length]!;
    case Tile.Fire:
      return CINDERS[n % CINDERS.length]!;
    case Tile.Road: {
      const mask = roadJoins(city, i);
      if (!isStraight(mask) || (xOf(i) + yOf(i)) % 2) return null;
      const turn = (xOf(i) + yOf(i)) % 4 ? 2 : 0;
      return LAMPS[mask === EAST_WEST ? turn : turn + 1]!;
    }
    case Tile.Wire:
      return poleFor(wireJoins(city, i), false);
    case Tile.RoadWire:
    case Tile.RailWire:
      return poleFor(wireJoins(city, i), true);
    default:
      return null;
  }
}

/** A tile that looks different now, and what stood on it before. */
export type Change = { i: number; before: Piece | null };

/** Tiles away that a change can be seen: a crosswalk depends on the junction beside it, and that on its own neighbors.
 * Parks look at what is beside them too. */
const FAR_JOIN = 2;

export class Town {
  city: City | null = null;
  readonly pieces: (Piece | null)[] = Array.from({ length: SIZE }, () => null);
  /** How high whatever covers a tile is at its highest. `heightAt` knows more. */
  readonly heights = new Float32Array(SIZE);
  roads: number[] = [];
  /** Open water, and floods. */
  waters: number[] = [];
  /** Goes up whenever anything changes. */
  version = 0;
  private seen: Record<
    "tiles" | "level" | "look" | "ground" | "side" | "powered",
    Uint8Array
  > | null = null;
  /** The city's own, as it was at the last look. Between looks the city can change, and `pieces` doesn't. */
  readonly plot = new Uint16Array(SIZE);
  private orders: { order: Uint16Array; rank: Uint16Array }[] = [];
  /** The highest anything reaches. */
  tallest = 0;
  /** Plots with lamps or lit signs. */
  glowing: number[] = [];
  /** Plots with chimneys in use. */
  smoking: number[] = [];

  /** Looks at the city again. Says what changed, or "all" for another city. */
  sync(city: City): Change[] | "all" {
    const { seen } = this;
    const marks = new Set<number>();
    const fresh = !seen || this.city !== city;
    if (!fresh)
      for (let i = 0; i < SIZE; i++) {
        if (
          seen.tiles[i] !== city.tiles[i] ||
          seen.level[i] !== city.level[i] ||
          seen.look[i] !== city.look[i] ||
          seen.ground[i] !== city.ground[i] ||
          seen.side[i] !== city.side[i] ||
          seen.powered[i] !== city.powered[i] ||
          this.plot[i] !== city.plot[i]
        )
          marks.add(i);
      }
    if (!fresh && !marks.size) return [];

    this.city = city;
    this.version++;
    this.orders = [];
    const { tiles, level, look, ground, side, powered } = city;
    if (fresh)
      this.seen = {
        tiles: tiles.slice(),
        level: level.slice(),
        look: look.slice(),
        ground: ground.slice(),
        side: side.slice(),
        powered: powered.slice(),
      };
    else {
      seen.tiles.set(tiles);
      seen.level.set(level);
      seen.look.set(look);
      seen.ground.set(ground);
      seen.side.set(side);
      seen.powered.set(powered);
    }
    this.plot.set(city.plot);

    const joined = new Set(marks);
    for (const i of marks) {
      const [x, y] = [xOf(i), yOf(i)];
      for (let dy = -FAR_JOIN; dy <= FAR_JOIN; dy++)
        for (let dx = -FAR_JOIN; dx <= FAR_JOIN; dx++) {
          const [col, row] = [x + dx, y + dy];
          if (Math.abs(dx) + Math.abs(dy) > FAR_JOIN) continue;
          if (col < 0 || row < 0 || col >= WIDTH || row >= HEIGHT) continue;
          const j = row * WIDTH + col;
          if ((tiles[j]! >= Tile.Road && tiles[j]! <= Tile.RailWire) || tiles[j] === Tile.Park)
            joined.add(j);
        }
    }
    const changes: Change[] = [];
    for (const i of fresh ? tiles.keys() : joined) {
      changes.push({ i, before: this.pieces[i]! });
      this.pieces[i] = pieceAt(city, i);
    }
    this.roads = [];
    this.waters = [];
    this.glowing = [];
    this.smoking = [];
    this.tallest = 0;
    for (let i = 0; i < SIZE; i++) {
      const tile = tiles[i]!;
      const piece = this.pieces[i];
      // Also where nothing changed: a plot's level and look are kept only at its top left tile.
      this.heights[i] = this.pieces[city.plot[i]!]?.height ?? 0;
      if (piece) {
        this.tallest = Math.max(this.tallest, piece.height);
        if (piece.lights.length) this.glowing.push(i);
        if (tile === Tile.Coal || tile === Tile.Nuclear || (tile === Tile.Works && level[i]! > 2))
          this.smoking.push(i);
      }
      if (tile === Tile.Road || tile === Tile.RoadRail || tile === Tile.RoadWire)
        this.roads.push(i);
      if (tile === Tile.Flood || (tile === Tile.Empty && ground[i] === Ground.Water))
        this.waters.push(i);
    }
    return fresh ? "all" : changes;
  }

  /** How high what stands at this place on the map is right there. */
  heightAt(x: number, y: number): number {
    const i = at(Math.floor(x), Math.floor(y));
    if (!this.heights[i]) return 0;
    const first = this.plot[i]!;
    const piece = this.pieces[first]!;
    const col = Math.floor((x - xOf(first)) * CELLS);
    const row = Math.floor((y - yOf(first)) * CELLS);
    return heightsOf(piece)[row * piece.model.side * CELLS + col]!;
  }

  /** Every plot, back to front for this way of looking, and the place of each tile's plot in that order. */
  order(quarter: number) {
    let found = this.orders[quarter];
    if (!found) {
      const { plot, side } = this.city!;
      const order = orderPlots(plot, side, quarter);
      const places = new Uint16Array(SIZE);
      order.forEach((i, n) => (places[i] = n));
      found = { order, rank: plot.map((first) => places[first]!) };
      this.orders[quarter] = found;
    }
    return found;
  }
}
