import { HEIGHT, SIZE, WIDTH } from "./city";

/** A part of the map, up to but without `right` and `bottom`. */
export interface Area {
  x: number;
  y: number;
  right: number;
  bottom: number;
}
export const wholeMap = (): Area[] => [{ x: 0, y: 0, right: WIDTH, bottom: HEIGHT }];
/** The same areas with what is within so many tiles of them. They can lie over each other. */
export const wider = (areas: readonly Area[], by: number): Area[] =>
  areas.map(({ x, y, right, bottom }) => ({
    x: Math.max(0, x - by),
    y: Math.max(0, y - by),
    right: Math.min(WIDTH, right + by),
    bottom: Math.min(HEIGHT, bottom + by),
  }));
/** A value for each tile in these areas. It is 0 everywhere else. */
export function each(areas: readonly Area[], value: (tile: number) => number): Float32Array {
  const all = new Float32Array(SIZE);
  for (const { x, y, right, bottom } of areas)
    for (let row = y; row < bottom; row++)
      for (let i = row * WIDTH + x; i < row * WIDTH + right; i++) all[i] = value(i);
  return all;
}

/**
 * Adds up sources around every tile. Each counts once for every step it is nearer than just out of reach. That is the sum
 * of a square around the tile, one a step larger, and so on. The corners of those squares lie on four slanted lines, so with
 * running sums, and running sums of those along each slant, a tile costs the same for any reach.
 * With `areas` it is only worked out there, and `sources` only has to be right within reach of them.
 */
export function spread(sources: Float32Array, reach: number, areas = wholeMap()): Float32Array {
  const out = new Float32Array(SIZE);
  for (const area of areas) spreadIn(area, wider([area], reach)[0]!, sources, reach, out);
  return out;
}
function spreadIn(area: Area, from: Area, sources: Float32Array, reach: number, out: Float32Array) {
  // Around the sources there is an empty edge, so that no square leaves them.
  const edge = reach + 2;
  const [across, down] = [from.right - from.x, from.bottom - from.y];
  const [wide, high] = [across + 2 * edge, down + 2 * edge];
  /** The sum of all sources above and to the left, then along the slant that falls and the one that rises. */
  const sums = new Float64Array(wide * high);
  const falls = new Float64Array(wide * high);
  const rises = new Float64Array(wide * high);
  for (let y = 1; y < high; y++) {
    const inside = y > edge && y <= edge + down;
    const start = (from.y + y - edge - 1) * WIDTH + from.x - edge - 1;
    let row = 0;
    for (let x = 1, at = y * wide + 1; x < wide; x++, at++) {
      if (inside && x > edge && x <= edge + across) row += sources[start + x]!;
      const sum = sums[at - wide]! + row;
      sums[at] = sum;
      falls[at] = falls[at - wide - 1]! + sum;
      rises[at] = sum + (x + 1 < wide ? rises[at - wide + 1]! : 0);
    }
  }
  const all = sums.at(-1)!;
  if (!all) return;
  // What is less than this only comes from rounding.
  const nothing = all * 1e-10;
  // How far the slants go in the arrays.
  const [fall, rise] = [(reach + 1) * (wide + 1), (reach + 1) * (wide - 1)];
  for (let { y } = area; y < area.bottom; y++)
    for (
      let { x } = area, at = (y - from.y + edge) * wide + x - from.x + edge;
      x < area.right;
      x++, at++
    ) {
      // `at` is the corner above and to the left of the tile.
      const sum =
        falls[at + fall]! - falls[at - fall]! - rises[at + 1 + rise]! + rises[at + 1 - rise]!;
      if (sum > nothing) out[y * WIDTH + x] = sum;
    }
}
/** The field around every tile that `is` true for. */
export const spreadFrom = (is: (tile: number) => boolean, reach: number) =>
  spread(
    Float32Array.from({ length: SIZE }, (_, i) => (is(i) ? 1 : 0)),
    reach,
  );
