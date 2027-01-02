// The map as flat squares: one pixel a tile, made bigger, with letters on top when there is room for them.

import {
  type At,
  Ground,
  HEIGHT,
  type Part,
  SIZE,
  Stop,
  Track,
  Use,
  WIDTH,
  withChanges,
  xOf,
  yOf,
} from "../sim";
import type { Shown } from "./host";
import { words } from "./words";

export type Color = [red: number, green: number, blue: number];
const WATER: Color = [96, 150, 200];
const LAND: Color = [222, 226, 200];
export const COLORS: Record<number, Color> = {
  [Use.Homes]: [70, 160, 70],
  [Use.Shops]: [60, 110, 220],
  [Use.Works]: [215, 165, 30],
  [Use.Farm]: [165, 125, 70],
  [Use.Park]: [130, 215, 130],
  [Use.Building]: [165, 90, 175],
  [Use.Airport]: [200, 190, 215],
  [Use.Seaport]: [175, 200, 215],
};
const OFFICES: Color = [40, 60, 140];
/** From dirt to highway. */
const ROADS: Color[] = [
  [175, 145, 110],
  [150, 150, 150],
  [115, 115, 115],
  [80, 80, 80],
  [40, 40, 40],
];
const LETTERS: Record<number, string> = {
  [Use.Homes]: "H",
  [Use.Shops]: "R",
  [Use.Works]: "W",
  [Use.Farm]: "F",
  [Use.Park]: "P",
};
const ROAD_LETTERS = ["d", "u", "r", "a", "h"];
/** A layer goes from the first to the second. */
const [NONE, MOST]: Color[] = [
  [245, 240, 225],
  [150, 0, 40],
];
/** Where a layer has nothing to say, so that it never looks like 0. */
const NOTHING: Color = [150, 160, 165];
/** Pixels a tile, from which letters fit. */
const LETTERS_FROM = 14;
/** Below this, tracks and stops are too small to see, and far too many to draw. */
const MARKS_FROM = 2;
/** Pixels a side, from which a building gets an edge. */
const EDGE_FROM = 4;

export interface View {
  /** Screen pixels a tile. */
  zoom: number;
  /** Where the map's corner is on the screen. */
  x: number;
  y: number;
}
export interface Mark {
  from: At;
  to: At;
  /** Null while nobody knows yet. */
  ok: boolean | null;
}
/** How far a station reaches. In tiles, and the middle can be between two. */
export interface Circle {
  x: number;
  y: number;
  reach: number;
}

const mix = (a: Color, b: Color, share: number) =>
  a.map((from, i) => from + (b[i]! - from) * share) as Color;

function colorOf(city: Shown, i: number, land: Color): Color {
  const use = city.use[i]!;
  if (use === Use.Road) return ROADS[city.kind[i]! - 1]!;
  if (use === Use.Empty) return city.ground[i] === Ground.Water ? WATER : land;
  const color = city.office[i] ? OFFICES : COLORS[use]!;
  const isLot = use >= Use.Homes && use <= Use.Farm;
  // Land that is still empty is pale, and gets stronger with each level.
  return isLot ? mix(LAND, color, 0.35 + (city.heritage[i] || city.level[i]!) * 0.16) : color;
}

/** The highest value of a layer, or 1 for shares. */
export const topOf = (layer: Float32Array) => layer.reduce((most, n) => (n > most ? n : most), 1);

/** The four bytes of a pixel as one number. */
const pixel = ([red, green, blue]: Color) =>
  new Uint32Array(Uint8ClampedArray.of(red, green, blue, 255).buffer)[0]!;
const SHADES = 255;
const HEAT = Uint32Array.from({ length: SHADES + 1 }, (_, n) =>
  pixel(mix(NONE!, MOST!, n / SHADES)),
);
const [WATER_PIXEL, NOTHING_PIXEL] = [pixel(WATER), pixel(NOTHING)];

function heatOf(city: Shown, i: number, value: number, top: number): number {
  if (!(value > 0) && city.ground[i] === Ground.Water) return WATER_PIXEL;
  if (Number.isNaN(value)) return NOTHING_PIXEL;
  return HEAT[Math.round(SHADES * Math.min(1, Math.max(0, value / top)))]!;
}

