// What the player is pointing at, has picked, or is about to build.

import type { Model } from "../art/model";
import { type Look, paint, project } from "../art/paint";
import { WIDTH } from "../balance";
import { type City, plotTiles } from "../sim/city";
import type { Pen } from "./light";
import { beside } from "./net";
import type { Scene } from "./index";

const POINT = "#35d6f5";
const OK = "#46e08c";
const NOT_OK = "#ff4d5e";
const CLEAR = "#ffb02e";

/** Fills these tiles, and draws a line around the outside of them all. */
function outline(
  pen: Pen,
  look: Look,
  x: number,
  y: number,
  tiles: number[],
  color: string,
  fill: number,
  width: number,
) {
  const all = new Set(tiles);
  const spot = (tx: number, ty: number): [number, number] => {
    const [px, py] = project(look, tx, ty);
    return [x + px, y + py];
  };
  const area = new Path2D();
  const edge = new Path2D();
  for (const i of all) {
    const [col, row] = [i % WIDTH, Math.floor(i / WIDTH)];
    const corners = [
      spot(col, row),
      spot(col + 1, row),
      spot(col + 1, row + 1),
      spot(col, row + 1),
    ];
    corners.forEach((c, n) => (n ? area.lineTo(...c) : area.moveTo(...c)));
    area.closePath();
    for (let way = 0; way < 4; way++) {
      const next = beside(i, way);
      if (next >= 0 && all.has(next)) continue;
      edge.moveTo(...corners[way]!);
      edge.lineTo(...corners[(way + 1) % 4]!);
    }
  }
  pen.fillStyle = color;
  pen.globalAlpha = fill;
  pen.fill(area);
  pen.globalAlpha = 1;
  pen.lineCap = "round";
  // A dark line under it keeps it clear on any ground.
  pen.strokeStyle = "#0a101c88";
  pen.lineWidth = width * 2;
  pen.stroke(edge);
  pen.strokeStyle = color;
  pen.lineWidth = width;
  pen.stroke(edge);
  pen.lineCap = "butt";
}

function crosses(pen: Pen, look: Look, x: number, y: number, tiles: number[], width: number) {
  pen.beginPath();
  for (const i of tiles) {
    const [col, row] = [i % WIDTH, Math.floor(i / WIDTH)];
    for (const [a, b, c, d] of [
      [0.28, 0.28, 0.72, 0.72],
      [0.72, 0.28, 0.28, 0.72],
    ] as const) {
      const [from, to] = [project(look, col + a, row + b), project(look, col + c, row + d)];
      pen.moveTo(x + from[0], y + from[1]);
      pen.lineTo(x + to[0], y + to[1]);
    }
  }
  pen.strokeStyle = CLEAR;
  pen.lineWidth = width;
  pen.stroke();
}

export function drawMarks(
  pen: Pen,
  look: Look,
  x: number,
  y: number,
  density: number,
  city: City,
  { hover, selected, ghost }: Pick<Scene, "hover" | "selected" | "ghost">,
) {
  const line = 2 * density;
  if (selected != null) outline(pen, look, x, y, plotTiles(city, selected), POINT, 0.12, line);
  if (ghost?.tiles.length) {
    const color = !ghost.ok ? NOT_OK : ghost.clear ? CLEAR : OK;
    outline(pen, look, x, y, ghost.tiles, color, 0.32, line);
    if (ghost.clear && ghost.ok) crosses(pen, look, x, y, ghost.tiles, line);
    if (ghost.model) {
      const first = ghost.tiles[0]!;
      const [px, py] = project(look, first % WIDTH, Math.floor(first / WIDTH));
      ghostModel(pen, look, x + px, y + py, ghost.model);
    }
  } else if (hover != null)
    outline(pen, look, x, y, plotTiles(city, hover), POINT, 0.16, line * 0.75);
}

function ghostModel(pen: Pen, look: Look, x: number, y: number, model: Model) {
  pen.save();
  pen.translate(x, y);
  pen.globalAlpha = 0.7;
  paint(pen, model, look, "body");
  pen.restore();
}
