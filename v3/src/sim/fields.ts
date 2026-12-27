import { HEIGHT, SIZE, WIDTH } from "./city";

/**
 * Adds up sources around every tile. Each counts once for every step it is nearer than just out of reach. That is the sum
 * of a square around the tile, one a step larger, and so on. The corners of those squares lie on four slanted lines, so with
 * running sums, and running sums of those along each slant, a tile costs the same for any reach.
 */
export function spread(sources: Float32Array, reach: number): Float32Array {
  const out = new Float32Array(SIZE);
  // Around the map there is an empty edge, so that no square leaves it.
  const edge = reach + 2;
  const [wide, high] = [WIDTH + 2 * edge, HEIGHT + 2 * edge];
  /** The sum of all sources above and to the left, then along the slant that falls and the one that rises. */
  const sums = new Float64Array(wide * high);
  const falls = new Float64Array(wide * high);
  const rises = new Float64Array(wide * high);
  for (let y = 1; y < high; y++) {
    const inside = y > edge && y <= edge + HEIGHT;
    const from = (y - edge - 1) * WIDTH - edge - 1;
    let row = 0;
    for (let x = 1, at = y * wide + 1; x < wide; x++, at++) {
      if (inside && x > edge && x <= edge + WIDTH) row += sources[from + x]!;
      const sum = sums[at - wide]! + row;
      sums[at] = sum;
      falls[at] = falls[at - wide - 1]! + sum;
      rises[at] = sum + (x + 1 < wide ? rises[at - wide + 1]! : 0);
    }
  }
  const all = sums.at(-1)!;
  if (!all) return out;
  // What is less than this only comes from rounding.
  const nothing = all * 1e-10;
  // How far the slants go in the arrays.
  const [fall, rise] = [(reach + 1) * (wide + 1), (reach + 1) * (wide - 1)];
  for (let y = 0; y < HEIGHT; y++)
    for (let x = 0, at = (y + edge) * wide + edge; x < WIDTH; x++, at++) {
      // `at` is the corner above and to the left of the tile.
      const sum =
        falls[at + fall]! - falls[at - fall]! - rises[at + 1 + rise]! + rises[at + 1 - rise]!;
      if (sum > nothing) out[y * WIDTH + x] = sum;
    }
  return out;
}
/** The field around every tile that `is` true for. */
export const spreadFrom = (is: (tile: number) => boolean, reach: number) =>
  spread(
    Float32Array.from({ length: SIZE }, (_, i) => (is(i) ? 1 : 0)),
    reach,
  );
