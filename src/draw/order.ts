// Which plots stand in front of which.

import { WIDTH } from "../balance";

/** Which corner of the map is at the back. The order only changes when this does. */
export const quarterOf = (yaw: number) =>
  (Math.sin(yaw) < 0 ? 1 : 0) + (Math.cos(yaw) < 0 ? 2 : 0);

/**
 * Every plot (by its top left tile), back to front. A plot comes after whatever owns the tiles along its two back edges.
 * The plots cover the whole map, so that is enough: any line of sight passes from neighbor to neighbor.
 */
export function orderPlots(plot: Uint16Array, side: Uint8Array, quarter: number): Uint16Array {
  const height = plot.length / WIDTH;
  const flipX = (quarter & 1) === 1;
  const flipY = (quarter & 2) === 2;
  const done = new Uint8Array(plot.length);
  const out = new Uint16Array(plot.length);
  let count = 0;
  const stack: number[] = [];
  const wait = (i: number) => {
    const p = plot[i]!;
    if (!done[p]) stack.push(p);
  };

  for (let v = 0; v < height; v++)
    for (let u = 0; u < WIDTH; u++) {
      wait((flipY ? height - 1 - v : v) * WIDTH + (flipX ? WIDTH - 1 - u : u));
      while (stack.length) {
        const p = stack.at(-1)!;
        if (done[p]) {
          stack.pop();
          continue;
        }
        const n = side[p]!;
        const x = p % WIDTH;
        const y = (p - x) / WIDTH;
        const backX = flipX ? x + n : x - 1;
        const backY = flipY ? y + n : y - 1;
        const before = stack.length;
        if (backX >= 0 && backX < WIDTH)
          for (let k = 0; k < n; k++) wait((y + k) * WIDTH + backX);
        if (backY >= 0 && backY < height)
          for (let k = 0; k < n; k++) wait(backY * WIDTH + x + k);
        if (stack.length > before) continue;
        done[p] = 1;
        out[count++] = p;
        stack.pop();
      }
    }
  return out.slice(0, count);
}
