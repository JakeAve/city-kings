// Measurements laid over the city, and the small map.

import { HEIGHT, WIDTH } from "../balance";
import { type City, conducts, Ground, hasRail, hasRoad, isCivic, SIZE, Tile } from "../sim/city";
import { placeAt } from "./camera";
import type { Pen } from "./light";
import type { Layer, View } from "./index";

type Color = readonly [r: number, g: number, b: number];
/** From little to much. */
const RAMPS: Record<Exclude<Layer, "power" | "growth">, readonly [Color, Color, Color]> = {
  traffic: [
    [255, 214, 92],
    [255, 130, 48],
    [226, 32, 60],
  ],
  density: [
    [120, 200, 255],
    [92, 112, 246],
    [128, 40, 214],
  ],
  pollution: [
    [214, 196, 92],
    [186, 112, 34],
    [120, 44, 16],
  ],
  landValue: [
    [150, 226, 190],
    [28, 182, 160],
    [0, 104, 178],
  ],
  crime: [
    [255, 170, 206],
    [240, 62, 142],
    [158, 8, 88],
  ],
  policeCover: [
    [150, 196, 255],
    [70, 132, 255],
    [24, 62, 214],
  ],
  fireCover: [
    [255, 206, 140],
    [255, 136, 56],
    [226, 62, 22],
  ],
};
const GROWING: Color = [38, 178, 96];
const SHRINKING: Color = [226, 60, 52];
const STRONGEST = 0.86;

/** The color of a value from 0 to 255, for a layer and its legend. Alpha is 0 to 1. */
export function layerColor(
  layer: Exclude<Layer, "power">,
  value: number,
): [number, number, number, number] {
  if (layer === "growth") {
    const off = (value - 128) / 127;
    const strength = Math.min(1, Math.abs(off) * 1.6) * STRONGEST;
    return [...(off > 0 ? GROWING : SHRINKING), Math.abs(off) < 0.02 ? 0 : 0.12 + strength * 0.85];
  }
  if (!value) return [0, 0, 0, 0];
  const t = Math.min(1, value / 255) * 2;
  const ramp = RAMPS[layer];
  const [low, high] = [ramp[Math.min(1, Math.floor(t))]!, ramp[Math.min(2, Math.floor(t) + 1)]!];
  const k = t >= 2 ? 1 : t % 1;
  const mix = (n: 0 | 1 | 2) => Math.round(low[n] + (high[n] - low[n]) * k);
  return [mix(0), mix(1), mix(2), 0.05 + (STRONGEST - 0.05) * Math.min(1, t * 0.75)];
}
const POWERED: Color = [255, 208, 54];
const UNPOWERED: Color = [232, 44, 60];

/** Fills a picture one pixel a cell, and says how many tiles a cell is. */
function fillCells(
  city: City,
  layer: Layer,
  make: (w: number, h: number) => ImageData,
): [ImageData, number] {
  if (layer === "power") {
    const image = make(WIDTH, HEIGHT);
    for (let i = 0; i < SIZE; i++)
      if (conducts(city.tiles[i]!))
        image.data.set([...(city.powered[i] ? POWERED : UNPOWERED), 215], i * 4);
    return [image, 1];
  }
  const { w, h, data, cell } = city.fields[layer];
  const image = make(w, h);
  data.forEach((value, i) => {
    const [r, g, b, a] = layerColor(layer, value);
    image.data.set([r, g, b, a * 255], i * 4);
  });
  return [image, cell];
}

/** The layer as a small picture, made again only when the numbers change. */
export class Wash {
  private readonly canvas = new OffscreenCanvas(WIDTH, HEIGHT);
  private readonly pen = this.canvas.getContext("2d")!;
  private made = "";
  private cell = 1;
  private size: [number, number] = [0, 0];

