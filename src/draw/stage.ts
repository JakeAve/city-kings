// The standing city: what it takes to put it on a canvas, whole or a part at a time.

import { isOver, LIGHT, lit, type Look, project } from "../art/paint";
import { HEIGHT, WIDTH } from "../balance";
import { at, Ground, inside, Tile } from "../sim/city";
import { lookOf, meet, originOf, placeAt, type Rect, type Size, tileAt } from "./camera";
import { areWoodsFlat, type GroundMap } from "./ground";
import type { Pen } from "./light";
import type { View } from "./index";
import { quarterOf } from "./order";
import type { Piece } from "./props";
import { boxOf, type Sprites, stamp, stampPart } from "./sprites";
import type { Town } from "./town";

/** One way of looking at the city, and the pictures made for it. */
export type Stage = {
  town: Town;
  ground: GroundMap;
  look: Look;
  sprites: Sprites;
  /** Whether a layer is over it. */
  faded: boolean;
  /** Not moving, so there is time to paint a picture that turns out to be missing. */
  settled: boolean;
};

/** Plots, back to front, and where each one's top left lands in projected pixels. */
export type Standing = { plots: number[]; xs: number[]; ys: number[] };

/** Everything standing in `box` (projected pixels). */
export function standing({ town, look, sprites }: Stage, box: Rect): Standing {
  const { order } = town.order(quarterOf(look.yaw));
  const { scale } = look;
  const [ax, ay] = project(look, 1, 0);
  const [bx, by] = project(look, 0, 1);
  const wide = 9 * scale;
  const high = (town.tallest + 1) * scale + 1;
  const found: Standing = { plots: [], xs: [], ys: [] };
  const flatWoods = areWoodsFlat(scale);
  for (const i of order) {
    const piece = town.pieces[i];
    if (!piece || (flatWoods && town.city!.tiles[i] === Tile.Trees)) continue;
    const x = i % WIDTH;
    const y = (i - x) / WIDTH;
    const px = x * ax + y * bx;
    const py = x * ay + y * by;
    if (px < box.x0 - wide || px > box.x1 + wide) continue;
    if (py < box.y0 - wide || py > box.y1 + wide + high) continue;
    const s = sprites.find(piece, "body");
    if (!s.width) continue;
    const grow = scale / s.scale;
    const [left, top] = [px + s.left * grow, py + s.top * grow];
    if (left - 1 > box.x1 || top - 1 > box.y1) continue;
    if (left + s.width * grow + 1 < box.x0 || top + s.height * grow + 1 < box.y0) continue;
    found.plots.push(i);
    found.xs.push(px);
    found.ys.push(py);
  }
  return found;
}

/** Makes the pictures for these plots. False if it ran out of time first. */
export function makeAll({ town, sprites }: Stage, { plots }: Standing, until: number): boolean {
  for (const i of plots) {
    const piece = town.pieces[i]!;
    if (sprites.find(piece, "body").sheet) continue;
    if (performance.now() > until) return false;
    sprites.get(piece, "body");
  }
  return true;
}

let turn = 0;
/**
 * While the view turns: makes missing pictures first, then paints others again, until time runs out, going on where the last
 * frame stopped. The ones left are a step or two behind, which doesn't show in motion. True if none are left.
 */
export function freshenSome({ town, sprites }: Stage, { plots }: Standing, until: number): boolean {
  const pieces = new Set<Piece>();
  for (const i of plots) pieces.add(town.pieces[i]!);
  const old = [...pieces].filter((piece) => !sprites.isFresh(sprites.find(piece, "body")));
  const wait = (piece: Piece) =>
    (sprites.find(piece, "body").sheet ? 1e6 : 0) + ((piece.id - turn) & 0xffff);
  old.sort((a, b) => wait(a) - wait(b));
  for (const piece of old) {
    if (performance.now() > until) return false;
    sprites.freshen(piece, "body");
    turn = piece.id + 1;
  }
  return true;
}

const FADED = 0.28;
/** What a layer is laid over: pale by day, dark by night. */
const VEIL = { day: "#dfe5ec", dusk: "#241c2c", night: "#0a101c" } as const;

