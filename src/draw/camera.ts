// Between places on the map and places on the canvas. Plain math, no canvas.

import { type Band, type Look, project, type Time } from "../art/paint";
import { HEIGHT, WIDTH } from "../balance";
import { at, inside } from "../sim/city";
import type { View } from "./index";

/** Of the canvas, in its own pixels. `density` is how many of them make one CSS pixel. */
export type Size = { width: number; height: number; density: number };
export type Rect = { x0: number; y0: number; x1: number; y1: number };

/** CSS pixels a tile where the middle and near bands start. */
const MID = 40;
const NEAR = 100;
export const bandOf = (zoom: number): Band => (zoom < MID ? "far" : zoom < NEAR ? "mid" : "near");

export const lookOf = (view: View, density: number, time: Time): Look => ({
  yaw: view.yaw,
  pitch: view.pitch,
  scale: view.zoom * density,
  time,
  band: bandOf(view.zoom),
});

/** The opposite of `project`, for a place on the ground. */
export function unproject(look: Look, px: number, py: number): [number, number] {
  const { yaw, pitch, scale } = look;
  const across = px / scale;
  const deep = py / scale / Math.sin(pitch);
  return [
    across * Math.cos(yaw) + deep * Math.sin(yaw),
    deep * Math.cos(yaw) - across * Math.sin(yaw),
  ];
}

/** Where the map's 0, 0 lands on the canvas. Whole pixels, so a still picture stays sharp as it slides. */
export function originOf(look: Look, view: View, size: Size): [number, number] {
  const [x, y] = project(look, view.x, view.y);
  return [Math.round(size.width / 2 - x), Math.round(size.height / 2 - y)];
}

export function placeAt(view: View, size: Size, x: number, y: number) {
  const look = lookOf(view, size.density, "day");
  const [left, top] = originOf(look, view, size);
  const [px, py] = unproject(look, x * size.density - left, y * size.density - top);
  return { x: px, y: py };
}

export function tileAt(view: View, size: Size, x: number, y: number): number | null {
  const place = placeAt(view, size, x, y);
  const [col, row] = [Math.floor(place.x), Math.floor(place.y)];
  return inside(col, row) ? at(col, row) : null;
}

const around = (points: (readonly number[])[]): Rect => {
  const xs = points.map((p) => p[0]!);
  const ys = points.map((p) => p[1]!);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
};
const corners = ({ x0, y0, x1, y1 }: Rect) =>
  [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ] as const;

/** The box of tiles that a box of projected pixels can show ground of. */
export function groundIn(look: Look, box: Rect): Rect {
  const all = around(corners(box).map(([x, y]) => unproject(look, x, y)));
  return {
    x0: Math.max(0, all.x0),
    y0: Math.max(0, all.y0),
    x1: Math.min(WIDTH, all.x1),
    y1: Math.min(HEIGHT, all.y1),
  };
}

/** The box of projected pixels around a part of the ground. */
export const boxAround = (look: Look, area: Rect): Rect =>
  around(corners(area).map(([x, y]) => project(look, x, y)));

export const meet = (a: Rect, b: Rect) =>
  a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
export const union = (a: Rect | null, b: Rect): Rect =>
  a
    ? {
        x0: Math.min(a.x0, b.x0),
        y0: Math.min(a.y0, b.y0),
        x1: Math.max(a.x1, b.x1),
        y1: Math.max(a.y1, b.y1),
      }
    : b;