/** What a lot or road is, in one or two letters and its level. Empty for what has a name or nothing to say. */
export function letterOf(city: Shown, i: number): string {
  const use = city.use[i]!;
  if (use === Use.Empty || use >= Use.Building) return "";
  if (use === Use.Road) return ROAD_LETTERS[city.kind[i]! - 1]!;
  const letter = city.office[i] ? "O" : LETTERS[use]!;
  if (use > Use.Works) return letter;
  // A heritage site that isn't full also says its size.
  const [kept, now] = [city.heritage[i]!, city.level[i]!];
  return letter + (kept && kept !== now ? `${now}/${kept}` : now);
}

/** One pixel a tile: the city, or one layer of it. `land` is the color where nothing is. */
export function paint(city: Shown, layer: Float32Array | null, land = LAND): OffscreenCanvas {
  const canvas = new OffscreenCanvas(WIDTH, HEIGHT);
  const image = new ImageData(WIDTH, HEIGHT);
  const pixels = new Uint32Array(image.data.buffer);
  if (layer) {
    const top = topOf(layer);
    for (let i = 0; i < SIZE; i++) pixels[i] = heatOf(city, i, layer[i]!, top);
  } else {
    // A big map has a million tiles, but they have only some hundred colors.
    const { ground, use, kind, level, heritage, office } = city;
    const known = new Map<number, number>();
    let [last, color] = [-1, 0];
    for (let i = 0; i < SIZE; i++) {
      const size = heritage[i]! || level[i]!;
      const looks =
        (size << 12) | (use[i]! << 8) | (kind[i]! << 4) | (office[i]! << 1) | ground[i]!;
      if (looks !== last) {
        last = looks;
        color = known.get(looks) ?? pixel(colorOf(city, i, land));
        known.set(looks, color);
      }
      pixels[i] = color;
    }
  }
  canvas.getContext("2d")!.putImageData(image, 0, 0);
  return canvas;
}