/**
 * Paints the city that is in `box`. The map's 0, 0 goes at x, y. All the pictures have to be made already, because painting
 * and stamping by turns is slow. `fallback` lets the ground be coarse where the fine one isn't ready.
 */
export function paintCity(
  pen: Pen,
  stage: Stage,
  { plots, xs, ys }: Standing,
  box: Rect,
  x: number,
  y: number,
  fallback: boolean,
) {
  const { town, ground, look, sprites, faded } = stage;
  const [left, top, width, height] = [box.x0 + x, box.y0 + y, box.x1 - box.x0, box.y1 - box.y0];
  pen.fillStyle = faded ? VEIL[look.time] : LIGHT[look.time].sky;
  pen.fillRect(left, top, width, height);
  if (!faded) sides(pen, stage, x, y);
  ground.draw(pen, look, box, x, y, fallback);
  if (faded) {
    pen.fillStyle = VEIL[look.time];
    pen.globalAlpha = 0.62;
    pen.fillRect(left, top, width, height);
    pen.globalAlpha = FADED;
  }
  plots.forEach((i, n) =>
    stamp(pen, sprites.find(town.pieces[i]!, "body"), x + xs[n]!, y + ys[n]!, look.scale),
  );
  pen.globalAlpha = 1;
}

/** How deep the block of earth that the map stands on is, in tiles. */
const DEEP = 1.1;
/** The cut edges of the map that face the viewer: grass, earth and water. */
function sides(pen: Pen, { town, look }: Stage, x: number, y: number) {
  const { ground } = town.city!;
  const [sin, cos] = [Math.sin(look.yaw), Math.cos(look.yaw)];
  const quad = (
    a: [number, number],
    b: [number, number],
    z0: number,
    z1: number,
    color: string,
  ) => {
    pen.fillStyle = color;
    pen.beginPath();
    for (const [px, py] of [
      project(look, ...a, z1),
      project(look, ...b, z1),
      project(look, ...b, z0),
      project(look, ...a, z0),
    ])
      pen.lineTo(x + px, y + py);
    pen.fill();
  };
  const side = (
    length: number,
    spot: (n: number) => [number, number],
    tile: (n: number) => number,
    square: number,
  ) => {
    const ink = (color: string) => lit(color, look.time, square);
    quad(spot(0), spot(length), -DEEP, 0, ink("#7a5e42"));
    quad(spot(0), spot(length), -DEEP, -0.62, ink("#5f4a38"));
    quad(spot(0), spot(length), -0.1, 0, ink("#66713f"));
    for (let n = 0, from = -1; n <= length; n++) {
      const wet = n < length && ground[tile(n)] === Ground.Water;
      if (wet && from < 0) from = n;
      if (wet || from < 0) continue;
      quad(spot(from + 0.1), spot(n - 0.1), -0.5, 0, ink("#3f7284"));
      from = -1;
    }
  };
  if (Math.abs(sin) > 0.001) {
    const edge = sin > 0 ? WIDTH : 0;
    side(
      HEIGHT,
      (n) => [edge, n],
      (n) => at(sin > 0 ? WIDTH - 1 : 0, n),
      0.15,
    );
  }
  if (Math.abs(cos) > 0.001) {
    const edge = cos > 0 ? HEIGHT : 0;
    side(
      WIDTH,
      (n) => [n, edge],
      (n) => at(n, cos > 0 ? HEIGHT - 1 : 0),
      0.4,
    );
  }
}

/** Steps toward the viewer that something at a place could be hidden by. */
const STEP = 0.125;
/** Whether something small at x, y, z is behind another building. Close to right, but not to the pixel. */
export function isHidden({ town, look }: Stage, x: number, y: number, z: number): boolean {
  const rise = Math.tan(look.pitch);
  if (rise > 40) return false;
  const [dx, dy] = [Math.sin(look.yaw), Math.cos(look.yaw)];
  const { plot } = town;
  const { tiles } = town.city!;
  const flatWoods = areWoodsFlat(look.scale);
  const own = inside(Math.floor(x), Math.floor(y)) ? plot[at(Math.floor(x), Math.floor(y))] : -1;
  for (let far = STEP; z + far * rise < town.tallest; far += STEP) {
    const [col, row] = [Math.floor(x + dx * far), Math.floor(y + dy * far)];
    if (!inside(col, row)) return false;
    const i = at(col, row);
    const high = z + far * rise;
    if (town.heights[i]! <= high || plot[i] === own) continue;
    if (flatWoods && tiles[i] === Tile.Trees) continue;
    if (town.heightAt(x + dx * far, y + dy * far) > high) return true;
  }
  return false;
}

