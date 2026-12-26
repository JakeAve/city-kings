import { HEIGHT, SIZE, WIDTH, xOf, yOf } from "./city";

/** Adds up sources around every tile. Each counts once for every step it is nearer than just out of reach. */
export function spread(sources: Float32Array, reach: number): Float32Array {
  const out = new Float32Array(SIZE);
  for (let i = 0; i < SIZE; i++) {
    const source = sources[i]!;
    if (!source) continue;
    const [x, y] = [xOf(i), yOf(i)];
    const [left, right] = [Math.max(0, x - reach), Math.min(WIDTH - 1, x + reach)];
    for (let b = Math.max(0, y - reach); b <= Math.min(HEIGHT - 1, y + reach); b++) {
      const down = Math.abs(b - y);
      for (let a = left; a <= right; a++)
        out[b * WIDTH + a]! += source * (reach + 1 - Math.max(Math.abs(a - x), down));
    }
  }
  return out;
}
/** The field around every tile that `is` true for. */
export const spreadFrom = (is: (tile: number) => boolean, reach: number) =>
  spread(
    Float32Array.from({ length: SIZE }, (_, i) => (is(i) ? 1 : 0)),
    reach,
  );
