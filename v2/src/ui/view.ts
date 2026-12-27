// Moving where the player looks from. The renderer alone knows how the map lands on the screen, so every move asks it.
// Distances on the screen are CSS pixels.

import { HEIGHT, WIDTH } from "../balance";
import type { Renderer, View } from "../draw";
import { Ground, Tile, xOf, yOf, type City } from "../sim/city";

export type Point = { x: number; y: number };
export type Size = { width: number; height: number };
type Lens = Pick<Renderer, "placeAt">;

const CLOSEST = 220;
const OPENING = 44;
/** What the whole map leaves free around it, as a part of the screen. */
const MARGIN = 0.06;
/** Lower than this and buildings hide the city. Straight down is the most. */
const [LOWEST, HIGHEST] = [0.35, Math.PI / 2];
export const QUARTER = Math.PI / 2;

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** As many tiles of clear land, each way, as a new city needs to begin on. More is no better. */
const ROOM = 30;
/** How many tiles farther from the middle of the map one more tile of land is worth. */
const WORTH_GOING = 4;

/** The middle of the biggest square of land that is near the middle of the map. */
export function bestLand({ ground }: City): Point {
  let best = { x: WIDTH / 2, y: HEIGHT / 2 };
  let most = -Infinity;
  /** The side of the biggest square of land that has this tile at its bottom right. */
  const sides = new Uint8Array(ground.length);
  ground.forEach((under, i) => {
    if (under === Ground.Water) return;
    const [x, y] = [xOf(i), yOf(i)];
    const near = x && y ? Math.min(sides[i - 1]!, sides[i - WIDTH]!, sides[i - WIDTH - 1]!) : 0;
    const side = (sides[i] = Math.min(ROOM, near + 1));
    const middle = { x: x + 1 - side / 2, y: y + 1 - side / 2 };
    const score = side - Math.hypot(middle.x - WIDTH / 2, middle.y - HEIGHT / 2) / WORTH_GOING;
    if (score <= most) return;
    most = score;
    best = middle;
  });
  return best;
}

/** Over the middle of what is built, or over good land to begin on. */
export function openView(city: City): View {
  let [x, y, many] = [0, 0, 0];
  city.tiles.forEach((tile, i) => {
    if (tile < Tile.Road) return;
    x += xOf(i);
    y += yOf(i);
    many++;
  });
  const middle = many ? { x: x / many, y: y / many } : bestLand(city);
  return { ...middle, zoom: OPENING, yaw: QUARTER / 2, pitch: 0.62 };
}

/** The zoom that shows the whole map. The same whichever way it is turned, so that turning never zooms. */
export function farthest(view: View, screen: Size): number {
  const across = Math.hypot(WIDTH, HEIGHT) / (1 - MARGIN);
  return Math.min(screen.width / across, screen.height / (across * Math.sin(view.pitch)));
}

/** The nearest view that is allowed. The middle of the screen is always on the map, so the map can't be lost. */
export function settle(view: View, screen: Size): View {
  const pitch = clamp(view.pitch, LOWEST, HIGHEST);
  return {
    x: clamp(view.x, 0, WIDTH),
    y: clamp(view.y, 0, HEIGHT),
    zoom: clamp(view.zoom, farthest({ ...view, pitch }, screen), CLOSEST),
    yaw: view.yaw,
    pitch,
  };
}

/** Looks this far to the right and down. */
export function pan(lens: Lens, view: View, screen: Size, right: number, down: number): View {
  const middle = lens.placeAt(view, screen.width / 2 + right, screen.height / 2 + down);
  return settle({ ...view, ...middle }, screen);
}

/** Zooms by a factor and keeps what is under `at` where it is, unless that would lose the map. */
export function zoomAt(lens: Lens, view: View, screen: Size, by: number, at: Point): View {
  const next = settle({ ...view, zoom: view.zoom * by }, screen);
  const [was, is] = [lens.placeAt(view, at.x, at.y), lens.placeAt(next, at.x, at.y)];
  return settle({ ...next, x: next.x + was.x - is.x, y: next.y + was.y - is.y }, screen);
}

/** The tile nearest to a place on the screen, even one off the map. */
export function nearestTile(lens: Lens, view: View, at: Point): number {
  const { x, y } = lens.placeAt(view, at.x, at.y);
  return clamp(Math.floor(y), 0, HEIGHT - 1) * WIDTH + clamp(Math.floor(x), 0, WIDTH - 1);
}

/** Part of the way from one view to another, slow at the end. `part` is 0 to 1. */
export function between(from: View, to: View, part: number): View {
  const eased = 1 - (1 - part) ** 3;
  const mix = (key: keyof View) => from[key] + (to[key] - from[key]) * eased;
  return { x: mix("x"), y: mix("y"), zoom: mix("zoom"), yaw: mix("yaw"), pitch: mix("pitch") };
}
