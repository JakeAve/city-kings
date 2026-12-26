// How high a building is at each place on its plot, which is far from the same everywhere: think of a hospital's lawn.

import { faces, holds } from "../art/shapes";
import type { Piece } from "./props";

/** Places along the side of one tile that have a height of their own. */
export const CELLS = 8;

const made = new WeakMap<Piece, Float32Array>();
/** Row by row, `CELLS` for each tile. Leaves out lamps and cars, and wires, because they hide nothing. */
export function heightsOf(piece: Piece): Float32Array {
  let heights = made.get(piece);
  if (!heights) {
    const { side, solids } = piece.model;
    const n = side * CELLS;
    heights = new Float32Array(n * n);
    const tops = solids
      .filter((s) => s.kind !== "clutter" && s.kind !== "car")
      .flatMap(faces)
      .filter((f) => f.normal[2] > 0);
    for (const { points, normal } of tops) {
      const [px, py, pz] = points[0]!;
      const outline = points.map(([x, y]): [number, number] => [x, y]);
      for (let k = 0; k < heights.length; k++) {
        const [x, y] = [((k % n) + 0.5) / CELLS, (Math.floor(k / n) + 0.5) / CELLS];
        if (!holds(outline, [x, y])) continue;
        // A roof can slope.
        const z = pz - ((x - px) * normal[0] + (y - py) * normal[1]) / normal[2];
        heights[k] = Math.max(heights[k]!, z);
      }
    }
    made.set(piece, heights);
  }
  return heights;
}
