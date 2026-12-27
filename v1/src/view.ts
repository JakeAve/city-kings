// How the map sits on the screen. Screen distances are CSS pixels, so screen density never matters here.

import type { City, Tile } from "./city";

export type Point = { x: number; y: number };
export type Size = { width: number; height: number };
/** Where the map's top left corner is on the screen, and how many pixels wide a tile is. */
export type View = Point & { scale: number };

const OPENING = 40;
export const CLOSEST = 80;
/** What `center` zooms in to. */
const CLOSE = 24;
/** Space you can see past the map's edge, enough to move a corner tile clear of the buttons. */
const MARGIN = 100;

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

/** The scale that shows the whole map. A small map still never opens closer than usual. */
export function farthest(city: City, screen: Size): number {
  const across = (screen.width - MARGIN * 2) / city.width;
  const down = (screen.height - MARGIN * 2) / city.height;
  return clamp(Math.min(across, down), 1, OPENING);
}

/** One axis: centered if the map and its margins fit, otherwise no farther than the margin. */
function hold(at: number, land: number, room: number): number {
  const spare = room - land;
  return spare >= MARGIN * 2 ? spare / 2 : clamp(at, spare - MARGIN, MARGIN);
}

/** The nearest view that keeps the map on the screen. Every change of view ends here. */
export function settle(view: View, city: City, screen: Size): View {
  const scale = clamp(view.scale, farthest(city, screen), CLOSEST);
  return {
    x: hold(view.x, city.width * scale, screen.width),
    y: hold(view.y, city.height * scale, screen.height),
    scale,
  };
}

export function openView(city: City, screen: Size): View {
  const x = (screen.width - city.width * OPENING) / 2;
  const y = (screen.height - city.height * OPENING) / 2;
  return settle({ x, y, scale: OPENING }, city, screen);
}

/** Zooms by a factor, keeping what is under `at` where it is unless that would lose the map. */
export function zoomAt(view: View, by: number, at: Point, city: City, screen: Size): View {
  const scale = clamp(view.scale * by, farthest(city, screen), CLOSEST);
  const grown = scale / view.scale;
  const x = at.x - (at.x - view.x) * grown;
  const y = at.y - (at.y - view.y) * grown;
  return settle({ x, y, scale }, city, screen);
}

export function tileAt(view: View, at: Point, city: City): Tile | null {
  const col = Math.floor((at.x - view.x) / view.scale);
  const row = Math.floor((at.y - view.y) / view.scale);
  const onMap = col >= 0 && row >= 0 && col < city.width && row < city.height;
  return onMap ? { col, row } : null;
}

/** The tile a drag has reached. Past the map's edge that is the closest one. */
export function nearestTile(view: View, at: Point, city: City): Tile {
  const index = (from: number, count: number) => clamp(Math.floor(from / view.scale), 0, count - 1);
  return { col: index(at.x - view.x, city.width), row: index(at.y - view.y, city.height) };
}

/** The same zoom, or closer if the lots are too small to tell apart, with a tile in the middle. */
export function center(view: View, tile: Tile, city: City, screen: Size): View {
  const scale = Math.max(view.scale, CLOSE);
  const [x, y] = [
    screen.width / 2 - (tile.col + 0.5) * scale,
    screen.height / 2 - (tile.row + 0.5) * scale,
  ];
  return settle({ x, y, scale }, city, screen);
}

/** Moves the view just enough to show a tile clear of the screen's edges. */
export function reveal(view: View, tile: Tile, city: City, screen: Size): View {
  const { scale } = view;
  const follow = (at: number, index: number, room: number) =>
    clamp(at, MARGIN - index * scale, room - MARGIN - (index + 1) * scale);
  const x = follow(view.x, tile.col, screen.width);
  const y = follow(view.y, tile.row, screen.height);
  return settle({ x, y, scale }, city, screen);
}
