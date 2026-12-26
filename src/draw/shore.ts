// The line between land and water, as shapes with an easy, slightly uneven edge.

import { HEIGHT, WIDTH } from "../balance";
import { noise } from "./light";

/** Tiles on a side of each block of shapes, so that only what is needed is painted. */
export const BLOCK = 10;
/** Steps on a side of a tile. */
const FINE = 4;
/** How much the edge wanders. Small enough that the middle of a tile is always what the tile is. */
const WOBBLE = 0.22;

/** Water at least this deep in, from 0 (land) to 1. One path for each block, in tiles, or null where it has none. */
export function waterShapes(ground: Uint8Array, from: number): (Path2D | null)[] {
  const wet = (x: number, y: number) =>
    ground[
      Math.max(0, Math.min(HEIGHT - 1, y)) * WIDTH + Math.max(0, Math.min(WIDTH - 1, x))
    ] === 1
      ? 1
      : 0;
  /** Blends between the middles of tiles. */
  const depth = (x: number, y: number) => {
    const [cx, cy] = [Math.floor(x - 0.5), Math.floor(y - 0.5)];
    const [u, v] = [x - 0.5 - cx, y - 0.5 - cy];
    const top = wet(cx, cy) * (1 - u) + wet(cx + 1, cy) * u;
    const bottom = wet(cx, cy + 1) * (1 - u) + wet(cx + 1, cy + 1) * u;
    return top * (1 - v) + bottom * v + (noise(x * 1.3, y * 1.3, 8) - 0.5) * WOBBLE - from;
  };
  const cols = Math.ceil(WIDTH / BLOCK);
  const shapes: (Path2D | null)[] = Array.from(
    { length: cols * Math.ceil(HEIGHT / BLOCK) },
    () => null,
  );
  for (let y = 0; y < HEIGHT; y++)
    for (let x = 0; x < WIDTH; x++) {
      let around = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) around += wet(x + dx, y + dy);
      if (!around) continue;
      const path = (shapes[Math.floor(y / BLOCK) * cols + Math.floor(x / BLOCK)] ??= new Path2D());
      if (around === 9) path.rect(x, y, 1, 1);
      else squares(path, x, y, depth);
    }
  return shapes;
}

/** Marching squares over one tile: the part where `depth` is above 0. */
function squares(path: Path2D, x: number, y: number, depth: (x: number, y: number) => number) {
  const step = 1 / FINE;
  for (let row = 0; row < FINE; row++)
    for (let col = 0; col < FINE; col++) {
      const [x0, y0] = [x + col * step, y + row * step];
      const corners = [
        [x0, y0],
        [x0 + step, y0],
        [x0 + step, y0 + step],
        [x0, y0 + step],
      ].map(([a, b]) => [a!, b!, depth(a!, b!)] as const);
      const points: [number, number][] = [];
      corners.forEach(([ax, ay, a], i) => {
        const [bx, by, b] = corners[(i + 1) % 4]!;
        if (a > 0) points.push([ax, ay]);
        if (a > 0 !== b > 0) {
          const t = a / (a - b);
          points.push([ax + (bx - ax) * t, ay + (by - ay) * t]);
        }
      });
      points.forEach((p, i) => (i ? path.lineTo(...p) : path.moveTo(...p)));
      if (points.length) path.closePath();
    }
}