/** The tile at a place on the canvas in CSS pixels, or one of the building that is seen there. */
export function pickAt(town: Town, view: View, size: Size, x: number, y: number): number | null {
  const look = lookOf(view, size.density, "day");
  const [left, top] = originOf(look, view, size);
  const place = placeAt(view, size, x, y);
  const rise = Math.tan(view.pitch);
  const [dx, dy] = [Math.sin(view.yaw), Math.cos(view.yaw)];
  const flatWoods = areWoodsFlat(look.scale);
  const missed = new Set<number>();
  // From the viewer's side back to the ground: the first building with paint there is the one seen.
  for (let far = town.tallest / rise; far > 0; far -= 0.1) {
    const [col, row] = [Math.floor(place.x + dx * far), Math.floor(place.y + dy * far)];
    if (!inside(col, row)) continue;
    const i = at(col, row);
    const first = town.plot[i]!;
    if (town.heights[i]! <= far * rise || missed.has(first)) continue;
    if (flatWoods && town.city!.tiles[i] === Tile.Trees) continue;
    const [px, py] = project(look, first % WIDTH, Math.floor(first / WIDTH));
    const spot = [x * size.density - left - px, y * size.density - top - py] as const;
    if (isOver(town.pieces[first]!.model, look, [...spot])) return i;
    missed.add(first);
  }
  return tileAt(view, size, x, y);
}

/**
 * Draws again whatever stands in front of something just drawn over the still city at tile `i`. `box` is where it was
 * drawn, in projected pixels.
 */
export function cover(pen: Pen, stage: Stage, i: number, box: Rect, x: number, y: number) {
  // Under a layer the city is only a pale picture, and nothing in it hides anything.
  if (stage.faded) return;
  const { town, look, sprites } = stage;
  const { plot } = town.city!;
  const { rank } = town.order(quarterOf(look.yaw));
  const mine = rank[i]!;
  const rise = Math.max(0.05, Math.tan(look.pitch));
  const [dx, dy] = [Math.sin(look.yaw), Math.cos(look.yaw)];
  const [col, row] = [i % WIDTH, Math.floor(i / WIDTH)];
  const reach = town.tallest / rise + 1;
  const near = (n: number, d: number, size: number) =>
    [
      Math.max(0, Math.floor(n - 1 + Math.min(0, d * reach))),
      Math.min(size - 1, Math.ceil(n + 1 + Math.max(0, d * reach))),
    ] as const;
  const [x0, x1] = near(col, dx, WIDTH);
  const [y0, y1] = near(row, dy, HEIGHT);
  const flatWoods = areWoodsFlat(look.scale);
  const front = new Set<number>();
  for (let ty = y0; ty <= y1; ty++)
    for (let tx = x0; tx <= x1; tx++) {
      const j = ty * WIDTH + tx;
      const height = town.heights[j]!;
      if (!height || rank[j]! <= mine || (flatWoods && town.city!.tiles[j] === Tile.Trees))
        continue;
      const far = (tx - col) * dx + (ty - row) * dy;
      if (height > (far - 2) * rise) front.add(plot[j]!);
    }
  if (!front.size) return;
  for (const j of [...front].sort((a, b) => rank[a]! - rank[b]!)) {
    const [px, py] = project(look, j % WIDTH, Math.floor(j / WIDTH));
    let s = sprites.find(town.pieces[j]!, "body");
    if (!meet(boxOf(s, px, py, look.scale), box)) continue;
    // The still city keeps its chunks when its pictures are dropped to save memory, so this one can be gone.
    if (stage.settled && s.width && !s.sheet) s = sprites.get(town.pieces[j]!, "body");
    const moved = { x0: box.x0 + x, y0: box.y0 + y, x1: box.x1 + x, y1: box.y1 + y };
    stampPart(pen, s, x + px, y + py, look.scale, moved);
  }
}
