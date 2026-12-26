// Paints one model by itself, seen from any side. The map stamps what this makes.

import type { Model } from "./model";

export type Time = "day" | "dusk" | "night";
/** How much is drawn, by how wide a tile is on the screen: under 40 pixels, under 100, or more. */
export type Band = "far" | "mid" | "near";
export type Look = {
  yaw: number;
  pitch: number;
  /** Canvas pixels for one tile. */
  scale: number;
  time: Time;
  band: Band;
};
type Pen = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/**
 * Where a place on the map lands on the canvas, from where the map's 0, 0 lands. No perspective, so a building looks the
 * same wherever it stands.
 */
export function project(look: Look, x: number, y: number, z = 0): [number, number] {
  const { yaw, pitch, scale } = look;
  const across = x * Math.cos(yaw) - y * Math.sin(yaw);
  const deep = x * Math.sin(yaw) + y * Math.cos(yaw);
  return [across * scale, (deep * Math.sin(pitch) - z * Math.cos(pitch)) * scale];
}

/** How far the paint reaches from where the plot's top left lands, in canvas pixels. */
export type Bounds = { left: number; top: number; right: number; bottom: number };
export function bounds(model: Model, look: Look, _part: Part): Bounds {
  const height = Math.max(0.1, ...model.solids.map((s) => s.z1));
  const { side } = model;
  const corners = [
    [0, 0],
    [side, 0],
    [side, side],
    [0, side],
  ].flatMap(([x, y]) => [project(look, x!, y!), project(look, x!, y!, height)]);
  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

/**
 * `ground` is what lies flat, `shadow` one flat black shape, `body` what stands up. `pools` and `halos` are light, to be
 * added (`lighter`) under and over the bodies.
 */
export type Part = "ground" | "shadow" | "pools" | "body" | "halos";

/** Paints one part with the plot's top left at the pen's 0, 0. */
export function paint(pen: Pen, model: Model, look: Look, part: Part): void {
  if (part !== "body") return;
  for (const s of model.solids) {
    pen.fillStyle = s.color;
    pen.beginPath();
    const corners = [
      [s.x, s.y],
      [s.x + s.w, s.y],
      [s.x + s.w, s.y + s.d],
      [s.x, s.y + s.d],
    ];
    corners.forEach(([x, y], i) => {
      const [px, py] = project(look, x!, y!, s.z1);
      if (i) pen.lineTo(px, py);
      else pen.moveTo(px, py);
    });
    pen.fill();
  }
}
