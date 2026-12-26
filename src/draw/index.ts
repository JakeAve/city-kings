import type { City, FieldName } from "../sim/city";

import type { Time } from "../art/paint";
export type { Time };
/** Where the player looks from. `x` and `y` are the tile in the middle of the screen. */
export type View = {
  x: number;
  y: number;
  /** Screen pixels (CSS) for one tile's width. */
  zoom: number;
  /** Turn and tilt, in radians. */
  yaw: number;
  pitch: number;
};
export type Layer = FieldName | "power";
export type Scene = {
  city: City;
  view: View;
  time: Time;
  /** Shows a measurement over a faded city. */
  layer?: Layer | null;
  hover?: number | null;
  selected?: number | null;
  /** What the tool in hand would do. `model` is what would stand there. */
  ghost?: { tiles: number[]; ok: boolean; clear?: boolean } | null;
  /** How far the city is between this tick and the next, 0 to 1, for smooth movement. */
  between?: number;
};

export type Renderer = {
  draw(scene: Scene, now: number): void;
  /** Canvas pixels. Call when the element's size or density changes. */
  resize(width: number, height: number, density: number): void;
  /** The tile at a place on the canvas in CSS pixels, or null. */
  tileAt(view: View, x: number, y: number): number | null;
  /** The map place, in tiles with fractions, at a place on the canvas. */
  placeAt(view: View, x: number, y: number): { x: number; y: number };
};

export function createRenderer(canvas: HTMLCanvasElement): Renderer {
  return {
    draw() {},
    resize(width, height) {
      canvas.width = width;
      canvas.height = height;
    },
    tileAt: () => null,
    placeAt: () => ({ x: 0, y: 0 }),
  };
}