export function draw(
  canvas: HTMLCanvasElement,
  city: Shown,
  parts: Part[],
  tiles: OffscreenCanvas,
  view: View,
  mark: Mark | null,
  chosen: number | null,
  circles: Circle[],
) {
  const density = devicePixelRatio;
  const { zoom } = view;
  canvas.width = canvas.clientWidth * density;
  canvas.height = canvas.clientHeight * density;
  const on = canvas.getContext("2d")!;
  on.scale(density, density);
  on.translate(view.x, view.y);
  on.imageSmoothingEnabled = false;
  on.drawImage(tiles, 0, 0, WIDTH * zoom, HEIGHT * zoom);

  const left = Math.max(0, Math.floor(-view.x / zoom));
  const right = Math.min(WIDTH, Math.ceil((canvas.clientWidth - view.x) / zoom));
  const top = Math.max(0, Math.floor(-view.y / zoom));
  const bottom = Math.min(HEIGHT, Math.ceil((canvas.clientHeight - view.y) / zoom));
  const isSeen = (x: number, y: number, across: number, down: number) =>
    x < right && y < bottom && x + across > left && y + down > top;
  on.textAlign = "center";
  on.textBaseline = "middle";
  on.font = `${Math.min(14, zoom * 0.6)}px sans-serif`;
  for (let y = zoom < MARKS_FROM ? bottom : top; y < bottom; y++)
    for (let x = left; x < right; x++) {
      const i = y * WIDTH + x;
      const [a, b] = [x * zoom, y * zoom];
      if (city.track[i] !== Track.None) {
        on.fillStyle = city.track[i] === Track.Rail ? "#000" : "#e0218a";
        on.fillRect(a + zoom * 0.35, b + zoom * 0.35, zoom * 0.3, zoom * 0.3);
      }
      if (city.powerLine[i]) {
        on.fillStyle = "#c00";
        on.fillRect(a + zoom * 0.7, b + zoom * 0.1, zoom * 0.2, zoom * 0.2);
      }
      if (city.bus[i]) {
        on.fillStyle = "#ff0";
        on.fillRect(a + zoom * 0.1, b + zoom * 0.1, zoom * 0.2, zoom * 0.2);
      }
      const stops = city.stops[i]!;
      if (stops) {
        on.strokeStyle = stops & Stop.Station ? "#e0218a" : "#ff0";
        on.lineWidth = Math.max(1, zoom / 8);
        on.strokeRect(a + zoom * 0.15, b + zoom * 0.15, zoom * 0.7, zoom * 0.7);
      }
      const kept = city.heritage[i];
      if (kept) {
        on.strokeStyle = "#d4006a";
        on.lineWidth = Math.max(1, zoom / 8);
        on.strokeRect(a + zoom * 0.1, b + zoom * 0.1, zoom * 0.8, zoom * 0.8);
      }
      const letter = zoom < LETTERS_FROM ? "" : letterOf(city, i);
      if (!letter) continue;
      on.fillStyle = city.use[i] === Use.Road ? "#fff" : "#000";
      on.fillText(letter, a + zoom / 2, b + zoom / 2, zoom);
    }

  on.lineWidth = 1;
  on.strokeStyle = on.fillStyle = "#000";
  const { buildings } = withChanges(city.rules);
  for (const { type, x, y } of city.buildings) {
    const { size } = buildings[type];
    const side = size * zoom;
    if (side < EDGE_FROM || !isSeen(x, y, size, size)) continue;
    on.strokeRect(x * zoom, y * zoom, side, side);
    if (side <= 30) continue;
    const name = words(type).split(" ");
    const high = side / 3;
    name.forEach((word, n) => {
      const down = (n - (name.length - 1) / 2) * Math.min(high, 14);
      on.fillText(word, x * zoom + side / 2, y * zoom + side / 2 + down, side);
    });
  }
  // What stands on an airport, seaport or farm.
  for (const { name, x, y, across, down } of parts) {
    if (Math.max(across, down) * zoom < EDGE_FROM || !isSeen(x, y, across, down)) continue;
    on.strokeRect(x * zoom, y * zoom, across * zoom, down * zoom);
    if (across * zoom > 30)
      on.fillText(name, (x + across / 2) * zoom, (y + down / 2) * zoom, across * zoom);
  }
  drawMarks(on, city, zoom, mark, chosen, circles);
}

/** What goes over the city: areas of stations, ferries, the chosen tile and what is being built. The map's corner is at 0, 0. */
export function drawMarks(
  on: CanvasRenderingContext2D,
  city: Shown,
  zoom: number,
  mark: Mark | null,
  chosen: number | null,
  circles: Circle[],
) {
  const middle = (i: number): At => [(xOf(i) + 0.5) * zoom, (yOf(i) + 0.5) * zoom];
  on.lineWidth = 1;
  on.strokeStyle = "#000";
  for (const { x, y, reach } of circles) {
    on.beginPath();
    on.arc(x * zoom, y * zoom, reach * zoom, 0, 2 * Math.PI);
    on.stroke();
  }
  on.setLineDash([4, 4]);
  for (const { from, to } of city.ferries) {
    on.beginPath();
    on.moveTo(...middle(from));
    on.lineTo(...middle(to));
    on.stroke();
  }
  on.setLineDash([]);

  on.lineWidth = 2;
  if (chosen !== null) on.strokeRect(xOf(chosen) * zoom, yOf(chosen) * zoom, zoom, zoom);
  if (mark) {
    const [x, y] = [Math.min(mark.from[0], mark.to[0]), Math.min(mark.from[1], mark.to[1])];
    const across = Math.abs(mark.from[0] - mark.to[0]) + 1;
    const down = Math.abs(mark.from[1] - mark.to[1]) + 1;
    on.fillStyle = mark.ok === null ? "#8888" : mark.ok ? "#0a08" : "#d008";
    on.fillRect(x * zoom, y * zoom, across * zoom, down * zoom);
    on.strokeStyle = mark.ok === null ? "#444" : mark.ok ? "#050" : "#800";
    on.strokeRect(x * zoom, y * zoom, across * zoom, down * zoom);
  }
}