  /** Lays it over the map. `pen` is already set so that a tile is 1 wide. */
  draw(pen: Pen, city: City, layer: Layer) {
    const key = `${city.name} ${layer} ${city.tick} ${city.funds}`;
    if (key !== this.made) {
      const [image, cell] = fillCells(city, layer, (w, h) => new ImageData(w, h));
      this.pen.clearRect(0, 0, WIDTH, HEIGHT);
      this.pen.putImageData(image, 0, 0);
      this.cell = cell;
      this.size = [image.width, image.height];
      this.made = key;
    }
    pen.save();
    pen.beginPath();
    pen.rect(0, 0, WIDTH, HEIGHT);
    pen.clip();
    pen.imageSmoothingEnabled = layer !== "power";
    const [w, h] = this.size;
    pen.drawImage(this.canvas, 0, 0, w, h, 0, 0, w * this.cell, h * this.cell);
    pen.restore();
  }
}

const MINI: Record<number, Color> = {
  [Tile.Trees]: [62, 92, 52],
  [Tile.Rubble]: [128, 116, 98],
  [Tile.Radiation]: [168, 230, 60],
  [Tile.Flood]: [110, 160, 176],
  [Tile.Fire]: [255, 96, 32],
  [Tile.Wire]: [150, 128, 84],
  [Tile.Homes]: [95, 191, 151],
  [Tile.Shops]: [154, 134, 234],
  [Tile.Works]: [223, 160, 68],
  [Tile.Park]: [96, 170, 70],
};
function miniColor(city: City, i: number): Color {
  const tile = city.tiles[i]!;
  if (hasRoad(tile)) return [52, 54, 60];
  if (hasRail(tile)) return [92, 78, 66];
  if (isCivic(tile) && tile !== Tile.Park) return [236, 236, 240];
  const known = MINI[tile];
  // An empty lot is a pale version of what it is for.
  if (known && tile >= Tile.Homes && tile <= Tile.Works && !city.level[city.plot[i]!])
    return [known[0] * 0.6 + 60, known[1] * 0.6 + 60, known[2] * 0.6 + 60];
  if (known) return known;
  return city.ground[i] === Ground.Water ? [59, 104, 121] : [116, 128, 82];
}

/** The whole map, one pixel a tile, at the top left of `pen`. */
export function drawMiniMap(pen: CanvasRenderingContext2D, city: City, layer?: Layer | null) {
  const image = pen.createImageData(WIDTH, HEIGHT);
  for (let i = 0; i < SIZE; i++) {
    let [r, g, b] = miniColor(city, i);
    if (layer) {
      const gray = 0.3 * r + 0.55 * g + 0.15 * b;
      [r, g, b] = [gray, gray, gray].map((n) => 70 + n * 0.4) as [number, number, number];
      let over: readonly [number, number, number, number] = [0, 0, 0, 0];
      if (layer === "power") {
        if (conducts(city.tiles[i]!)) over = [...(city.powered[i] ? POWERED : UNPOWERED), 0.95];
      } else {
        const { cell, w, data } = city.fields[layer];
        const at = Math.floor(Math.floor(i / WIDTH) / cell) * w + Math.floor((i % WIDTH) / cell);
        over = layerColor(layer, data[at]!);
      }
      const a = over[3];
      [r, g, b] = [r + (over[0] - r) * a, g + (over[1] - g) * a, b + (over[2] - b) * a];
    }
    image.data.set([r, g, b, 255], i * 4);
  }
  pen.putImageData(image, 0, 0);
}

/** Outlines what the player sees, on a small map of one unit a tile. `width` and `height` are the big map's, in CSS pixels. */
export function drawMiniView(
  pen: CanvasRenderingContext2D,
  view: View,
  width: number,
  height: number,
) {
  const size = { width, height, density: 1 };
  pen.beginPath();
  for (const [x, y] of [
    [0, 0],
    [width, 0],
    [width, height],
    [0, height],
  ] as const) {
    const place = placeAt(view, size, x, y);
    pen.lineTo(place.x, place.y);
  }
  pen.closePath();
  pen.strokeStyle = "#ffffff";
  pen.lineWidth = 1;
  pen.stroke();
}
