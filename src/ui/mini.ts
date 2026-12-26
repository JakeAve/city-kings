// The small map: one pixel a tile, always with north up.

import { HEIGHT, WIDTH } from "../balance";
import { Ground, isCivic, SIZE, Tile, type City } from "../sim/city";

const NAMES = [
  "land",
  "water",
  "trees",
  "road",
  "rail",
  "wire",
  "homes",
  "shops",
  "works",
  "civic",
  "fire",
] as const;
type Name = (typeof NAMES)[number];

function nameOf(tile: number): Name | null {
  switch (tile) {
    case Tile.Trees:
      return "trees";
    case Tile.Fire:
      return "fire";
    case Tile.Flood:
      return "water";
    case Tile.Road:
    case Tile.RoadRail:
    case Tile.RoadWire:
      return "road";
    case Tile.Rail:
    case Tile.RailWire:
      return "rail";
    case Tile.Wire:
      return "wire";
    case Tile.Homes:
      return "homes";
    case Tile.Shops:
      return "shops";
    case Tile.Works:
      return "works";
    default:
      return isCivic(tile) ? "civic" : null;
  }
}

/** Colors come from the page's tokens, so call it again when the theme changes. The canvas must be on the page. */
export function drawMini(canvas: HTMLCanvasElement, city: City) {
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const pen = canvas.getContext("2d", { willReadFrequently: true })!;
  const image = pen.createImageData(WIDTH, HEIGHT);
  const pixels = new Uint32Array(image.data.buffer);
  const colors = {} as Record<Name, number>;
  for (const name of NAMES) {
    canvas.style.color = `var(--color-map-${name})`;
    pen.fillStyle = getComputedStyle(canvas).color;
    pen.fillRect(0, 0, 1, 1);
    colors[name] = new Uint32Array(pen.getImageData(0, 0, 1, 1).data.buffer)[0]!;
  }
  canvas.style.color = "";
  for (let i = 0; i < SIZE; i++)
    pixels[i] =
      colors[nameOf(city.tiles[i]!) ?? (city.ground[i] === Ground.Water ? "water" : "land")];
  pen.putImageData(image, 0, 0);
}
